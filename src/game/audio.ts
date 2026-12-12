// Microphone loudness + browser speech recognition (no API key needed) + synthesized SFX.
// STRICT ROOK GATE: you ONLY move when you say the word "ROOK" (or a close phonetic match).
// Shouting anything else = zero movement. Loudness only controls HOW FAST while ROOK is active.

import { AcousticRook, type Burst } from './acoustic';

type Dir = 'up' | 'down' | 'left' | 'right';

/**
 * Phonetic matcher for "ROOK".
 *
 * Speech APIs rarely transcribe a shouted "ROOK" as the word "rook" — accents
 * (especially Indian English) give ruk, rukh, ruck, rock, ruook. We normalise
 * hard so all of them land on the same key, while still rejecting the words
 * that used to cause false moves: look, luke, roof, route, rick, broke.
 */
const ROOK_BLOCK = new Set([
  'look', 'luke', 'roof', 'route', 'rick', 'broke', 'broken', 'book', 'took', 'krook', 'brok', 'grok',
  'ok', 'okay', 'row', 'rack', 'reck', 'wreck', 'rim', 'run', 'ruin', 'rocky', 'rookie', 'cookie', 'croak', 'creak', 'crock',
]);

/** Lowercase, strip punctuation, drop a plural s, collapse repeated letters. */
function canon(raw: string): string {
  let w = raw.toLowerCase().replace(/[^a-z]/g, '');
  if (!w) return '';
  if (w.length > 4 && w.endsWith('s')) w = w.slice(0, -1);
  return w.replace(/(.)\1+/g, '$1');
}

/** Fold spelling variants that all sound like "rook": rock/ruck/ruk/rukh -> rOk. */
function fold(w: string): string {
  return w.replace(/ck/g, 'k').replace(/q/g, 'k').replace(/[ou]+/g, 'O').replace(/h+$/, '');
}

export function isRookToken(raw: string): boolean {
  const orig = raw.toLowerCase().replace(/[^a-z]/g, '');
  if (!orig) return false;
  // Specific shouted-ROOK shapes, checked before the block list:
  if (/^o{3,}k$/.test(orig)) return true; // "ROOOOK" transcribed without the R
  if (/^[bcg]ro{1,}k$/.test(orig)) return true; // brook / crook / grook
  const w = canon(raw);
  if (!w || ROOK_BLOCK.has(w)) return false;
  const f = fold(w);
  return f === 'rOk' || f === 'rOke';
}

/** How many times "ROOK" appears in a transcript. */
export function countRooks(text: string): number {
  let n = 0;
  for (const tok of text.toLowerCase().split(/[^a-z]+/)) {
    if (tok && isRookToken(tok)) n++;
  }
  return n;
}

export type MicState = 'idle' | 'requesting' | 'on' | 'denied' | 'missing' | 'insecure';
export type SpeechState = 'idle' | 'listening' | 'restarting' | 'denied' | 'unsupported' | 'network' | 'error';

export class MicInput {
  ctx: AudioContext | null = null;
  analyser: AnalyserNode | null = null;
  stream: MediaStream | null = null;
  buf: Float32Array<ArrayBuffer> = new Float32Array(1024);
  freqBuf = new Uint8Array(512);
  ok = false;
  micState: MicState = 'idle';
  speechState: SpeechState = 'idle';
  /** Mirrors speechState === 'listening' for the HUD. */
  speechOk = false;
  speechActive = false;
  sensitivity = 1; // 0.5 .. 2
  level = 0; // raw loudness 0..1 (NOT gated)
  gatedLevel = 0; // loudness ONLY while ROOK word is active — this is what moves you
  rawDb = -100;
  ambientDb = -60;
  calibrating = 0;
  rookActive = false; // true while "ROOK" was heard in last 1.2s
  rookHold = 0; // seconds remaining of rook gate
  loudNoRook = false; // shouting loud but NOT saying ROOK (for HUD feedback)
  lastRookAt = 0;
  /** Offline shout detection — works with no Speech API and no network. */
  acoustic = new AcousticRook();
  /** How the last ROOK was detected ('speech' | 'acoustic'), for the HUD. */
  detectMethod = '';
  lastBurst: Burst | null = null;
  /** True when we have no word recognition and must rely on the waveform. */
  acousticOnly = false;
  lastHeard = ''; // last transcript the recogniser produced
  // Recognition language. Defaults to the browser locale (en-IN on Indian
  // devices) because en-US mishears Indian English badly.
  lang = '';
  lastRookWord = ''; // the exact word we accepted as ROOK
  heardLog: string[] = []; // recent transcripts, for the mic-check panel
  private calibSamples: number[] = [];
  private rec: any = null;
  private SpeechCtor: any = null;
  private recRunning = false;
  private restartQueued = false;
  private backoff = 0.4;
  private seen = new Map<number, number>();
  private pendingRooks = 0;
  private pendingDirs: Dir[] = [];
  private errors = 0;

