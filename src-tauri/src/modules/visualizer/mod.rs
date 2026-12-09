//! Shares one WASAPI spectrum between the Island and the desktop lighting layer.
#![forbid(unsafe_code)]

use std::sync::{Arc, Mutex, PoisonError};
use std::time::Duration;

use tauri::ipc::Channel;
use tauri::{State, WebviewWindow};
use tokio::sync::{mpsc, watch};

use crate::core::events::{AppEvent, EventBus};
use crate::core::settings::{Settings, VisualizerSettings};
use crate::modules::media::dto::PlaybackStatus;
use crate::platform::loopback;
use crate::shared::spectrum::{Analyzer, BANDS};

type Frames = Channel<Vec<u8>>;

enum Target {
    Island,
    Desktop,
}

/// Coordinates spectrum subscriptions with the native desktop window lifecycle.
#[derive(Clone)]
pub struct VisualizerHandle {
    subscriptions: mpsc::UnboundedSender<(Target, Frames)>,
    playback: watch::Receiver<bool>,
    visible: watch::Sender<bool>,
}

impl VisualizerHandle {
    /// Whether desktop playback was requested and the primary display allows it.
    pub fn desktop_playback(&self) -> watch::Receiver<bool> {
        self.playback.clone()
    }

    /// The desktop host sets this only after the transparent window is attached.
    pub fn desktop_visibility(&self) -> watch::Sender<bool> {
        self.visible.clone()
    }
}

#[derive(Default, Clone, Copy)]
struct Conditions {
    playing: bool,
    island_hidden: bool,
    primary_fullscreen: bool,
    locked: bool,
}

impl Conditions {
    fn island(self, settings: &VisualizerSettings) -> bool {
        self.playing && !self.locked && !self.island_hidden && settings.mode == "real"
    }

    fn desktop(self, settings: &VisualizerSettings) -> bool {
        self.playing && !self.locked && !self.primary_fullscreen && settings.desktop_effect
    }
}

#[derive(Default)]
struct Output {
    channel: Option<Frames>,
    active: bool,
}

impl Output {
    fn enable(&mut self, enabled: bool) {
        if self.active && !enabled {
            self.send(&[0; BANDS]);
        }
        self.active = enabled && self.channel.is_some();
    }

    fn send(&mut self, frame: &[u8; BANDS]) {
        if self.active
            && self
                .channel
                .as_ref()
                .is_some_and(|channel| channel.send(frame.to_vec()).is_err())
        {
            self.channel = None;
            self.active = false;
        }
    }
}

struct SpectrumCapture {
    _stream: loopback::Capture,
    analyzer: Arc<Mutex<Analyzer>>,
}

impl SpectrumCapture {
    fn start(generation: u64, errors: mpsc::UnboundedSender<(u64, String)>) -> Self {
        // A retiring capture thread must never feed samples into a new stream.
        let analyzer = Arc::new(Mutex::new(Analyzer::new()));
        let samples = Arc::clone(&analyzer);
        let stream = loopback::start(
            move |mono, rate| {
                samples
                    .lock()
                    .unwrap_or_else(PoisonError::into_inner)
                    .push(mono, rate);
            },
            move |reason| {
                let _ = errors.send((generation, reason));
            },
        );
        Self {
            _stream: stream,
            analyzer,
        }
    }
}

