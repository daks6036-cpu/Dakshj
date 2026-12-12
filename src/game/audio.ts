// Microphone loudness + browser speech recognition (no API key needed) + synthesized SFX.
// STRICT ROOK GATE: you ONLY move when you say the word "ROOK" (or close variants).
// Shouting anything else = zero movement. Loudness only controls HOW FAST while ROOK is active.

type Dir = 'up' | 'down' | 'left' | 'right';

// Tightened: only true ROOK sounds. Removed look/luke/roof/route/rick which caused false moves.
const ROOK_RE = /\b(rooks?|rooke|rouk|rukh|ruk|rock|rocks|brook|brooks)\b/g;

export class MicInput {
  ctx: AudioContext | null = null;
  analyser: AnalyserNode | null = null;
  stream: MediaStream | null = null;
  buf: Float32Array<ArrayBuffer> = new Float32Array(1024);
  ok = false;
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
  private calibSamples: number[] = [];
  private rec: any = null;
  private seen = new Map<number, number>();
  private pendingRooks = 0;
  private pendingDirs: Dir[] = [];
  private errors = 0;
  lastHeard = '';

  async start(): Promise<boolean> {
    const AC: typeof AudioContext = (window as any).AudioContext || (window as any).webkitAudioContext;
    this.ctx = this.ctx || new AC();
    if (this.ctx.state === 'suspended') await this.ctx.resume().catch(() => {});
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      });
      const src = this.ctx.createMediaStreamSource(this.stream);
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 1024;
      this.analyser.smoothingTimeConstant = 0;
      src.connect(this.analyser);
      this.ok = true;
      this.calibrating = 1.3;
      this.calibSamples = [];
    } catch {
      this.ok = false;
    }
    this.startSpeech();
    return this.ok;
  }

  private startSpeech() {
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) {
      this.speechOk = false;
      return;
    }
    this.speechOk = true;
    this.speechActive = true;
    const boot = () => {
      if (!this.speechActive) return;
      try {
        const r = new SR();
        r.continuous = true;
        r.interimResults = true;
        r.lang = 'en-US';
        r.maxAlternatives = 3;
        this.seen.clear();
        r.onresult = (e: any) => {
          for (let i = e.resultIndex; i < e.results.length; i++) {
            const res = e.results[i];
            let best = 0;
            let text = '';
            let bestConf = 0;
            for (let a = 0; a < res.length; a++) {
              const t = String(res[a].transcript || '').toLowerCase();
              const c = (t.match(ROOK_RE) || []).length;
              const conf = typeof res[a].confidence === 'number' ? res[a].confidence : 0.5;
              // Prefer higher rook-count, tie-break by confidence
              if (c > best || (c === best && conf > bestConf)) {
                best = c;
                text = t;
                bestConf = conf;
              }
            }
            // Only count if we actually matched ROOK — ignore all other shouts
            this.lastHeard = text.trim().slice(-40);
            const prev = this.seen.get(i) || 0;
            if (best > prev) {
              // Require reasonable confidence OR final result to avoid "look" false positives
              if (bestConf >= 0.25 || res.isFinal) {
                this.pendingRooks += best - prev;
                this.seen.set(i, best);
              }
            }
            if (/\b(left)\b/.test(text)) this.pendingDirs.push('left');
            if (/\b(right)\b/.test(text)) this.pendingDirs.push('right');
            if (/\b(up|forward|north)\b/.test(text)) this.pendingDirs.push('up');
            if (/\b(down|back|south)\b/.test(text)) this.pendingDirs.push('down');
            this.errors = 0;
          }
        };
        r.onerror = (ev: any) => {
          const code = ev?.error;
          if (code === 'not-allowed' || code === 'service-not-allowed' || code === 'language-not-supported') {
            this.speechActive = false;
            this.speechOk = false;
          } else if (code === 'network') {
            this.errors += 3;
          } else {
            this.errors++;
          }
        };
        r.onend = () => {
          if (!this.speechActive) return;
          if (this.errors > 8) {
            this.speechOk = false;
            this.speechActive = false;
            return;
          }
          setTimeout(boot, 250);
        };
        r.start();
        this.rec = r;
      } catch {
        setTimeout(boot, 800);
      }
    };
    boot();
  }

  /** Called every frame. */
  update(dt: number) {
    // decay rook gate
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

    // STRICT GATE: gatedLevel is 0 unless ROOK word is active
    if (this.rookActive) {
      this.gatedLevel = this.level;
      this.loudNoRook = false;
    } else {
      this.gatedLevel = 0;
      // shouting loud but no ROOK word = show feedback
      this.loudNoRook = this.level > 0.35;
    }
  }

  recalibrate() {
    this.calibrating = 1.2;
    this.calibSamples = [];
  }

  consumeRooks() {
    const n = this.pendingRooks;
    this.pendingRooks = 0;
    if (n > 0) {
      // Refresh gate: ROOK word keeps you moving for 1.2s
      this.rookActive = true;
      this.rookHold = 1.2;
      this.lastRookAt = performance.now();
    }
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

  attach(ctx: AudioContext) {
    if (this.ctx === ctx) return;
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(ctx.destination);
    const len = ctx.sampleRate;
    this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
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
