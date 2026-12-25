// Short sounds (synthesised, no file) and vibrations for the moments a player
// may be looking elsewhere: an opponent found, my turn, a question to answer.

export type AlertKind = "match" | "turn" | "question";

const MUTE_KEY = "anime_who_mute_sounds";

// Notes in Hz, one after the other; vibration pattern in ms.
const ALERTS: Record<AlertKind, { notes: number[]; vibration: number[] }> = {
  match: { notes: [523, 659, 784], vibration: [120, 60, 120] },
  turn: { notes: [587, 880], vibration: [80] },
  question: { notes: [880, 659, 880], vibration: [80, 50, 80] },
};
const NOTE_SECONDS = 0.12;
const VOLUME = 0.12;

export function readAlertsMuted(): boolean {
  try {
    return localStorage.getItem(MUTE_KEY) === "1";
  } catch {
    return false;
  }
}

export function saveAlertsMuted(muted: boolean): void {
  try {
    localStorage.setItem(MUTE_KEY, muted ? "1" : "0");
  } catch {
    // Storage blocked: the choice lasts until the page is closed.
  }
}

let audio: AudioContext | null = null;

// Browsers only allow sound after the player has touched the page: get the
// audio ready on the first tap or key press. Returns the cleanup.
export function prepareSoundOnFirstGesture(): () => void {
  const prepare = () => {
    try {
      audio ??= new AudioContext();
      if (audio.state !== "running") void audio.resume().catch(() => {});
    } catch {
      // No Web Audio here: the game is just silent.
    }
  };
  window.addEventListener("pointerdown", prepare);
  window.addEventListener("keydown", prepare);
  return () => {
    window.removeEventListener("pointerdown", prepare);
    window.removeEventListener("keydown", prepare);
  };
}

export function playAlert(kind: AlertKind): void {
  const { notes, vibration } = ALERTS[kind];
  if (navigator.userActivation?.hasBeenActive !== false) navigator.vibrate?.(vibration);
  if (!audio || audio.state !== "running") return;
  const start = audio.currentTime + 0.02;
  notes.forEach((frequency, i) => {
    const at = start + i * NOTE_SECONDS;
    const oscillator = audio!.createOscillator();
    const gain = audio!.createGain();
    oscillator.type = "triangle";
    oscillator.frequency.value = frequency;
    // A quick fade in and out: a note cut short would click.
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(VOLUME, at + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + NOTE_SECONDS * 1.6);
    oscillator.connect(gain).connect(audio!.destination);
    oscillator.start(at);
    oscillator.stop(at + NOTE_SECONDS * 1.7);
  });
}

export interface AlertMoment {
  phase: string;
  myTurn: boolean;
  pendingQuestion: string | null;
}

// Which alert, if any, going from one moment of the game to the next deserves.
export function alertFor(before: AlertMoment, after: AlertMoment): AlertKind | null {
  if (after.phase === "selection" && before.phase !== "selection") return "match";
  if (after.phase !== "playing") return null;
  if (after.pendingQuestion && !before.pendingQuestion) return "question";
  // Answering a question gives me the turn: I'm already looking at the screen.
  if (after.myTurn && !before.myTurn && !before.pendingQuestion) return "turn";
  return null;
}
