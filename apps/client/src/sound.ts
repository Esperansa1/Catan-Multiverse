export type SoundCue = 'tap' | 'turn' | 'dice' | 'build' | 'settlement' | 'city' | 'trade' | 'robber' | 'robbed' | 'card' | 'cardLand' | 'warning' | 'error';

const SOUND_SETTINGS = {
  volume: 0.11, noteSeconds: 0.12, stepSeconds: 0.075, fadeSeconds: 0.18,
  attackSeconds: 0.012, silenceGain: 0.001, diceDurationNotes: 2, diceVolumeFactor: 0.55,
  /** Recorded samples are mastered much louder than the synthesized tones. */
  recordedVolume: 0.5
} as const;
const SOUND_ROOT = `${import.meta.env.BASE_URL.replace(/\/$/, '')}/sounds`;
/** Recorded cues: each file plays once per entry, `gapSeconds` apart (a city is two knocks). */
const RECORDED: Partial<Record<SoundCue, { file: string; repeats: number; gapSeconds: number }>> = {
  dice: { file: `${SOUND_ROOT}/dice-roll.ogg`, repeats: 1, gapSeconds: 0 },
  settlement: { file: `${SOUND_ROOT}/knock-settlement.ogg`, repeats: 1, gapSeconds: 0 },
  city: { file: `${SOUND_ROOT}/knock-city.ogg`, repeats: 2, gapSeconds: 0.12 },
  cardLand: { file: `${SOUND_ROOT}/card-land.ogg`, repeats: 1, gapSeconds: 0 }
};
/** Synthesized fallbacks; settlement and city are low triangle thumps when their files are unavailable. */
const NOTES: Record<Exclude<SoundCue, 'dice'>, readonly number[]> = {
  tap: [440], turn: [523, 659, 784], build: [330, 440], settlement: [196], city: [165, 147], trade: [587, 784],
  robber: [311, 220], robbed: [247, 196], card: [523, 698], cardLand: [880], warning: [988, 988], error: [220, 196]
};
const TRIANGLE_CUES: ReadonlySet<SoundCue> = new Set(['robber', 'robbed', 'settlement', 'city']);
let context: AudioContext | undefined;
const STORAGE_KEYS = { enabled: 'hex-harbor:sound', volume: 'hex-harbor:volume' } as const;
let enabled = localStorage.getItem(STORAGE_KEYS.enabled) !== 'off';
const storedVolume = Number(localStorage.getItem(STORAGE_KEYS.volume) ?? 1);
/** Master volume from 0 to 1, applied on top of each cue's own level. */
let volume = Number.isFinite(storedVolume) ? Math.min(1, Math.max(0, storedVolume)) : 1;
const samples = new Map<string, Promise<AudioBuffer | undefined>>();

export function soundEnabled(): boolean { return enabled; }
export function setSoundEnabled(value: boolean): void {
  enabled = value;
  localStorage.setItem(STORAGE_KEYS.enabled, value ? 'on' : 'off');
}
export function soundVolume(): number { return volume; }
export function setSoundVolume(value: number): void {
  volume = Math.min(1, Math.max(0, value));
  localStorage.setItem(STORAGE_KEYS.volume, String(volume));
}

function audioContext(): AudioContext {
  context ??= new AudioContext();
  if (context.state === 'suspended') void context.resume();
  return context;
}

/** Fetches and decodes a file once; `undefined` means it failed and the synthesized cue is used. */
function sample(audio: AudioContext, file: string): Promise<AudioBuffer | undefined> {
  let loading = samples.get(file);
  if (!loading) {
    loading = fetch(file).then(response => response.ok ? response.arrayBuffer() : Promise.reject(new Error(file)))
      .then(data => audio.decodeAudioData(data)).catch(() => undefined);
    samples.set(file, loading);
  }
  return loading;
}

/** Loads the recorded cues on the first gesture, so the first roll is not delayed by a download. */
function preload(): void {
  try {
    const audio = audioContext();
    for (const entry of Object.values(RECORDED)) if (entry) void sample(audio, entry.file);
  } catch { /* Audio is optional. */ }
}
if (typeof window !== 'undefined') window.addEventListener('pointerdown', preload, { once: true });

function playSynthesized(audio: AudioContext, cue: SoundCue): void {
  if (cue === 'dice') {
    const duration = SOUND_SETTINGS.noteSeconds * SOUND_SETTINGS.diceDurationNotes;
    const buffer = audio.createBuffer(1, Math.ceil(audio.sampleRate * duration), audio.sampleRate);
    const channel = buffer.getChannelData(0);
    for (let index = 0; index < channel.length; index++) channel[index] = (Math.random() * 2 - 1) * Math.exp(-index / (audio.sampleRate * SOUND_SETTINGS.noteSeconds));
    const source = audio.createBufferSource();
    const gain = audio.createGain();
    source.buffer = buffer;
    gain.gain.value = SOUND_SETTINGS.volume * SOUND_SETTINGS.diceVolumeFactor * volume;
    source.connect(gain).connect(audio.destination);
    source.start();
    return;
  }
  NOTES[cue].forEach((frequency, index) => {
    const start = audio.currentTime + index * SOUND_SETTINGS.stepSeconds;
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();
    oscillator.type = TRIANGLE_CUES.has(cue) ? 'triangle' : 'sine';
    oscillator.frequency.setValueAtTime(frequency, start);
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(SOUND_SETTINGS.volume * volume, start + SOUND_SETTINGS.attackSeconds);
    gain.gain.exponentialRampToValueAtTime(SOUND_SETTINGS.silenceGain, start + SOUND_SETTINGS.fadeSeconds);
    oscillator.connect(gain).connect(audio.destination);
    oscillator.start(start);
    oscillator.stop(start + SOUND_SETTINGS.fadeSeconds);
  });
}

export function playSound(cue: SoundCue): void {
  if (!enabled || volume === 0) return;
  try {
    const audio = audioContext();
    const recorded = RECORDED[cue];
    if (!recorded) { playSynthesized(audio, cue); return; }
    void sample(audio, recorded.file).then(buffer => {
      if (!enabled) return;
      if (!buffer) { playSynthesized(audio, cue); return; }
      const gain = audio.createGain();
      gain.gain.value = SOUND_SETTINGS.recordedVolume * volume;
      gain.connect(audio.destination);
      for (let index = 0; index < recorded.repeats; index++) {
        const source = audio.createBufferSource();
        source.buffer = buffer;
        source.playbackRate.value = 0.95 + Math.random() * 0.1;
        source.connect(gain);
        source.start(audio.currentTime + index * recorded.gapSeconds);
      }
    });
  } catch { /* Audio is optional when a browser has no output device. */ }
}
