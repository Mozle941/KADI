import { createAudioPlayer, type AudioPlayer } from 'expo-audio';

type UiSound = 'select' | 'action' | 'confirm';

const sources: Record<UiSound, number> = {
  select: require('../assets/sounds/card-select.wav'),
  action: require('../assets/sounds/table-action.wav'),
  confirm: require('../assets/sounds/suit-confirm.wav'),
};

const players: Partial<Record<UiSound, AudioPlayer>> = {};
let enabled = true;

export function setUiSoundsEnabled(value: boolean): void {
  enabled = value;
}

export function areUiSoundsEnabled(): boolean {
  return enabled;
}

/** Play one short, quiet effect from the triggering gesture; audio is best-effort. */
export function playUiSound(sound: UiSound): void {
  if (!enabled) return;
  try {
    const player = players[sound] ?? (players[sound] = createAudioPlayer(sources[sound]));
    player.volume = 0.28;
    const replay = (): void => {
      try { player.play(); } catch { /* Playback is deliberately best-effort. */ }
    };
    void player.seekTo(0).then(replay, replay);
  } catch {
    // A muted device, browser autoplay policy, or unavailable audio device must never block play.
  }
}
