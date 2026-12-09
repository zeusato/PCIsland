//! Audio spectrum for the Island meter and audio-reactive wallpaper (F15).

use std::ops::Range;
use std::sync::Arc;
use std::time::Duration;

use realfft::{RealFftPlanner, RealToComplex, num_complex::Complex32};

pub const BANDS: usize = 16;
const N: usize = 1024;
const HOP: usize = N / 2;
const FFT_SIZE: usize = N * 2;
const F_MIN: f32 = 60.0;
const F_MAX: f32 = 12_000.0;
const ISLAND_FLOOR_DB: f32 = -60.0;
const DESKTOP_FLOOR_DB: f32 = -72.0;
const ATTACK: f32 = 0.6;
const DECAY: f32 = 0.15;

/// Both outputs use the same captured samples and transport format.
pub struct SpectrumFrame {
    pub island: [u8; BANDS],
    pub desktop: [u8; BANDS],
}

pub struct Analyzer {
    fft: Arc<dyn RealToComplex<f32>>,
    window: Vec<f32>,
    samples: Vec<f32>,
    input: Vec<f32>,
    spectrum: Vec<Complex32>,
    scratch: Vec<Complex32>,
    bins: [Range<usize>; BANDS],
    rate: u32,
    fresh: bool,
    missing: Duration,
    reference_db: [f32; BANDS],
    latest_island: [f32; BANDS],
    island_levels: [f32; BANDS],
    desktop_peaks: [u8; BANDS],
    last_desktop: [u8; BANDS],
}

impl Analyzer {
    pub fn new() -> Self {
        let fft = RealFftPlanner::<f32>::new().plan_fft_forward(FFT_SIZE);
        let mut samples = Vec::with_capacity(N);
        samples.resize(HOP, 0.0);
        Self {
            input: fft.make_input_vec(),
            spectrum: fft.make_output_vec(),
            scratch: fft.make_scratch_vec(),
            fft,
            window: (0..N)
                .map(|i| 0.5 - 0.5 * (2.0 * std::f32::consts::PI * i as f32 / (N - 1) as f32).cos())
                .collect(),
            samples,
            bins: band_bins(48_000),
            rate: 48_000,
            fresh: false,
            missing: Duration::ZERO,
            reference_db: [DESKTOP_FLOOR_DB; BANDS],
            latest_island: [0.0; BANDS],
            island_levels: [0.0; BANDS],
            desktop_peaks: [0; BANDS],
            last_desktop: [0; BANDS],
        }
    }

    pub fn push(&mut self, mut mono: &[f32], rate: u32) {
        let rate = rate.max(8_000);
        if self.rate != rate {
            self.rate = rate;
            self.bins = band_bins(rate);
            self.reset_history();
        }
        while !mono.is_empty() {
            let (part, rest) = mono.split_at((N - self.samples.len()).min(mono.len()));
            self.samples.extend_from_slice(part);
            mono = rest;
            if self.samples.len() == N {
                self.analyze_window();
                self.samples.copy_within(HOP.., 0);
                self.samples.truncate(HOP);
            }
        }
    }

    fn reset_history(&mut self) {
        // Avoid replaying the last half-window after a device goes quiet.
        self.samples.clear();
        self.samples.resize(HOP, 0.0);
        self.reference_db.fill(DESKTOP_FLOOR_DB);
        self.latest_island.fill(0.0);
        self.desktop_peaks.fill(0);
        self.last_desktop.fill(0);
        self.fresh = false;
    }

