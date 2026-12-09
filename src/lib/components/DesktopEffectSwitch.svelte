<script lang="ts">
  import Sparkles from '@lucide/svelte/icons/sparkles';
  import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
  import { live, updateSettings } from '$lib/stores/live.svelte';
  import { t } from '$lib/i18n/index.svelte';

  let { compact = false }: { compact?: boolean } = $props();
  let saving = $state(false);
  let failed = $state(false);
  const enabled = $derived(live.settings?.visualizer?.desktopEffect ?? false);
  const action = $derived(t(enabled ? 'music.effectTurnOff' : 'music.effectTurnOn'));

  async function toggle(event: MouseEvent) {
    event.stopPropagation();
    if (saving || !live.settings) return;
    saving = true;
    failed = false;
    try {
      await updateSettings('visualizer', { desktopEffect: !enabled });
    } catch {
      failed = true;
    } finally {
      saving = false;
    }
  }
</script>

<button
  type="button"
  role="switch"
  class:compact
  aria-checked={enabled}
  aria-label={t('music.desktopEffect')}
  title={failed ? t('music.desktopEffectError') : action}
  disabled={!live.settings || saving}
  onclick={toggle}
  ondblclick={(event) => event.stopPropagation()}
>
  {#if failed}
    <TriangleAlert class="error" aria-hidden="true" />
  {:else}
    <Sparkles aria-hidden="true" />
  {/if}
  {#if !compact}<span>{t('music.effectShort')}</span>{/if}
</button>

<style>
  button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: none;
    gap: var(--sp-2);
    height: var(--sp-8);
    padding: 0 var(--sp-4);
    border: 1px solid transparent;
    border-radius: var(--r-control);
    background: var(--c-surface-2);
    color: var(--c-text-2);
    font-size: var(--fs-caption);
    cursor: pointer;
  }
  button.compact { width: var(--sp-8); padding: 0; border-radius: var(--r-pill); }
  button :global(svg) { width: var(--sp-6); height: var(--sp-6); }
  button[aria-checked='true'] { background: var(--c-accent-soft); color: var(--c-accent-bright); }
  button:hover:not(:disabled) { border-color: currentColor; }
  button :global(.error) { color: var(--c-warning); }
</style>
