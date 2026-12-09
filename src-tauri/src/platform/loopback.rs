//! WASAPI loopback capture of the default render device, mixed to mono f32
//! (docs/modules/lyrics-visualizer.md §B5). Runs on its own thread only while needed.

use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

use windows::Win32::Media::Audio::{
    AUDCLNT_BUFFERFLAGS_SILENT, AUDCLNT_SHAREMODE_SHARED, AUDCLNT_STREAMFLAGS_AUTOCONVERTPCM,
    AUDCLNT_STREAMFLAGS_LOOPBACK, AUDCLNT_STREAMFLAGS_SRC_DEFAULT_QUALITY, IAudioCaptureClient,
    IAudioClient, IMMDeviceEnumerator, MMDeviceEnumerator, WAVEFORMATEX, eConsole, eRender,
};
use windows::Win32::System::Com::{
    CLSCTX_ALL, COINIT_MULTITHREADED, CoCreateInstance, CoInitializeEx, CoUninitialize,
};

/// Handle to a running capture; dropping it stops the thread.
pub struct Capture {
    stop: Arc<AtomicBool>,
}

impl Drop for Capture {
    fn drop(&mut self) {
        self.stop.store(true, Ordering::Relaxed);
    }
}

/// Starts capturing. `on_samples(mono, sample_rate)` is called ~every 15 ms.
/// `on_error` is called once if the device cannot be captured (exclusive mode, driver).
pub fn start<F, E>(mut on_samples: F, on_error: E) -> Capture
where
    F: FnMut(&[f32], u32) + Send + 'static,
    E: FnOnce(String) + Send + 'static,
{
    let stop = Arc::new(AtomicBool::new(false));
    let flag = stop.clone();
    std::thread::Builder::new()
        .name("loopback".into())
        .spawn(move || {
            // SAFETY: this dedicated thread initializes COM once. All interfaces
            // from run() are released before its matching CoUninitialize().
            let result =
                unsafe { CoInitializeEx(None, COINIT_MULTITHREADED).ok() }.and_then(|()| {
                    let result = run(&flag, &mut on_samples);
                    // SAFETY: CoInitializeEx succeeded on this same thread.
                    unsafe { CoUninitialize() };
                    result
                });
            if let Err(err) = result {
                on_error(err.to_string());
            }
        })
        .expect("spawn loopback thread");
    Capture { stop }
}

fn run<F: FnMut(&[f32], u32)>(stop: &AtomicBool, on_samples: &mut F) -> windows::core::Result<()> {
    // SAFETY: all COM objects belong to this initialized thread. Shared mode
    // converts the actual endpoint format (including PCM24/PCM32) to our mono
    // IEEE-float format. The callback reads the buffer before ReleaseBuffer.
    unsafe {
        let enumerator: IMMDeviceEnumerator =
            CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
        let device = enumerator.GetDefaultAudioEndpoint(eRender, eConsole)?;
        let client: IAudioClient = device.Activate(CLSCTX_ALL, None)?;
        let format = WAVEFORMATEX {
            wFormatTag: 3, // WAVE_FORMAT_IEEE_FLOAT
            nChannels: 1,
            nSamplesPerSec: 48_000,
            nAvgBytesPerSec: 192_000,
            nBlockAlign: 4,
            wBitsPerSample: 32,
            cbSize: 0,
        };
        client.Initialize(
            AUDCLNT_SHAREMODE_SHARED,
            AUDCLNT_STREAMFLAGS_LOOPBACK
                | AUDCLNT_STREAMFLAGS_AUTOCONVERTPCM
                | AUDCLNT_STREAMFLAGS_SRC_DEFAULT_QUALITY,
            1_000_000,
            0,
            &format,
            None,
        )?;
        let capture: IAudioCaptureClient = client.GetService()?;
        client.Start()?;
        let mut silence = Vec::new();
        while !stop.load(Ordering::Relaxed) {
            std::thread::sleep(Duration::from_millis(15));
            while capture.GetNextPacketSize()? > 0 {
                let mut data = std::ptr::null_mut();
                let mut frames = 0u32;
                let mut flags = 0u32;
                capture.GetBuffer(&mut data, &mut frames, &mut flags, None, None)?;
                let n = frames as usize;
                if flags & (AUDCLNT_BUFFERFLAGS_SILENT.0 as u32) != 0 || data.is_null() {
                    silence.resize(n, 0.0);
                    on_samples(&silence, 48_000);
                } else {
                    on_samples(std::slice::from_raw_parts(data.cast::<f32>(), n), 48_000);
                }
                capture.ReleaseBuffer(frames)?;
            }
        }
        let _ = client.Stop();
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::shared::spectrum::{Analyzer, BANDS, band_range};
    use rodio::{Source, source::SineWave};
    use std::sync::{Mutex, mpsc};

    #[test]
    #[ignore = "plays two quiet test tones on the default Windows render endpoint"]
    fn low_and_high_tones_reach_the_desktop_spectrum() {
        let mut output =
            rodio::DeviceSinkBuilder::open_default_sink().expect("default render endpoint");
        output.log_on_drop(false);
        let spectrum = Arc::new(Mutex::new(Analyzer::new()));
        let packet_spectrum = spectrum.clone();
        let (errors, status) = mpsc::channel();
        let _capture = start(
            move |samples, rate| {
                packet_spectrum.lock().unwrap().push(samples, rate);
            },
            move |error| {
                let _ = errors.send(error);
            },
        );
        let low_band = 5;
        let high_band = 13;
        let play = |band| {
            let (lo, hi) = band_range(band);
            let player = rodio::Player::connect_new(output.mixer());
            player.append(
                SineWave::new((lo * hi).sqrt())
                    .take_duration(Duration::from_secs(3))
                    .fade_in(Duration::from_millis(30))
                    .amplify(0.055),
            );
            player
        };
        // Only two spectral levels leave the analyzer; no endpoint samples are saved.
        let sample = |count| {
            let mut frame = [0; BANDS];
            for _ in 0..count {
                std::thread::sleep(Duration::from_millis(32));
                frame = spectrum
                    .lock()
                    .unwrap()
                    .frame(Duration::from_millis(32))
                    .desktop;
                if let Ok(reason) = status.try_recv() {
                    panic!("loopback failed: {reason}");
                }
            }
            (frame[low_band], frame[high_band])
        };
        sample(12);
        let tone = play(low_band);
        let low = sample(18);
        tone.stop();
        let quiet = sample(34);
        let tone = play(high_band);
        let high = sample(18);
        tone.stop();
        println!(
            "Spectrum at low/high bands: low tone {low:?}, pause {quiet:?}, high tone {high:?}"
        );
        assert!(low.0 > quiet.0.saturating_add(12) && high.1 > quiet.1.saturating_add(12));
        assert!(low.0 > high.0 && high.1 > low.1);
    }
}
