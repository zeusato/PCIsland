import { flushSync, mount, unmount } from 'svelte';
import { afterEach, expect, it, vi } from 'vitest';
import { live } from '$lib/stores/live.svelte';
import { settingsCommands } from '$lib/ipc/commands';
import type { Settings } from '$lib/ipc/bindings/Settings';
import DesktopEffectSwitch from './DesktopEffectSwitch.svelte';

afterEach(() => {
  live.settings = null;
  vi.restoreAllMocks();
});

it('toggles only the wallpaper effect, stays inside the island and reflects changes from Music', async () => {
  const settings = {
    app: { language: 'vi' },
    ui: { accent: 'orange', glowIntensity: 1 },
    visualizer: { desktopEffect: true, desktopPreset: 'ripples' },
  } as Settings;
  live.settings = settings;
  const saved = { ...settings, visualizer: { ...settings.visualizer, desktopEffect: false } };
  const update = vi.spyOn(settingsCommands, 'update').mockResolvedValueOnce(saved)
    .mockRejectedValueOnce(new Error('write failed'));
  const host = document.createElement('div');
  const view = host.appendChild(document.createElement('div'));
  const pinPlayer = vi.fn();
  host.addEventListener('click', pinPlayer);
  const component = mount(DesktopEffectSwitch, { target: view, props: { compact: true } });
  try {
    flushSync();
    const toggle = host.querySelector('button')!;
    expect(toggle.getAttribute('aria-checked')).toBe('true');
    toggle.click();
    await vi.waitFor(() => expect(toggle.getAttribute('aria-checked')).toBe('false'));
    expect(update).toHaveBeenCalledWith('visualizer', { desktopEffect: false });
    expect(pinPlayer).not.toHaveBeenCalled();
    expect(live.settings?.visualizer.desktopPreset).toBe('ripples');
    live.settings = settings;
    flushSync();
    expect(toggle.getAttribute('aria-checked')).toBe('true');
    toggle.click();
    await vi.waitFor(() => expect(toggle.title).toContain('Chưa lưu'));
    expect(toggle.getAttribute('aria-checked')).toBe('true');
  } finally {
    await unmount(component);
  }
});
