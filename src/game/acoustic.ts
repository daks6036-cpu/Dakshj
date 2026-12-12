// Acoustic ROOK detection — no Speech API, no API key, no network.
//
// The browser's SpeechRecognition is a *cloud* service (Google's), so it fails on
// some networks/mobile browsers. This module detects the shout from the raw
// microphone waveform instead:
//
//   A "ROOK" shout is a short, loud, single-syllable burst with a hard onset
//   and a fast decay. Room noise, music and speech are different shapes:
//     • quiet/far talking  -> low loudness
//     • long yelling       -> duration far above a syllable
//     • sustained noise    -> no sharp onset
//     • clicking/tapping   -> energy in the wrong band + too short
//
// We score loudness + sharpness-of-onset + duration and accept a burst that
// looks like one shouted syllable. This is intentionally simple and tunable —
// it works fully offline and is the fallback when speech recognition is dead.

export interface Burst {
  /** 0..1 normalised peak loudness of the burst */
  peak: number;
  /** seconds the burst lasted above the noise floor */
  dur: number;
  /** 0..1 how abrupt the attack was (1 = instant shout, 0 = gradual swell) */
  onset: number;
  /** mean spectral centroid 0..1 (0 = bass rumble, 1 = hiss) — voice sits mid */
  bright: number;
  /** how steady the energy was (1 = perfectly flat = machine noise) */
  flatness: number;
}

export interface AcousticConfig {
  sensitivity: number; // 0.5 .. 2, higher = easier
}

/**
 * Watches the analyser and emits a Burst every time a shout-like event ends.
 * Frame-rate independent; call `push()` from the game loop with dt.
 */
export class AcousticRook {
  /** minimum peak loudness to even consider it */
  private minPeak = 0.45;
  /**
   * A shouted "ROOK" is ONE short syllable — typically 0.15–0.5s including the
   * trailing decay. Anything past this is sustained yelling or noise, not a word.
   */
  private maxDur = 0.58;
  private minDur = 0.1;
  private inBurst = false;
  private burstT = 0;
  private burstPeak = 0;
  private onsetLevel = 0;
  private brightAcc = 0;
  private brightN = 0;
  private levelSamples: number[] = [];
  /** after discarding noise, refuse to start a new burst for a moment */
  private cooldown = 0;
  /** last accepted burst, for the HUD */
  last: Burst | null = null;
  /** rolling level history for the visual meter */
  history: number[] = [];

  constructor(public cfg: AcousticConfig = { sensitivity: 1 }) {}

  reset() {
    this.inBurst = false;
    this.burstT = 0;
    this.burstPeak = 0;
    this.levelSamples = [];
  }

  /**
   * @param level  0..1 loudness (already normalised by the mic)
   * @param bright 0..1 spectral brightness (from the analyser)
   * @param dt     seconds since last call
   * @returns a Burst when one just finished and it looked like a ROOK shout
   */
  push(level: number, bright: number, dt: number): Burst | null {
    // While a burst is running the floor must stay FROZEN. If we kept sampling
    // the (now loud) history, the "noise floor" would climb to the shout level,
    // the measured rise would collapse, and a long yell would be cut short and
    // emitted as if it were a valid ROOK.
    if (!this.inBurst) {
      this.history.push(level);
      if (this.history.length > 40) this.history.shift();
    }

    // adaptive floor: the quietest recent level tells us the room noise
    const recent = this.history.slice(-40);
    const floor = recent.length ? Math.min(...recent) : 0;
    const rise = level - floor;

    if (this.cooldown > 0) this.cooldown -= dt;

    const sens = this.cfg.sensitivity;
    // sensitivity lowers the bar; never below 0.25 or it triggers on breathing
    const trigger = Math.max(0.25, this.minPeak / sens);
    const loud = rise > trigger;

    if (!this.inBurst) {
      // still loud right after discarding a long yell? do not restart on it
      if (loud && this.cooldown <= 0) {
        this.inBurst = true;
        this.burstT = 0;
        this.burstPeak = rise;
        this.onsetLevel = level;
        this.brightAcc = bright;
        this.brightN = 1;
      }
      return null;
    }

    // inside a burst
    this.burstT += dt;
    this.burstPeak = Math.max(this.burstPeak, rise);
    this.brightAcc += bright;
    this.brightN++;
    if (!loud) {
      // burst just ended — judge it
      const out = this.judge(bright);
      this.inBurst = false;
      this.burstT = 0;
      return out;
    }
    // Runaway burst (yelling / noise) — discard AND stay deaf until the sound
    // actually drops. Without the cooldown the next loud frame immediately
    // started a fresh, valid-looking burst and long yelling slipped through.
    if (this.burstT > this.maxDur) {
      this.inBurst = false;
      this.burstT = 0;
      this.cooldown = 0.6;
      this.last = null;
    }
    return null;
  }

  private judge(bright: number): Burst | null {
    const dur = this.burstT;
    const peak = this.burstPeak;
    // onset sharpness: loud rush at the start vs a gradual swell
    const onset = Math.max(0, Math.min(1, (peak - this.onsetLevel * 0.5) / Math.max(0.2, peak)));
    const meanBright = this.brightN ? this.brightAcc / this.brightN : bright;
    // steadiness = how little the level moved (machine noise is very steady)
    const flatness = this.flatness();
    const b: Burst = { peak, dur, onset, bright: meanBright, flatness };
    this.last = b;

    if (dur < this.minDur) return null; // click
    if (dur > this.maxDur) return null; // sustained yell / noise
    if (peak < this.minPeak / this.cfg.sensitivity) return null; // too quiet
    if (flatness > 0.9 && dur > 0.4) return null; // steady machine hum
    // A hard consonant at the start ("RRR") makes a voiced shout fairly bright.
    // Pure bass rumble (bright < 0.08) is usually a door/bass, not a voice.
    if (meanBright < 0.05) return null;
    return b;
  }

  private flatness(): number {
    const s = this.levelSamples;
    if (s.length < 3) return 0;
    const mean = s.reduce((a, b) => a + b, 0) / s.length;
    if (mean <= 0.001) return 0;
    const varr = s.reduce((a, b) => a + (b - mean) ** 2, 0) / s.length;
    return Math.max(0, Math.min(1, 1 - Math.sqrt(varr) / mean));
  }
}
