// The draft room's sounds: which one a change in the draft makes (soundFor, pure), and playing it. The
// siren is a recording (public/sounds/siren.mp3); the rest are made with Web Audio as things being struck.

export type Sound = "start" | "pick" | "turn" | "clock" | "end";
/** What the sounds depend on: the draft, picks made, whether it still waits for its siren, whose pick, the user's clock. */
export type Moment = {
  id: string; picks: number; starting: boolean; paused: boolean; yours: boolean; over: boolean; secondsLeft: number | null;
};

/** The user's clock ticks aloud from here down. */
export const LAST_SECONDS = 5;

/** The sound for going from one moment to the next; null for silence (opening a saved draft, undo, nothing changed). */
export function soundFor(before: Moment | null, now: Moment): Sound | null {
  const siren = (m: Moment) => m.starting && !m.paused;
  if (before === null || before.id !== now.id) return siren(now) ? "start" : null;
  if (now.picks > before.picks) return now.over ? "end" : now.yours ? "turn" : "pick";
  if (now.picks < before.picks) return null;
  if (siren(now)) return siren(before) ? null : "start";          // resumed: from the top
  if (before.starting && !now.starting) return now.yours ? "turn" : null;
  if (now.secondsLeft !== before.secondsLeft && now.secondsLeft !== null && now.secondsLeft > 0
    && now.secondsLeft <= LAST_SECONDS) return "clock";
  return null;
}

/** A bar of wood struck: the note and its overtones start at once and die away, the high ones first. */
type Struck = { hz: number; at: number; ring: number; volume: number };
/** A knock or a tick: a breath of noise around `hz`. */
type Knock = { knock: number; length: number; volume: number };
/** The recording, whole: it has its own fade. */
type Siren = { siren: true };
/** A marimba bar's overtones: times the note's pitch, share of its volume, share of its ring. */
const OVERTONES = [[1, 1, 1], [3.93, 0.22, 0.35], [9.2, 0.06, 0.15]] as const;
const SIREN_VOLUME = 0.6;

const PARTS: Record<Sound, (Struck | Knock | Siren)[]> = {
  start: [{ siren: true }],
  pick: [{ hz: 98, at: 0, ring: 0.16, volume: 0.26 }, { knock: 420, length: 0.05, volume: 0.16 }],   // a soft thud: every pick makes it
  turn: [{ hz: 392, at: 0, ring: 0.9, volume: 0.26 }, { hz: 587, at: 0.16, ring: 1.3, volume: 0.26 }],
  clock: [{ knock: 1800, length: 0.035, volume: 0.4 }],
  end: [{ siren: true }],
};

/** Nothing to full in a few milliseconds, then dying away: what makes a sound struck rather than a beep. */
function dying(context: BaseAudioContext, from: number, length: number, volume: number): GainNode {
  const gain = context.createGain();
  gain.gain.setValueAtTime(0, from);
  gain.gain.linearRampToValueAtTime(volume, from + 0.004);
  gain.gain.exponentialRampToValueAtTime(0.0005, from + length);
  gain.connect(context.destination);
  return gain;
}

/** Put a sound on `context`, from now; returns the siren if it is playing one (none without its `recording`). */
export function schedule(context: BaseAudioContext, sound: Sound, recording: AudioBuffer | null): AudioBufferSourceNode | null {
  const now = context.currentTime;
  let siren: AudioBufferSourceNode | null = null;
  for (const part of PARTS[sound]) {
    if ("siren" in part) {
      if (recording === null) continue;
      const gain = context.createGain();
      gain.gain.value = SIREN_VOLUME;
      siren = context.createBufferSource();
      siren.buffer = recording;
      siren.connect(gain).connect(context.destination);
      siren.start(now);
    } else if ("knock" in part) {
      const noise = context.createBuffer(1, Math.ceil(part.length * context.sampleRate), context.sampleRate);
      const samples = noise.getChannelData(0);
      for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
      const source = context.createBufferSource(), band = context.createBiquadFilter();
      source.buffer = noise;
      band.type = "bandpass";
      band.frequency.value = part.knock;
      source.connect(band).connect(dying(context, now, part.length, part.volume));
      source.start(now);
    } else {
      const from = now + part.at;
      for (const [times, share, ring] of OVERTONES) {
        const note = context.createOscillator();
        note.frequency.value = part.hz * times;
        note.connect(dying(context, from, part.ring * ring, part.volume * share));
        note.start(from);
        note.stop(from + part.ring * ring);
      }
    }
  }
  return siren;
}

let context: AudioContext | null = null;
let recording: AudioBuffer | null = null;
let loading: Promise<void> | null = null;
let playing: AudioBufferSourceNode | null = null;
let hushes = 0;
/** A sound held up longer than this is dropped rather than played late. */
const LATE_MS = 300;
/** The siren may wait a little longer, for its file. */
const SIREN_LATE_MS = 1000;

function audio(): AudioContext | null {
  if (typeof AudioContext === "undefined") return null;
  return (context ??= new AudioContext());
}

/** Fetch the siren. Without it the draft just starts and ends quietly. */
export function loadSiren(): Promise<void> {
  const on = audio();
  if (on === null || recording !== null) return Promise.resolve();
  return (loading ??= (async () => {
    try {
      const file = await fetch("/sounds/siren.mp3");
      if (file.ok) recording = await on.decodeAudioData(await file.arrayBuffer());
    } catch {
      // Tried again the next time it's wanted.
    } finally {
      loading = null;
    }
  })());
}

/** Browsers keep a page silent until it is clicked or typed in (Safari: until audio is started by that very event). */
export function unlock(): Promise<void> {
  const on = audio();
  if (on === null) return Promise.reject(new Error("no audio"));
  return on.state === "running" ? Promise.resolve() : on.resume();
}

export function play(sound: Sound): void {
  const asked = Date.now(), siren = sound === "start" || sound === "end", turn = hushes;
  Promise.all([unlock(), siren ? loadSiren() : null]).then(() => {
    if (Date.now() - asked > (siren ? SIREN_LATE_MS : LATE_MS) || (siren && turn !== hushes)) return;
    const started = schedule(context!, sound, recording);
    if (started === null) return;
    playing?.stop();
    playing = started;
  }).catch(() => {});                             // no audio here: the draft goes on silently
}

/** Cut the siren off, or stop one still loading: paused, skipped, the sound switched off, or the room left. */
export function hush(): void {
  hushes += 1;
  playing?.stop();
  playing = null;
}