  private starting: Promise<boolean> | null = null;

  /**
   * Idempotent: calling this twice in quick succession (a tap handler and the
   * dialog both ask) joins the SAME request instead of resetting state — that
   * double-call is what made the permission UI flicker on and off.
   */
  start(): Promise<boolean> {
    if (this.starting) return this.starting;
    this.starting = this.doStart().finally(() => {
      this.starting = null;
    });
    return this.starting;
  }

  private async doStart(): Promise<boolean> {
    this.micState = 'requesting';
    // retry path: release the previous stream so we do not leak tracks
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
      this.analyser = null;
    }
    const w = window as any;
    const AC: typeof AudioContext = w.AudioContext || w.webkitAudioContext;

    // getUserMedia ONLY exists in a secure context (https or localhost). On a
    // plain-http mobile URL it is missing entirely, which is NOT "no microphone".
    if (!w.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      this.micState = 'insecure';
      this.startSpeech();
      return false;
    }

    try {
      if (!AC) throw new Error('no AudioContext');
      this.ctx = this.ctx || new AC();
      if (this.ctx.state === 'suspended') await this.ctx.resume().catch(() => {});
      // IMPORTANT (mobile): call getUserMedia exactly ONCE and only inside the
      // user's tap. A retry after a rejected constraint set is treated as a
      // second, ungated request and mobile browsers silently deny it — which is
      // why the native permission sheet never appeared.
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const src = this.ctx.createMediaStreamSource(this.stream);
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 1024;
      this.analyser.smoothingTimeConstant = 0;
      src.connect(this.analyser);
      this.ok = true;
      this.micState = 'on';
      this.calibrating = 1.3;
      this.calibSamples = [];
    } catch (e: any) {
      this.ok = false;
      const name = String(e?.name || '');
      const msg = String(e?.message || '').toLowerCase();
      if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError') {
        this.micState = 'denied';
      } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError' || name === 'OverconstrainedError') {
        this.micState = 'missing';
      } else if (msg.includes('secure') || msg.includes('permission') || !w.isSecureContext) {
        this.micState = 'insecure';
      } else {
        this.micState = 'missing';
      }
    }
    // only boot speech once; a second recogniser would double-count ROOKs
    if (!this.speechActive) this.startSpeech();
    else if (this.speechState === 'denied' && this.ok) {
      // permission was granted since the last attempt — try listening again
      this.speechActive = true;
      this.spawnRec();
    }
    return this.ok;
  }

  /**
   * Check whether permission was already granted in a previous visit. Chrome
   * remembers it, so we can skip the browser sheet entirely and start quietly.
   * Returns 'granted' | 'denied' | 'prompt' | 'unknown'.
   */
  async permissionState(): Promise<'granted' | 'denied' | 'prompt' | 'unknown'> {
    try {
      const perms = (navigator as any).permissions;
      if (!perms?.query) return 'unknown';
      const st = await perms.query({ name: 'microphone' as PermissionName });
      return (st.state as 'granted' | 'denied' | 'prompt') ?? 'unknown';
    } catch {
      return 'unknown';
    }
  }

  // ------------------------------------------------------------- speech engine
  private startSpeech() {
    const w = window as any;
    const SR = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SR) {
      this.speechState = 'unsupported';
      this.speechOk = false;
      this.syncAcousticFallback(); // shout-shape detection takes over
      return;
    }
    this.SpeechCtor = SR;
    if (!this.lang) {
      const nav = navigator as any;
      const loc = String(nav.language || nav.languages?.[0] || 'en-US');
      // keep a region if given, otherwise default to US English
      this.lang = /^en/i.test(loc) ? loc : 'en-US';
    }
    this.speechActive = true;
    this.speechState = 'idle';
    this.spawnRec();
  }

  /** (Re)create the recogniser. Chrome kills sessions after silence — restart. */
  private spawnRec() {
    if (!this.speechActive || this.SpeechCtor === null) return;
    if (this.recRunning) return;
    let r: any;
    try {
      r = new this.SpeechCtor();
    } catch {
      this.scheduleRestart(1);
      return;
    }
    r.continuous = true;
    r.interimResults = true;
    r.lang = this.lang || 'en-US';
    r.maxAlternatives = 5;
    // Result indices restart with every new session, so reset the counter.
    this.seen.clear();

    r.onstart = () => {
      this.recRunning = true;
      this.speechState = 'listening';
      this.speechOk = true;
      this.errors = 0;
      this.backoff = 0.4;
      this.syncAcousticFallback();
    };

    r.onresult = (e: any) => {
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i];
        let best = '';
        let found = 0;
        let rookWord = '';
        // Look at EVERY alternative, not just the first — the first is often
        // "ruck" while a later one is "rook".
        for (let a = 0; a < res.length; a++) {
          const t = String(res[a].transcript || '').toLowerCase().trim();
          if (!t) continue;
          if (!best) best = t;
          const n = countRooks(t);
          if (n > 0) {
            found = Math.max(found, n);
            rookWord = t;
            best = t;
          }
        }
        if (best) {
          this.lastHeard = best.slice(-48);
          // keep a short transcript log for the mic-check panel
          if (res.isFinal || found > 0) {
            if (this.heardLog[this.heardLog.length - 1] !== this.lastHeard) {
              this.heardLog.push(this.lastHeard);
              if (this.heardLog.length > 6) this.heardLog.shift();
            }
          }
        }
        if (found <= 0) continue;
        const prev = this.seen.get(i) ?? 0;
        if (found > prev) {
          // Accept immediately: confidence scores from the Speech API are
          // unreliable for shouted single words, and a missed ROOK is far more
          // frustrating than an extra dash.
          this.pendingRooks += found - prev;
          this.seen.set(i, found);
          this.lastRookWord = rookWord;
          this.detectMethod = 'speech';
          this.armGate();
        }
      }
    };

    r.onerror = (ev: any) => {
      const code = String(ev?.error || '');
      // "no-speech" / "aborted" are normal between shouts — never fatal
      if (code === 'no-speech' || code === 'aborted') return;
      if (code === 'not-allowed' || code === 'service-not-allowed') {
        this.speechActive = false;
        this.speechOk = false;
        this.speechState = 'denied';
        this.syncAcousticFallback();
        return;
      }
      if (code === 'network') {
        this.speechOk = false;
        this.speechState = 'network';
      } else {
        this.speechState = 'error';
      }
      this.syncAcousticFallback();
      this.errors++;
    };

    r.onend = () => {
      this.recRunning = false;
      if (!this.speechActive) return;
      // Chrome ends the session after ~60s of quiet. Come straight back.
      this.speechState = 'restarting';
      this.speechOk = false;
      this.scheduleRestart();
    };

    try {
      r.start();
      this.rec = r;
    } catch {
      // start() throws if already running — back off and retry
      this.recRunning = false;
      this.scheduleRestart(0.8);
    }
  }

  /** Called whenever speech availability changes. */
  private syncAcousticFallback() {
    this.acousticOnly = !this.speechActive || this.speechState === 'unsupported' || this.speechState === 'denied' || this.speechState === 'network' || this.speechState === 'error';
  }

  private scheduleRestart(sec?: number) {
    if (!this.speechActive || this.restartQueued) return;
    this.restartQueued = true;
    const delay = (sec ?? this.backoff) * 1000;
    // exponential-ish backoff capped, so a broken network does not spin the CPU
    this.backoff = Math.min(4, this.backoff * 1.5);
    setTimeout(() => {
      this.restartQueued = false;
      if (this.speechActive) this.spawnRec();
    }, delay);
  }

  /** Open the movement gate for 1.2s. */
  private armGate() {
    this.rookActive = true;
    this.rookHold = 1.2;
    this.lastRookAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this.speechOk = this.speechState === 'listening';
  }

  /** Called every frame. */
  update(dt: number) {
    if (this.rookHold > 0) {
      this.rookHold -= dt;
      if (this.rookHold <= 0) {
        this.rookHold = 0;
        this.rookActive = false;
      }
    }
    if (!this.analyser) {
      this.level *= Math.exp(-8 * dt);
      this.gatedLevel = 0;
      this.loudNoRook = false;
      return;
    }
    this.analyser.getFloatTimeDomainData(this.buf);
    let s = 0;
    for (let i = 0; i < this.buf.length; i++) s += this.buf[i] * this.buf[i];
    const rms = Math.sqrt(s / this.buf.length);
    const db = 20 * Math.log10(rms + 1e-6);
    this.rawDb = db;
    if (this.calibrating > 0) {
      this.calibrating -= dt;
      this.calibSamples.push(db);
      if (this.calibrating <= 0) {
        const sorted = [...this.calibSamples].sort((a, b) => a - b);
        this.ambientDb = sorted[Math.floor(sorted.length * 0.8)] ?? -60;
      }
      this.level = 0;
      this.gatedLevel = 0;
      return;
    }
    const gate = Math.max(this.ambientDb + 10, -52);
    const top = -17 - (this.sensitivity - 1) * 14;
    const raw = Math.max(0, Math.min(1, (db - gate) / Math.max(8, top - gate)));
    // fast attack, slower release
    const k = raw > this.level ? 1 - Math.exp(-28 * dt) : 1 - Math.exp(-5 * dt);
    this.level += (raw - this.level) * k;

    // ---- offline acoustic detection (no Speech API, no network, no key) ----
    this.acoustic.cfg.sensitivity = this.sensitivity;
    const burst = this.acoustic.push(this.level, this.brightness(), dt);
    if (burst) {
      this.lastBurst = burst;
      // Only use the acoustic path when word recognition cannot work, so saying
      // "look" or "book" never fires when speech recognition IS available.
      if (this.acousticOnly && this.ok) {
        this.acceptRook('acoustic');
      }
    }

    // STRICT GATE: gatedLevel is 0 unless ROOK is active
    if (this.rookActive) {
      this.gatedLevel = this.level;
      this.loudNoRook = false;
    } else {
      this.gatedLevel = 0;
      this.loudNoRook = this.level > 0.35;
    }
  }

  /** 0..1 spectral brightness — separates voiced shouts from bass rumble/hiss. */
  private brightness(): number {
    const a = this.analyser;
    if (!a) return 0.3;
    a.getByteFrequencyData(this.freqBuf);
    const n = Math.min(this.freqBuf.length, 128);
    let sum = 0;
    let mag = 0;
    for (let i = 0; i < n; i++) {
      sum += i * this.freqBuf[i];
      mag += this.freqBuf[i];
    }
    if (mag < 1) return 0;
    // centroid in bin units, roughly 0..64 -> normalise
    return Math.min(1, sum / mag / 64);
  }

  /** Single place that opens the gate, whichever method detected ROOK. */
  acceptRook(method: 'speech' | 'acoustic') {
    this.detectMethod = method;
    this.pendingRooks += 1;
    this.armGate();
  }

  recalibrate() {
    this.calibrating = 1.2;
    this.calibSamples = [];
  }

  /** Switch recognition language and restart the recogniser immediately. */
  setLang(lang: string) {
    if (lang === this.lang) return;
    this.lang = lang;
    try {
      this.rec?.abort?.();
    } catch {
      /* ignore */
    }
    this.recRunning = false;
    this.speechState = 'restarting';
    this.spawnRec();
  }

  consumeRooks() {
    const n = this.pendingRooks;
    this.pendingRooks = 0;
    if (n > 0) this.armGate();
    return n;
  }

  consumeDirs(): Dir[] {
    const d = this.pendingDirs;
    this.pendingDirs = [];
    return d;
  }

  stop() {
    this.speechActive = false;
    try {
      this.rec?.abort?.();
    } catch {
      /* ignore */
    }
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.analyser = null;
    this.ok = false;
    this.micState = 'idle';
    this.rookActive = false;
    this.rookHold = 0;
    this.gatedLevel = 0;
  }
}