/// Subscribes before the media and visibility producers can publish initial state.
pub fn setup(bus: EventBus, mut settings: watch::Receiver<Settings>) -> VisualizerHandle {
    let mut events = bus.subscribe();
    let (subscriptions, mut incoming) = mpsc::unbounded_channel();
    let (requested, playback) = watch::channel(false);
    let (visible, mut on_desktop) = watch::channel(false);
    tauri::async_runtime::spawn(async move {
        let mut cond = Conditions::default();
        let (mut island, mut desktop) = (Output::default(), Output::default());
        let mut capture: Option<SpectrumCapture> = None;
        let (errors, mut failures) = mpsc::unbounded_channel();
        let mut failed = false;
        let mut generation = 0;
        let mut tick = tokio::time::interval(Duration::from_millis(33));
        tick.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);
        loop {
            let (want_island, want_desktop, period) = {
                let config = &settings.borrow().visualizer;
                (
                    cond.island(config),
                    cond.desktop(config),
                    Duration::from_millis(1000 / u64::from(config.fps.clamp(15, 60))),
                )
            };
            if want_desktop != *requested.borrow() {
                requested.send_replace(want_desktop);
            }
            let ready = want_desktop && *on_desktop.borrow();
            if !want_island && !ready {
                failed = false;
            }
            island.enable(want_island && !failed);
            desktop.enable(ready && !failed);
            if island.active || desktop.active {
                if capture.is_none() {
                    generation += 1;
                    capture = Some(SpectrumCapture::start(generation, errors.clone()));
                    tick.reset();
                }
            } else {
                capture = None;
            }
            if tick.period() != period {
                tick = tokio::time::interval(period);
                tick.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);
            }

            tokio::select! {
                ev = events.recv() => match ev {
                    Ok(AppEvent::NowPlayingChanged(np)) => cond.playing = np.is_some_and(|n| n.status == PlaybackStatus::Playing),
                    Ok(AppEvent::IslandHidden(hidden)) => cond.island_hidden = hidden,
                    Ok(AppEvent::PrimaryFullscreen(fullscreen)) => cond.primary_fullscreen = fullscreen,
                    Ok(AppEvent::SessionLocked(locked)) => cond.locked = locked,
                    Ok(AppEvent::AudioDeviceChanged | AppEvent::Resumed) => {
                        capture = None;
                        failed = false;
                    }
                    Err(tokio::sync::broadcast::error::RecvError::Closed) => break,
                    _ => {}
                },
                update = incoming.recv() => match update {
                    Some((Target::Island, channel)) => island.channel = Some(channel),
                    Some((Target::Desktop, channel)) => desktop.channel = Some(channel),
                    None => break,
                },
                Some((id, reason)) = failures.recv() => {
                    if id == generation && capture.is_some() {
                        tracing::warn!(module = "visualizer", %reason, "loopback unavailable");
                        failed = true;
                    }
                }
                changed = settings.changed() => if changed.is_err() { break; },
                changed = on_desktop.changed() => if changed.is_err() { break; },
                _ = tick.tick(), if capture.is_some() => {
                    if let Some(stream) = &capture {
                        let frame = stream.analyzer.lock().unwrap_or_else(PoisonError::into_inner).frame(period);
                        island.send(&frame.island);
                        desktop.send(&frame.desktop);
                    }
                }
            }
        }
    });
    VisualizerHandle {
        subscriptions,
        playback,
        visible,
    }
}

/// Replaces the stream for the calling window so reloading a view cannot duplicate frames.
#[tauri::command]
pub fn visualizer_subscribe(
    window: WebviewWindow,
    viz: State<'_, VisualizerHandle>,
    channel: Frames,
) {
    let target = match window.label() {
        "island" => Target::Island,
        "desktop-effect" => Target::Desktop,
        _ => return,
    };
    let _ = viz.subscriptions.send((target, channel));
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn desktop_and_island_have_independent_enablement() {
        let mut settings = VisualizerSettings::default();
        let playing = Conditions {
            playing: true,
            ..Default::default()
        };
        assert!(playing.island(&settings));
        assert!(!playing.desktop(&settings));
        settings.mode = "off".into();
        settings.desktop_effect = true;
        let hidden = Conditions {
            island_hidden: true,
            ..playing
        };
        assert!(!hidden.island(&settings));
        assert!(hidden.desktop(&settings));
        assert!(
            !Conditions {
                primary_fullscreen: true,
                ..hidden
            }
            .desktop(&settings)
        );
        assert!(
            !Conditions {
                locked: true,
                ..hidden
            }
            .desktop(&settings)
        );
        assert!(!Conditions::default().desktop(&settings));
    }

    #[test]
    fn earlier_settings_keep_desktop_lighting_off() {
        let old: VisualizerSettings = serde_json::from_str(r#"{"fps":60,"mode":"fake"}"#).unwrap();
        assert!(!old.desktop_effect);
        assert_eq!(old.fps, 60);
    }

    #[test]
    fn pausing_a_subscriber_sends_one_rest_frame_and_suppresses_later_audio() {
        let (tx, rx) = std::sync::mpsc::channel();
        let mut output = Output {
            channel: Some(Channel::new(move |message| {
                let levels = match message {
                    tauri::ipc::InvokeResponseBody::Json(data) => {
                        serde_json::from_str(&data).unwrap()
                    }
                    tauri::ipc::InvokeResponseBody::Raw(data) => data,
                };
                tx.send(levels).unwrap();
                Ok(())
            })),
            active: false,
        };
        output.enable(true);
        output.send(&[123; BANDS]);
        output.enable(false);
        output.send(&[214; BANDS]);
        output.enable(false);
        assert_eq!(
            rx.try_iter().collect::<Vec<_>>(),
            [vec![123; BANDS], vec![0; BANDS]]
        );
    }
}