    fn analyze_window(&mut self) {
        for ((dest, sample), weight) in self.input[..N]
            .iter_mut()
            .zip(&self.samples)
            .zip(&self.window)
        {
            *dest = sample * weight;
        }
        // Interpolate the FFT grid for the narrow bass bands while retaining a 21 ms window.
        self.input[N..].fill(0.0);
        if self
            .fft
            .process_with_scratch(&mut self.input, &mut self.spectrum, &mut self.scratch)
            .is_err()
        {
            return;
        }
        self.fresh = true;
        let seconds = HOP as f32 / self.rate as f32;
        let rise = 1.0 - (-seconds / 0.14).exp();
        let fall = 1.0 - (-seconds / 0.32).exp();
        for (band, bins) in self.bins.iter().enumerate() {
            let power = self.spectrum[bins.clone()]
                .iter()
                .map(Complex32::norm_sqr)
                .fold(0.0_f32, f32::max);
            let amplitude = power.sqrt() / (N as f32 / 4.0);
            let db = (20.0 * amplitude.max(1e-9).log10()).clamp(DESKTOP_FLOOR_DB, 0.0);
            self.latest_island[band] = ((db - ISLAND_FLOOR_DB) / -ISLAND_FLOOR_DB).max(0.0);

            // Absolute level keeps a held note visible. Relative gain brings out a new
            // hit over accompaniment in this band without normalizing quiet noise to full scale.
            let level = (db - DESKTOP_FLOOR_DB) / -DESKTOP_FLOOR_DB;
            let sustain = 0.76 * level.powf(1.45);
            let reference = &mut self.reference_db[band];
            let above = (db - *reference - 1.0).max(0.0);
            let accent = above / (above + 6.0);
            let audible = ((db - DESKTOP_FLOOR_DB) / 38.0).min(1.0);
            let strength = sustain + (1.0 - sustain) * accent * audible;
            self.desktop_peaks[band] =
                self.desktop_peaks[band].max((255.0 * strength).round() as u8);
            *reference += (db - *reference) * if db > *reference { rise } else { fall };
        }
    }

    /// Consume all intervening hops once, preserving short peaks at any display rate.
    pub fn frame(&mut self, period: Duration) -> SpectrumFrame {
        if std::mem::take(&mut self.fresh) {
            self.missing = Duration::ZERO;
            self.last_desktop = std::mem::replace(&mut self.desktop_peaks, [0; BANDS]);
        } else {
            self.latest_island.fill(0.0);
            let grace = Duration::from_millis(28);
            let previous = self.missing;
            self.missing = self.missing.saturating_add(period);
            // A 60 Hz output tick can land between two WASAPI reads. A longer gap is silence.
            if previous < grace && self.missing >= grace {
                self.reset_history();
            }
        }
        let island = std::array::from_fn(|band| {
            let target = self.latest_island[band];
            let old = &mut self.island_levels[band];
            *old += (target - *old) * if target > *old { ATTACK } else { DECAY };
            (*old * 255.0) as u8
        });
        SpectrumFrame {
            island,
            desktop: self.last_desktop,
        }
    }
}

fn band_bins(rate: u32) -> [Range<usize>; BANDS] {
    let bin_hz = rate as f32 / FFT_SIZE as f32;
    let end = FFT_SIZE / 2 + 1;
    std::array::from_fn(|band| {
        let (lo, hi) = band_range(band);
        let start = ((lo / bin_hz).ceil() as usize).min(end);
        let stop = ((hi / bin_hz).ceil() as usize).min(end);
        if start == stop && start < end {
            let center = ((lo * hi).sqrt() / bin_hz).round().max(1.0) as usize;
            center..center + 1
        } else {
            start..stop
        }
    })
}

