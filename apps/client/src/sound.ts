export type SoundCue = 'tap' | 'turn' | 'dice' | 'build' | 'settlement' | 'city' | 'trade' | 'robber' | 'robbed' | 'card' | 'cardLand' | 'warning'
  | 'start' | 'win' | 'gameOver' | 'award' | 'seven' | 'attention' | 'offer' | 'refused' | 'chat' | 'join' | 'leave'
  | 'sail' | 'discover' | 'steel' | 'drum' | 'drums' | 'learn' | 'coin' | 'splash' | 'wagon'
  | 'open' | 'close' | 'toggle' | 'pick' | 'spot' | 'confirm' | 'ready' | 'allReady'
  | 'deal' | 'discard' | 'bank' | 'accepted' | 'declined' | 'withdraw' | 'pass' | 'knight' | 'lost' | 'nearWin' | 'crumble'
  | 'stone' | 'pirate' | 'launch' | 'camel' | 'boot' | 'load';

const SOUND_SETTINGS = {
  volume: 0.11, stepSeconds: 0.075, fadeSeconds: 0.18, attackSeconds: 0.012, silenceGain: 0.001,
  /** Cues that arrive together play one after another, this far apart. */
  cueGapSeconds: 0.22,
  noiseSeconds: 2, noiseSharpness: 1.4,
  /** An audio context keeps a thread and the sound card busy even in silence, so it sleeps after this long. */
  sleepMs: 4000,
  /** The sea in the background: a low hiss that swells every `swellSeconds`. */
  sea: { hz: 420, level: 0.1, swell: 0.055, swellSeconds: 9, fadeSeconds: 1.5 },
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
/** One sound of a cue. 'noise' is a hiss around `hz`. `to`: the pitch it slides to. Times are in seconds, `level` is against the other cues. */
interface Note { hz: number; to?: number; at?: number; length?: number; level?: number; wave?: OscillatorType | 'noise' }
/** Notes one after another, all alike. */
const tune = (hz: readonly number[], step: number = SOUND_SETTINGS.stepSeconds, like: Partial<Note> = {}): Note[] => hz.map((pitch, index) => ({ ...like, hz: pitch, at: index * step }));
const low = { wave: 'triangle' } as const;
/** Something heavy set down: a thud with a knock in it. */
const thud = (at: number, hz: number): Note[] => [{ hz: 1500, at, length: .06, level: 1.5, wave: 'noise' }, { hz, to: hz * .6, at, length: .13, level: 1.6, wave: 'triangle' }];
/** A flick of a card. */
const flick = (at: number, hz: number): Note => ({ hz, at, length: .055, level: 1.5, wave: 'noise' });
const drum = (at: number): Note[] => [{ hz: 105, to: 48, at, length: .34, level: 2.4 }, { hz: 320, at, length: .07, level: 1.1, wave: 'noise' }];
/**
 * The synthesized cues. Dice, settlement, city and cardLand only play like this when their files are unavailable.
 * 988 Hz belongs to the warning alone: a browser test counts it.
 */
export const NOTES: Record<SoundCue, readonly Note[]> = {
  tap: tune([440]), turn: tune([523, 659, 784]), trade: tune([587, 784]), card: tune([523, 698]), cardLand: tune([880]), warning: tune([988, 988]),
  dice: [0, .07, .15, .2].map(at => ({ hz: 2600, at, length: .06, level: 1.6, wave: 'noise' as const })),
  build: [{ hz: 1100, length: .05, level: 1.8, wave: 'noise' }, ...tune([330, 440], .09, low)],
  settlement: tune([196], 0, low), city: tune([165, 147], .1, low),
  robber: tune([311, 220], .11, low), robbed: tune([247, 196, 165], .11, low),
  start: tune([392, 523, 659, 784], .11, { length: .4 }),
  win: [...tune([523, 659, 784, 1047], .13, { length: .35 }), ...tune([659, 784, 1047, 1319], 0, { length: 1.3, level: .6 }).map(note => ({ ...note, at: .56 }))],
  gameOver: tune([523, 440, 392, 330], .2, { length: .5 }),
  award: tune([784, 1047, 1319], .1, { length: .4 }),
  seven: [{ hz: 175, to: 117, length: .6, level: 1.4, wave: 'triangle' }, { hz: 185, to: 123, length: .6, level: .8, wave: 'triangle' }],
  attention: tune([698, 698], .16), offer: tune([587, 784, 1175], .09), refused: tune([220, 185], .1, low),
  chat: tune([1175, 1397], .06, { length: .12, level: .6 }), join: tune([440, 660], .1), leave: tune([660, 440], .1),
  sail: [{ hz: 500, to: 1500, length: .55, level: 2.2, wave: 'noise' }],
  discover: tune([659, 880, 1175, 1760], .09, { length: .45, level: .8 }),
  steel: [{ hz: 5200, length: .09, level: 1.2, wave: 'noise' }, { hz: 2093, length: .4, level: .5 }, { hz: 3136, length: .3, level: .3 }],
  drum: drum(0), drums: [0, .22, .44, .55, .66].flatMap(drum),
  learn: tune([392, 494, 587, 784], .07, { level: .8 }), coin: tune([1568, 2093], .07, { length: .28, level: .6 }),
  splash: [{ hz: 2600, to: 450, length: .38, level: 1.8, wave: 'noise' }],
  wagon: [0, .13, .3, .43].flatMap((at): Note[] => [{ hz: 420, at, length: .06, level: 2, wave: 'noise' }, { hz: 150, to: 95, at, length: .1, level: 1.2, wave: 'triangle' }]),
  // The interface: short and quiet, because they are heard most.
  open: [{ hz: 800, to: 2000, length: .13, level: 1.2, wave: 'noise' }], close: [{ hz: 2000, to: 800, length: .13, level: 1.2, wave: 'noise' }],
  toggle: tune([660, 880], .045, { length: .07, level: .6 }), pick: [flick(0, 3400)], spot: tune([520], 0, { ...low, length: .08 }),
  confirm: tune([523, 784], .06, { length: .14, level: .8 }), ready: tune([587, 880], .07, { length: .16, level: .8 }), allReady: tune([523, 659, 880], .09, { length: .3 }),
  // Cards and trades
  deal: [flick(0, 2400), flick(.07, 2700), flick(.14, 3000)], discard: [flick(0, 2600), flick(.08, 2100), flick(.16, 1600)],
  bank: [flick(0, 2400), ...tune([1319, 1760], .08, { length: .2, level: .6 }).map(note => ({ ...note, at: note.at! + .08 }))],
  accepted: tune([659, 880], .08, { length: .22 }), declined: tune([392, 311], .1, low), withdraw: tune([587, 440], .09, { level: .7 }),
  // The course of the game
  pass: [{ hz: 1500, to: 700, length: .16, level: 1.2, wave: 'noise' }, { hz: 392, at: .05, length: .16, level: .6 }],
  knight: [0, .1, .26, .36].flatMap((at, i): Note[] => [{ hz: i % 2 ? 150 : 190, to: 105, at, length: .08, level: 1.6, wave: 'triangle' }, { hz: 900, at, length: .04, level: 1.4, wave: 'noise' }]),
  lost: tune([659, 523, 415], .12, { length: .3 }), nearWin: tune([440, 440, 587], .15, { ...low, length: .32, level: 1.2 }),
  crumble: [{ hz: 750, to: 160, length: .5, level: 2.2, wave: 'noise' }, { hz: 125, to: 50, length: .45, level: 1.2, wave: 'triangle' }],
  // The expansions
  stone: [...thud(0, 170), ...thud(.14, 140)], load: thud(0, 200), boot: [{ hz: 320, to: 150, length: .2, level: 1.4, wave: 'triangle' }, { hz: 600, to: 250, at: .05, length: .16, level: 1.6, wave: 'noise' }],
  pirate: [{ hz: 98, to: 92, length: .75, level: 1.5, wave: 'triangle' }, { hz: 147, to: 138, length: .75, level: .9, wave: 'triangle' }],
  launch: [{ hz: 240, to: 330, length: .16, level: 1, wave: 'triangle' }, { hz: 2200, to: 500, at: .14, length: .36, level: 1.8, wave: 'noise' }],
  camel: tune([1397, 1661, 1397], .13, { length: .3, level: .55 })
};
let context: AudioContext | undefined;
let sleep: ReturnType<typeof setTimeout> | undefined;
/** The volume of the sea while it plays. */
let sea: GainNode | undefined;
let seaSource: AudioBufferSourceNode | undefined;
const STORAGE_KEYS = { enabled: 'hex-harbor:sound', volume: 'hex-harbor:volume', sea: 'hex-harbor:sea' } as const;
let enabled = localStorage.getItem(STORAGE_KEYS.enabled) !== 'off';
const storedVolume = Number(localStorage.getItem(STORAGE_KEYS.volume) ?? 1);
/** Master volume from 0 to 1, applied on top of each cue's own level. */
let volume = Number.isFinite(storedVolume) ? Math.min(1, Math.max(0, storedVolume)) : 1;
const samples = new Map<string, Promise<AudioBuffer | undefined>>();

export function soundEnabled(): boolean { return enabled; }
export function setSoundEnabled(value: boolean): void {
  enabled = value;
  localStorage.setItem(STORAGE_KEYS.enabled, value ? 'on' : 'off');
  playSea();
}
export function soundVolume(): number { return volume; }
export function setSoundVolume(value: number): void {
  volume = Math.min(1, Math.max(0, value));
  localStorage.setItem(STORAGE_KEYS.volume, String(volume));
  playSea();
}
let seaOn = localStorage.getItem(STORAGE_KEYS.sea) === 'on';
export function seaEnabled(): boolean { return seaOn; }
export function setSeaEnabled(value: boolean): void {
  seaOn = value;
  localStorage.setItem(STORAGE_KEYS.sea, value ? 'on' : 'off');
  playSea();
}

function audioContext(): AudioContext {
  context ??= new AudioContext();
  if (context.state === 'suspended') void context.resume();
  clearTimeout(sleep);
  if (!sea) sleep = setTimeout(() => void context?.suspend(), SOUND_SETTINGS.sleepMs);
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
if (typeof window !== 'undefined') {
  window.addEventListener('pointerdown', () => { preload(); playSea(); }, { once: true }); // no sound may start before a gesture
  document.addEventListener('visibilitychange', () => playSea());
}

let noise: AudioBuffer | undefined;
function hiss(audio: BaseAudioContext): AudioBuffer {
  if (noise?.sampleRate === audio.sampleRate) return noise;
  noise = audio.createBuffer(1, audio.sampleRate * SOUND_SETTINGS.noiseSeconds, audio.sampleRate);
  const channel = noise.getChannelData(0);
  for (let index = 0; index < channel.length; index++) channel[index] = Math.random() * 2 - 1;
  return noise;
}

/** Starts, stops or adjusts the sea to match the settings; a hidden tab is quiet. */
function playSea(): void {
  try {
    const wanted = seaOn && enabled && volume > 0 && !document.hidden, { hz, level, swell, swellSeconds, fadeSeconds } = SOUND_SETTINGS.sea;
    if (!wanted) {
      seaSource?.stop();
      sea = seaSource = undefined;
      if (context) audioContext(); // goes back to sleep
      return;
    }
    if (!sea) {
      const audio = context ?? audioContext(), filter = audio.createBiquadFilter(), waves = audio.createOscillator(), depth = audio.createGain(), swelling = audio.createGain();
      sea = audio.createGain(); sea.gain.value = 0;
      seaSource = audio.createBufferSource(); seaSource.buffer = hiss(audio); seaSource.loop = true;
      filter.type = 'lowpass'; filter.frequency.value = hz;
      swelling.gain.value = level; depth.gain.value = swell; waves.frequency.value = 1 / swellSeconds;
      waves.connect(depth).connect(swelling.gain);
      seaSource.connect(filter).connect(swelling).connect(sea).connect(audio.destination);
      waves.start(); seaSource.start();
      seaSource.onended = () => waves.stop();
    }
    sea.gain.setTargetAtTime(volume, audioContext().currentTime, fadeSeconds / 3);
  } catch { /* Audio is optional. */ }
}

/** Plays a cue's notes from `begin`, as loud as `loudness` (0 to 1). */
export function synthesize(audio: BaseAudioContext, cue: SoundCue, begin: number, loudness: number): void {
  for (const { hz, to, at = 0, length = SOUND_SETTINGS.fadeSeconds, level = 1, wave = 'sine' } of NOTES[cue]) {
    const start = begin + at, end = start + length;
    const gain = audio.createGain();
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(SOUND_SETTINGS.volume * level * loudness, start + SOUND_SETTINGS.attackSeconds);
    gain.gain.exponentialRampToValueAtTime(SOUND_SETTINGS.silenceGain, end);
    gain.connect(audio.destination);
    let source: AudioScheduledSourceNode, pitch: AudioParam;
    if (wave === 'noise') {
      const hissing = audio.createBufferSource(), filter = audio.createBiquadFilter();
      hissing.buffer = hiss(audio); filter.type = 'bandpass'; filter.Q.value = SOUND_SETTINGS.noiseSharpness;
      hissing.connect(filter).connect(gain);
      source = hissing; pitch = filter.frequency;
    } else {
      const oscillator = audio.createOscillator();
      oscillator.type = wave; oscillator.connect(gain);
      source = oscillator; pitch = oscillator.frequency;
    }
    pitch.setValueAtTime(hz, start);
    if (to) pitch.exponentialRampToValueAtTime(to, end);
    source.start(start);
    source.stop(end);
  }
}

// Browser tests measure what each cue sounds like through this; production builds drop it.
if (import.meta.env.MODE === 'e2e') Object.assign(window, { hexSound: { cues: Object.keys(NOTES), synthesize } });

/** What a click on something of the page sounds like; nothing for what is not a control. */
export function clickCue(target: Element): SoundCue | undefined {
  if (target.closest('[data-legal-placement], [data-suggest-spot]')) return 'spot';
  const control = target.closest('button, [role="button"], input[type="checkbox"], summary');
  if (!control || control.matches(':disabled, [aria-disabled="true"]')) return undefined;
  if (control.matches('.route-stop')) return 'sail';
  if (control.matches('[aria-label^="Close"]')) return 'close';
  if (control.matches('input, [aria-pressed]')) return 'toggle';
  if (control.matches('.resource, .offer-card, .tray-card > button, .card-choice button, .development-cards button, .development-picker-resources button, .table-cards button')) return 'pick';
  return control.matches('.btn-primary') ? 'confirm' : 'tap';
}
// Chosen before the page answers the click, which can take away what was clicked; played after it, so the switch that turns the sound on is heard.
if (typeof document !== 'undefined') document.addEventListener('click', event => { const cue = event.target instanceof Element && clickCue(event.target); if (cue) setTimeout(() => playSound(cue)); }, true);

/** Cues that happen at the same moment, in order of importance. */
export const playSounds = (cues: readonly SoundCue[]): void => cues.forEach((cue, index) => playSound(cue, index * SOUND_SETTINGS.cueGapSeconds));

export function playSound(cue: SoundCue, delay = 0): void {
  if (!enabled || volume === 0) return;
  try {
    const audio = audioContext();
    const recorded = RECORDED[cue];
    if (!recorded) { synthesize(audio, cue, audio.currentTime + delay, volume); return; }
    void sample(audio, recorded.file).then(buffer => {
      if (!enabled) return;
      if (!buffer) { synthesize(audio, cue, audio.currentTime + delay, volume); return; }
      const gain = audio.createGain();
      gain.gain.value = SOUND_SETTINGS.recordedVolume * volume;
      gain.connect(audio.destination);
      for (let index = 0; index < recorded.repeats; index++) {
        const source = audio.createBufferSource();
        source.buffer = buffer;
        source.playbackRate.value = 0.95 + Math.random() * 0.1;
        source.connect(gain);
        source.start(audio.currentTime + delay + index * recorded.gapSeconds);
      }
    });
  } catch { /* Audio is optional when a browser has no output device. */ }
}
