import '$lib/styles/tokens.css';
import './effect.css';
import { inTauri, settingsCommands } from '$lib/ipc/commands';
import { onSettings, onVisualizerFrame } from '$lib/ipc/events';
import type { Settings } from '$lib/ipc/bindings/Settings';
import { createRisingLight } from './light';
import { desktopPreset, type DesktopPreset } from './presetIds';
import { createTaskbarBars } from './taskbarBars';
import { createTaskbarAccents } from './taskbarParticles';

function makeRenderer(canvas: HTMLCanvasElement, preset: DesktopPreset) {
  switch (preset) {
    case 'taskbar':
      return createRisingLight(canvas);
    case 'bars':
      return createTaskbarBars(canvas);
    case 'ripples':
    case 'stardust':
      return createTaskbarAccents(canvas, preset);
  }
}

function start(canvas: HTMLCanvasElement) {
  const systemMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let mode: DesktopPreset | undefined;
  let renderer: ReturnType<typeof makeRenderer> | undefined;
  let motionPreference = 'system';
  let revision = 0;
  let disposed = false;
  let unlisten: (() => void) | undefined;

  function applyMotion() {
    renderer?.setReduced(
      motionPreference === 'on' || (motionPreference === 'system' && systemMotion.matches),
    );
  }

  function apply(settings: Settings) {
    if (disposed) return;
    const next = settings.visualizer.desktopEffect
      ? desktopPreset(settings.visualizer.desktopPreset)
      : undefined;
    const root = document.documentElement;
    const accentChanged = root.dataset.accent !== settings.ui.accent;
    root.dataset.accent = settings.ui.accent;
    motionPreference = settings.island.reduceMotion;
    if (next !== mode) {
      renderer?.clear();
      mode = next;
      renderer = next ? makeRenderer(canvas, next) : undefined;
    } else if (accentChanged) {
      renderer?.refreshPalette();
    }
    canvas.hidden = !renderer;
    applyMotion();
  }

  function onVisibility() {
    if (document.hidden) renderer?.clear();
  }
  systemMotion.addEventListener('change', applyMotion);
  document.addEventListener('visibilitychange', onVisibility);

  async function connect() {
    const off = await onSettings((settings) => {
      revision++;
      apply(settings);
    });
    if (disposed) return off();
    unlisten = off;
    const before = revision;
    await Promise.all([
      onVisualizerFrame((bands) => {
        if (!disposed && !document.hidden) renderer?.receive(bands);
      }),
      settingsCommands.get().then((settings) => {
        if (revision === before) apply(settings);
      }),
    ]);
  }
  void connect().catch((error) => console.warn('Desktop effect IPC unavailable', error));
  window.addEventListener(
    'pagehide',
    () => {
      disposed = true;
      renderer?.clear();
      unlisten?.();
      systemMotion.removeEventListener('change', applyMotion);
      document.removeEventListener('visibilitychange', onVisibility);
    },
    { once: true },
  );
}

const canvas = document.querySelector<HTMLCanvasElement>('#light');
if (inTauri && canvas) start(canvas);