// ------------------------------------------------------------------ SFX
export class Sfx {
  ctx: AudioContext | null = null;
  master: GainNode | null = null;
  muted = false;
  private noiseBuf: AudioBuffer | null = null;
  /** True when the context exists and is actually running (not suspended). */
  get running() {
    return !!this.ctx && this.ctx.state === 'running' && !!this.master;
  }

  attach(ctx: AudioContext) {
    if (this.ctx === ctx) {
      // same context — make sure it is actually running
      if (ctx.state === 'suspended') void ctx.resume().catch(() => {});
      return;
    }
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.5;
    this.master.connect(ctx.destination);
    const len = ctx.sampleRate;
    this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  }

  /**
   * Start audio WITHOUT depending on the microphone.
   * Called directly from a click handler so the browser unlocks audio playback.
   */
  async enable(sharedCtx?: AudioContext | null): Promise<boolean> {
    const w = window as any;
    const AC: typeof AudioContext | undefined = w.AudioContext || w.webkitAudioContext;
    // Prefer the microphone's context when we have one: one context for the whole
    // game means one unlock, one mixer, and audio works even if the mic is denied.
    const use = sharedCtx || this.ctx || (AC ? new AC() : null);
    if (!use) return false;
    try {
      if (use.state === 'suspended') await use.resume().catch(() => {});
      // attach() creates the master gain; it must run BEFORE this.ctx is set to
      // `use`, otherwise it early-returns and we end up with no mixer at all.
      if (!this.master) this.attach(use);
      else this.ctx = use;
      if (use.state !== 'running') await use.resume().catch(() => {});
      return this.running;
    } catch {
      return false;
    }
  }

