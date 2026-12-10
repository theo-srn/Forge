// Signal de fin de récup : bip (Web Audio) et vibration.

let ctx: AudioContext | null = null;

/**
 * À appeler pendant un geste de l'utilisateur (un tap) : les navigateurs mobiles
 * n'autorisent le son qu'à cette condition.
 */
export function primeAudio() {
  try {
    if (!ctx) {
      const w = window as unknown as { webkitAudioContext?: typeof AudioContext };
      const Ctor = window.AudioContext ?? w.webkitAudioContext;
      if (!Ctor) return;
      // iOS : en mode « ambient », le bip se mélange à la musique en cours au lieu de la couper.
      const nav = navigator as unknown as { audioSession?: { type: string } };
      if (nav.audioSession) {
        try {
          nav.audioSession.type = 'ambient';
        } catch {
          /* non pris en charge */
        }
      }
      ctx = new Ctor();
    }
    if (ctx.state !== 'running') void ctx.resume();
  } catch {
    ctx = null;
  }
}

/** Trois bips courts, le dernier plus aigu. */
export function beep() {
  if (!ctx) return;
  try {
    if (ctx.state !== 'running') void ctx.resume();
    const t0 = ctx.currentTime + 0.03;
    [0, 0.22, 0.44].forEach((offset, i) => {
      const last = i === 2;
      const osc = ctx!.createOscillator();
      const gain = ctx!.createGain();
      const start = t0 + offset;
      const length = last ? 0.34 : 0.15;
      osc.type = 'sine';
      osc.frequency.value = last ? 1175 : 880;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.32, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
      osc.connect(gain);
      gain.connect(ctx!.destination);
      osc.start(start);
      osc.stop(start + length + 0.05);
    });
  } catch {
    /* le son reste un plus : on n'interrompt rien */
  }
}

/** La vibration n'existe pas sur iPhone (limite d'iOS). */
export const canVibrate = typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';

export function buzz(pattern: number | number[]) {
  try {
    if (canVibrate) navigator.vibrate(pattern);
  } catch {
    /* ignoré */
  }
}
