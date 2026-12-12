import { useEffect, useRef, useState } from 'react';
import type { MicInput } from '../game/audio';

/**
 * MIC CHECK — the whole point of this screen is to make voice failure visible
 * instead of silent. You can see:
 *   • whether the mic stream opened
 *   • whether speech recognition is actually listening (and restarting)
 *   • live loudness
 *   • the exact transcript the browser produced
 *   • a big ROOK DETECTED flash when the gate fires
 */
export function MicCheck({ mic, onDone }: { mic: MicInput; onDone: () => void }) {
  const [, tick] = useState(0);
  const [flash, setFlash] = useState(false);
  const lastAt = useRef(0);

  useEffect(() => {
    const id = setInterval(() => tick((n) => n + 1), 100);
    return () => clearInterval(id);
  }, []);

  // flash whenever the gate arms
  useEffect(() => {
    const id = setInterval(() => {
      if (mic.lastRookAt !== lastAt.current) {
        lastAt.current = mic.lastRookAt;
        setFlash(true);
        setTimeout(() => setFlash(false), 400);
      }
    }, 60);
    return () => clearInterval(id);
  }, [mic]);

  const micTxt: Record<string, string> = {
    idle: 'not started',
    requesting: 'asking for permission…',
    on: 'microphone connected ✅',
    denied: 'BLOCKED — allow the mic in the address bar',
    missing: 'no microphone found',
    insecure: 'needs https',
  };
  const spTxt: Record<string, string> = {
    idle: 'starting…',
    listening: 'listening for “ROOK” ✅',
    restarting: 'reconnecting…',
    denied: 'blocked by the browser',
    unsupported: 'this browser has no speech recognition',
    network: 'speech service unreachable — check internet',
    error: 'speech error',
  };

  const pct = Math.round(mic.level * 100);
  const gateOpen = mic.rookActive;
  const speechDead = mic.speechState === 'unsupported' || mic.speechState === 'denied' || mic.speechState === 'network';

  return (
    <div className="absolute inset-0 z-40 flex items-center justify-center bg-[#14101c]/92 p-3 font-comic">
      <div className="w-[min(560px,96vw)] rounded-xl border-[4px] border-[var(--ink)] p-4" style={{ background: '#fff6d6', boxShadow: '8px 8px 0 var(--ink)' }}>
        <div className="flex items-baseline justify-between">
          <div className="text-3xl tracking-wider">🎤 MIC CHECK</div>
          <div className="text-sm font-sans font-bold opacity-60">say ROOK</div>
        </div>

        <div className="mt-3 space-y-1.5 text-[15px] font-bold">
          <div className="flex items-center gap-2">
            <span className={`inline-block h-3.5 w-3.5 rounded-full border-2 border-[var(--ink)] ${mic.ok ? 'bg-green-400' : 'bg-red-500'}`} />
            {micTxt[mic.micState] ?? mic.micState}
          </div>
          <div className="flex items-center gap-2">
            <span
              className={`inline-block h-3.5 w-3.5 rounded-full border-2 border-[var(--ink)] ${
                mic.speechState === 'listening' ? 'bg-green-400' : mic.speechState === 'restarting' ? 'bg-yellow-400' : 'bg-red-500'
              }`}
            />
            Speech: {spTxt[mic.speechState] ?? mic.speechState}
          </div>
          {mic.calibrating > 0 && <div className="text-sm text-[#d6336c]">🤫 stay quiet for a moment while the room is measured…</div>}
        </div>

        {/* loudness */}
        <div className="mt-3">
          <div className="mb-0.5 flex justify-between text-xs font-sans font-bold opacity-60">
            <span>LOUDNESS</span>
            <span>{pct}%</span>
          </div>
          <div className="relative h-6 overflow-hidden rounded-full border-[3px] border-[var(--ink)] bg-white/70">
            <div
              className="h-full"
              style={{
                width: `${pct}%`,
                background: gateOpen ? 'linear-gradient(90deg,#22c55e,#facc15,#ff2d55)' : '#c9c2b6',
              }}
            />
            {mic.loudNoRook && (
              <span className="absolute inset-0 flex items-center justify-center text-xs text-[var(--ink)]">loud, but no “ROOK” heard</span>
            )}
          </div>
        </div>

        {/* what the browser heard */}
        <div className="mt-3 rounded-lg border-[3px] border-dashed border-[var(--ink)] bg-white/70 px-2 py-1.5">
          <div className="text-xs font-sans font-bold opacity-60">THE BROWSER HEARD</div>
          {mic.heardLog.length === 0 ? (
            <div className="text-sm italic opacity-50">nothing yet — say “ROOK” loudly</div>
          ) : (
            <div className="space-y-0.5">
              {mic.heardLog.slice(-3).map((h, i) => (
                <div key={i} className="text-sm">
                  “{h}”
                </div>
              ))}
            </div>
          )}
        </div>

        {/* gate flash */}
        <div
          className="mt-2 rounded-lg border-[3px] border-[var(--ink)] py-1 text-center text-xl tracking-wider transition-colors"
          style={{ background: flash ? '#7CFC8A' : gateOpen ? '#c9f3b8' : '#e8e2d4', color: 'var(--ink)' }}
        >
          {flash ? '✅ ROOK DETECTED!' : gateOpen ? 'GATE OPEN — GO!' : 'waiting for “ROOK”…'}
        </div>

        {speechDead && (
          <div className="mt-2 rounded-lg border-[3px] border-[#d6336c] bg-[#ffe3ee] px-2 py-1.5 text-[13px] font-bold leading-snug">
            {mic.speechState === 'unsupported' && (
              <>
                This browser has no built-in speech recognition. <b>Use Chrome or Edge</b> — voice is the only way to move.
              </>
            )}
            {mic.speechState === 'denied' && <>The browser blocked speech recognition. Reload and allow the microphone.</>}
            {mic.speechState === 'network' && <>The speech service could not be reached. Check your internet connection.</>}
          </div>
        )}

        {/* dialect: en-US mishears Indian English, en-IN fixes it */}
        <div className="mt-2">
          <div className="mb-0.5 text-xs font-sans font-bold opacity-60">ACCENT / LANGUAGE FOR RECOGNITION</div>
          <div className="flex flex-wrap gap-1">
            {[
              ['en-IN', '🇮🇳 English (India)'],
              ['en-US', '🇺🇸 English (US)'],
              ['en-GB', '🇬🇧 English (UK)'],
              ['en-AU', '🇦🇺 English (AU)'],
            ].map(([code, label]) => (
              <button
                key={code}
                className="cbtn px-2 py-0.5 text-sm"
                style={mic.lang === code ? { background: '#8be9ff' } : undefined}
                onClick={() => mic.setLang(code)}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="mt-0.5 text-[11px] font-sans font-bold opacity-50">
            Currently listening as <b>{mic.lang || 'auto'}</b>. If “ROOK” is never detected, try another accent.
          </div>
        </div>

        <div className="mt-2 flex gap-2">
          <button className="cbtn blue flex-1 text-lg" onClick={() => mic.start()}>
            🔄 TRY AGAIN
          </button>
          <button className="cbtn flex-1 text-lg" onClick={() => mic.recalibrate()}>
            🤫 RECALIBRATE
          </button>
        </div>
        <button className="cbtn red mt-2 w-full text-2xl" disabled={!mic.ok || speechDead} onClick={onDone}>
          {gateOpen ? '✅ VOICE WORKS — LET’S GO!' : 'START PLAYING →'}
        </button>
        {(!mic.ok || speechDead) && (
          <div className="mt-1 text-center text-xs font-bold opacity-60">
            The button unlocks once the mic and speech recognition are both green.
          </div>
        )}
      </div>
    </div>
  );
}
