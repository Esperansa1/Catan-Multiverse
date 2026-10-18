export type SoundCue = 'tap' | 'turn' | 'dice' | 'build' | 'trade' | 'robber' | 'robbed' | 'card' | 'error';

const SOUND_SETTINGS = {
  volume: 0.11, noteSeconds: 0.12, stepSeconds: 0.075, fadeSeconds: 0.18,
  attackSeconds: 0.012, silenceGain: 0.001, diceDurationNotes: 2, diceVolumeFactor: 0.55
} as const;
const NOTES: Record<Exclude<SoundCue, 'dice'>, readonly number[]> = {
  tap: [440], turn: [523, 659, 784], build: [330, 440], trade: [587, 784],
  robber: [311, 220], robbed: [247, 196], card: [523, 698], error: [220, 196]
};
let context: AudioContext | undefined;
let enabled = localStorage.getItem('hex-harbor:sound') !== 'off';

export function soundEnabled(): boolean { return enabled; }
export function setSoundEnabled(value: boolean): void {
  enabled = value;
  localStorage.setItem('hex-harbor:sound', value ? 'on' : 'off');
}

export function playSound(cue: SoundCue): void {
  if (!enabled) return;
  try {
    context ??= new AudioContext();
    if (context.state === 'suspended') void context.resume();
    const audio = context;
    if (cue === 'dice') {
      const duration = SOUND_SETTINGS.noteSeconds * SOUND_SETTINGS.diceDurationNotes;
      const buffer = audio.createBuffer(1, Math.ceil(audio.sampleRate * duration), audio.sampleRate);
      const channel = buffer.getChannelData(0);
      for (let index = 0; index < channel.length; index++) channel[index] = (Math.random() * 2 - 1) * Math.exp(-index / (audio.sampleRate * SOUND_SETTINGS.noteSeconds));
      const source = audio.createBufferSource();
      const gain = audio.createGain();
      source.buffer = buffer;
      gain.gain.value = SOUND_SETTINGS.volume * SOUND_SETTINGS.diceVolumeFactor;
      source.connect(gain).connect(audio.destination);
      source.start();
      return;
    }
    NOTES[cue].forEach((frequency, index) => {
      const start = audio.currentTime + index * SOUND_SETTINGS.stepSeconds;
      const oscillator = audio.createOscillator();
      const gain = audio.createGain();
      oscillator.type = cue === 'robber' || cue === 'robbed' ? 'triangle' : 'sine';
      oscillator.frequency.setValueAtTime(frequency, start);
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(SOUND_SETTINGS.volume, start + SOUND_SETTINGS.attackSeconds);
      gain.gain.exponentialRampToValueAtTime(SOUND_SETTINGS.silenceGain, start + SOUND_SETTINGS.fadeSeconds);
      oscillator.connect(gain).connect(audio.destination);
      oscillator.start(start);
      oscillator.stop(start + SOUND_SETTINGS.fadeSeconds);
    });
  } catch { /* Audio is optional when a browser has no output device. */ }
}
