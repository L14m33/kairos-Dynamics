/**
 * Sonidos sintetizados con Web Audio (sin archivos externos). Son opcionales:
 * solo suenan si el jugador los activó en PROFILE.
 */
export type SoundName = 'notify' | 'reward' | 'levelUp' | 'error';

type Note = [freq: number, start: number, duration: number];

const SCORES: Record<SoundName, { wave: OscillatorType; notes: Note[] }> = {
  notify: { wave: 'triangle', notes: [[880, 0, 0.12], [1318.5, 0.09, 0.2]] },
  reward: {
    wave: 'triangle',
    notes: [[523.25, 0, 0.16], [659.25, 0.08, 0.16], [783.99, 0.16, 0.2], [1046.5, 0.26, 0.4]],
  },
  levelUp: {
    wave: 'triangle',
    notes: [[392, 0, 0.18], [523.25, 0.1, 0.18], [659.25, 0.2, 0.18], [783.99, 0.3, 0.22], [1046.5, 0.42, 0.6], [1318.5, 0.42, 0.6]],
  },
  error: { wave: 'sine', notes: [[246.9, 0, 0.16], [185, 0.12, 0.28]] },
};

let context: AudioContext | null = null;

function audioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  context ??= new Ctor();
  if (context.state === 'suspended') void context.resume();
  return context;
}

export function playSound(name: SoundName, volume = 0.5): void {
  try {
    const ac = audioContext();
    if (!ac) return;
    const master = ac.createGain();
    master.gain.value = Math.min(1, Math.max(0, volume)) * 0.22;
    master.connect(ac.destination);
    const t0 = ac.currentTime + 0.02;
    const { wave, notes } = SCORES[name];
    for (const [freq, start, duration] of notes) {
      const osc = ac.createOscillator();
      osc.type = wave;
      osc.frequency.value = freq;
      const env = ac.createGain();
      env.gain.setValueAtTime(0.0001, t0 + start);
      env.gain.exponentialRampToValueAtTime(1, t0 + start + 0.015);
      env.gain.exponentialRampToValueAtTime(0.0001, t0 + start + duration);
      osc.connect(env).connect(master);
      osc.start(t0 + start);
      osc.stop(t0 + start + duration + 0.05);
    }
  } catch {
    // Sin audio disponible: se ignora en silencio.
  }
}
