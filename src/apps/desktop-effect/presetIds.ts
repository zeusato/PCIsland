export const DESKTOP_PRESETS = ['taskbar', 'ripples', 'stardust', 'bars'] as const;
export type DesktopPreset = (typeof DESKTOP_PRESETS)[number];

export function desktopPreset(name: string): DesktopPreset {
  return DESKTOP_PRESETS.find((preset) => preset === name) ?? 'taskbar';
}