/// Frequency range of band `b` on a log scale between F_MIN and F_MAX.
pub fn band_range(b: usize) -> (f32, f32) {
    let ratio = (F_MAX / F_MIN).powf(1.0 / BANDS as f32);
    (
        F_MIN * ratio.powi(b as i32),
        F_MIN * ratio.powi(b as i32 + 1),
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sine(freq: f32, rate: u32, n: usize) -> Vec<f32> {
        (0..n)
            .map(|i| (2.0 * std::f32::consts::PI * freq * i as f32 / rate as f32).sin() * 0.8)
            .collect()
    }

    #[test]
    fn bands_are_contiguous_and_cover_range() {
        assert!((band_range(0).0 - F_MIN).abs() < 0.01);
        assert!((band_range(BANDS - 1).1 - F_MAX).abs() < 1.0);
        for b in 1..BANDS {
            assert!((band_range(b).0 - band_range(b - 1).1).abs() < 0.01);
        }
    }

    #[test]
    fn a_tone_lights_its_band_most() {
        let mut a = Analyzer::new();
        let (lo, hi) = band_range(8);
        let freq = (lo * hi).sqrt();
        let mut f = [0u8; BANDS];
        for _ in 0..10 {
            a.push(&sine(freq, 48_000, N), 48_000);
            f = a.frame(Duration::from_millis(33)).island;
        }
        let loudest = f
            .iter()
            .enumerate()
            .max_by_key(|(_, v)| **v)
            .map(|(i, _)| i);
        assert_eq!(loudest, Some(8));
    }

    #[test]
    fn silence_decays_to_zero() {
        let mut a = Analyzer::new();
        a.push(&sine(1000.0, 48_000, N), 48_000);
        a.frame(Duration::from_millis(33));
        for _ in 0..60 {
            a.push(&[0.0; N], 48_000);
            a.frame(Duration::from_millis(33));
        }
        assert!(
            a.frame(Duration::from_millis(33))
                .island
                .iter()
                .all(|v| *v < 5)
        );
    }

    #[test]
    fn capture_without_new_packets_does_not_repeat_the_last_note() {
        let mut analyzer = Analyzer::new();
        analyzer.push(&sine(480.0, 48_000, N), 48_000);
        assert!(
            analyzer
                .frame(Duration::from_millis(33))
                .island
                .iter()
                .any(|&band| band > 100)
        );
        for _ in 0..60 {
            analyzer.frame(Duration::from_millis(33));
        }
        assert_eq!(analyzer.frame(Duration::from_millis(33)).island, [0; BANDS]);
    }

    #[test]
    fn short_accents_over_a_sustained_note_survive_packet_and_display_boundaries() {
        for fps in [15, 30, 60] {
            for (bed, accent) in [(0.045, 0.16), (0.002, 0.009)] {
                let mut analyzer = Analyzer::new();
                let tick = 48_000 / fps;
                let period = Duration::from_secs_f32(1.0 / fps as f32);
                let mut levels = Vec::new();
                for frame in 0..3 * fps {
                    let packet: Vec<f32> = (0..tick)
                        .map(|i| {
                            let n = frame * tick + i;
                            let phase = n % 24_000;
                            let pulse = if n >= 48_000 && phase < 480 {
                                (std::f32::consts::PI * phase as f32 / 480.0).sin().powi(2)
                            } else {
                                0.0
                            };
                            let tone = (std::f32::consts::TAU * 1500.0 * n as f32 / 48_000.0).sin();
                            (bed + (accent - bed) * pulse) * tone
                        })
                        .collect();
                    for part in packet.chunks(480) {
                        analyzer.push(part, 48_000);
                    }
                    levels.push(analyzer.frame(period).desktop[9]);
                }
                let sustained = levels[fps - 1];
                assert!(sustained > 16);
                for hit in [fps, 2 * fps] {
                    let peak = *levels[hit..hit + 2].iter().max().unwrap();
                    assert!(
                        peak > sustained + 60 && peak < 250,
                        "fps {fps}, bed {bed}, peak {peak}"
                    );
                    assert!(levels[hit + fps / 5].abs_diff(sustained) <= 2);
                }
            }
        }
    }

    #[test]
    fn desktop_bridges_one_60hz_capture_tick_then_resets_stale_samples() {
        let mut analyzer = Analyzer::new();
        let period = Duration::from_millis(16);
        analyzer.push(&sine(850.0, 48_000, N), 48_000);
        let sound = analyzer.frame(period).desktop;
        assert!(sound.iter().any(|&band| band > 140));
        assert_eq!(analyzer.frame(period).desktop, sound);
        assert_eq!(analyzer.frame(period).desktop, [0; BANDS]);
        analyzer.push(&[0.0; HOP], 48_000);
        assert_eq!(analyzer.frame(period).desktop, [0; BANDS]);
    }
}
