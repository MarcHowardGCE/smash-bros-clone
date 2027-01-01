/** Shared mute and independent music and effects levels for settings and pause. */
import type { AudioManager } from '../audio/AudioManager.js';
import type { MenuButton } from './MenuNavigator.js';

export interface AudioSettingsDeps {
  audioManager: AudioManager;
  onChanged: () => void;
}

export function createAudioSettingsRows({audioManager, onChanged}: AudioSettingsDeps): {
  container: HTMLElement;
  buttons: MenuButton[];
} {
  const container = document.createElement('div');
  container.id = 'audio-settings';
  const mute = document.createElement('button');
  mute.id = 'mute-btn';
  mute.className = 'ui-btn';
  mute.type = 'button';
  const showMute = () => {
    mute.textContent = audioManager.isMuted() ? 'Sound: Muted' : 'Sound: On';
  };
  const toggle = () => {
    audioManager.toggleMuted();
    showMute();
    onChanged();
  };
  showMute();
  mute.addEventListener('click', toggle);
  container.append(mute);

  function level(id: string, name: string, get: () => number, set: (value: number) => void): MenuButton {
    const row = document.createElement('div');
    row.id = id;
    row.className = 'ui-btn audio-volume-row';
    row.setAttribute('role', 'slider');
    row.tabIndex = -1;
    row.setAttribute('aria-label', name + ' volume');
    const label = document.createElement('span');
    label.textContent = name;
    const value = document.createElement('span');
    const show = () => {
      const percent = Math.round(get() * 100);
      value.textContent = `◀ ${percent}% ▶`;
      row.setAttribute('aria-valuenow', String(percent));
      row.setAttribute('aria-valuetext', percent + '%');
      row.style.setProperty('--level', percent + '%');
    };
    const adjust = (ratio: number) => {
      set(Math.max(0, Math.min(1, ratio)));
      show();
      onChanged();
    };
    const pointer = (event: PointerEvent) => {
      const rect = row.getBoundingClientRect();
      if (rect.width) adjust((event.clientX - rect.left) / rect.width);
    };
    let dragging = false;
    row.addEventListener('pointerdown', event => {
      dragging = true;
      row.setPointerCapture?.(event.pointerId);
      pointer(event);
    });
    row.addEventListener('pointermove', event => { if (dragging) pointer(event); });
    for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      row.addEventListener(event, () => { dragging = false; });
    }
    show();
    row.append(label, value);
    container.append(row);
    return {
      id, element: row, onActivate: () => {},
      onAdjust: delta => adjust(get() + delta * 0.05),
    };
  }

  return {container, buttons: [
    {id: mute.id, element: mute, onActivate: toggle},
    level('volume-row', 'Music', () => audioManager.getVolume(), v => audioManager.setVolume(v)),
    level('effects-row', 'Effects', () => audioManager.getEffectsVolume(), v => audioManager.setEffectsVolume(v)),
  ]};
}