  setMuted(m: boolean) {
    this.muted = m;
    if (this.master) this.master.gain.value = m ? 0 : 0.5;
  }

  private tone(type: OscillatorType, f0: number, f1: number, dur: number, vol: number, delay = 0) {
    const c = this.ctx;
    if (!c || !this.master || this.muted) return;
    const t = c.currentTime + delay;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  private noise(dur: number, vol: number, freq: number, q = 1, type: BiquadFilterType = 'lowpass', delay = 0) {
    const c = this.ctx;
    if (!c || !this.master || !this.noiseBuf || this.muted) return;
    const t = c.currentTime + delay;
    const s = c.createBufferSource();
    s.buffer = this.noiseBuf;
    const f = c.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f).connect(g).connect(this.master);
    s.start(t);
    s.stop(t + dur + 0.02);
  }

  bonk(size = 1) {
    this.tone('square', 260 / size, 60, 0.16, 0.22);
    this.noise(0.12, 0.3, 1800, 1, 'bandpass');
  }
  smash() {
    this.tone('sawtooth', 180, 40, 0.3, 0.25);
    this.noise(0.35, 0.45, 900, 0.8);
  }
  boom() {
    this.tone('sine', 120, 28, 0.9, 0.7);
    this.noise(0.9, 0.6, 500, 0.7);
  }
  hurt() {
    this.tone('sawtooth', 220, 70, 0.28, 0.3);
    this.noise(0.2, 0.3, 700);
  }
  pickup() {
    this.tone('triangle', 520, 520, 0.08, 0.25);
    this.tone('triangle', 780, 780, 0.12, 0.25, 0.07);
    this.tone('triangle', 1040, 1040, 0.18, 0.25, 0.14);
  }
  warn() {
    this.tone('square', 440, 440, 0.07, 0.08);
  }
  beam() {
    this.tone('sawtooth', 900, 120, 0.35, 0.18);
    this.noise(0.3, 0.2, 3000, 1, 'highpass');
  }
  land() {
    this.tone('sine', 90, 35, 0.25, 0.4);
    this.noise(0.2, 0.25, 400);
  }
  whoosh() {
    this.noise(0.25, 0.14, 1400, 2, 'bandpass');
  }
  fanfare() {
    [392, 523, 659, 784].forEach((f, i) => this.tone('square', f, f, 0.18, 0.14, i * 0.09));
  }
  lose() {
    [392, 330, 262, 196].forEach((f, i) => this.tone('sawtooth', f, f * 0.95, 0.3, 0.2, i * 0.18));
  }
  combo(n: number) {
    const f = 500 + Math.min(10, n) * 60;
    this.tone('square', f, f * 1.5, 0.1, 0.12);
  }
  gate() {
    this.tone('square', 180, 180, 0.06, 0.06);
  }
  meteor() {
    this.tone('sine', 300, 60, 0.5, 0.3);
    this.noise(0.5, 0.3, 600, 0.8);
  }
}
