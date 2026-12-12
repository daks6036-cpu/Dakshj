import type { HudState } from '../game/engine';

const arrow: Record<string, string> = { UP: '⬆', DOWN: '⬇', LEFT: '⬅', RIGHT: '➡' };

/**
 * Minimal HUD — ONE top strip, ONE bottom gauge, and transient toasts.
 * Everything else (stats, guides, upgrades) lives in the pause panel behind ☰.
 */
export function Hud({ hud, onOpen }: { hud: HudState; onOpen: () => void }) {
  const hpPct = Math.max(0, (hud.hp / hud.maxHp) * 100);
  const low = hpPct < 30;
  const bossPct = hud.boss ? Math.max(0, (hud.boss.hp / hud.boss.max) * 100) : 0;
  const charge = Math.min(1, hud.gatedLevel + (hud.rookGate ? 0.22 : 0));
  const rageReady = hud.slamReady;

  return (
    <div className="pointer-events-none absolute inset-0 z-10 font-comic">
      {/* ── ONE top strip: health · wave · score ───────────────────── */}
      <div className="absolute left-1/2 top-2 flex w-[min(760px,95vw)] -translate-x-1/2 items-stretch gap-1.5">
        <div className="cbox flex min-w-0 flex-1 items-center gap-2 px-2 py-1">
          <span className={`text-xl leading-none ${low ? 'pulse' : ''}`}>{low ? '💔' : '❤️'}</span>
          <div className="relative h-6 min-w-0 flex-1 overflow-hidden rounded-md border-[3px] border-[var(--ink)] bg-white/70">
            <div
              className="h-full transition-[width] duration-150"
              style={{ width: `${hpPct}%`, background: low ? '#ff2d55' : 'linear-gradient(#7CFC8A,#22c55e)' }}
            />
            {hud.shield > 0 && (
              <div
                className="absolute inset-y-0 left-0 bg-[#4da3ff]/70"
                style={{ width: `${Math.min(100, (hud.shield / hud.maxHp) * 100)}%` }}
              />
            )}
            <span className="absolute inset-0 flex items-center justify-center text-sm leading-none text-[var(--ink)]">
              {Math.ceil(hud.hp)}
              {hud.shield > 0 ? ` +${Math.ceil(hud.shield)}🛡` : ''}
            </span>
          </div>
          <span className="shrink-0 text-lg leading-none" style={{ color: '#d6336c' }}>
            W{hud.wave}
          </span>
          <span className="shrink-0 text-xl leading-none tabular-nums">{hud.score.toLocaleString()}</span>
        </div>
        <button className="cbtn pointer-events-auto shrink-0 px-2 text-lg leading-none" onClick={onOpen} aria-label="Show all">
          ☰
        </button>
      </div>

      {/* ── boss / miniboss bar (only during a boss) ────────────────── */}
      {hud.boss && (
        <div className="absolute left-1/2 top-[52px] w-[min(560px,92vw)] -translate-x-1/2">
          <div className="cbox px-2 py-0.5" style={{ background: '#2b1b3d', color: '#fff' }}>
            <div className="flex items-center justify-between text-sm leading-tight">
              <span className="tracking-widest text-[#ffe14d]">👑 {hud.boss.name}</span>
              <span className="tabular-nums opacity-70">{Math.ceil(hud.boss.hp)}</span>
            </div>
            <div className="relative h-3 overflow-hidden rounded-full border-2 border-[var(--ink)] bg-white/20">
              <div className="h-full" style={{ width: `${bossPct}%`, background: 'linear-gradient(90deg,#ff7a7a,#e11d48)' }} />
            </div>
          </div>
        </div>
      )}

      {/* ── transient toasts: combo, event, star ────────────────────── */}
      <div className="absolute right-3 top-16 flex flex-col items-end gap-1.5">
        {hud.combo > 1 && (
          <div className="toast-in rounded-xl border-[3px] border-[var(--ink)] px-2.5 py-0.5 text-lg leading-tight" style={{ background: '#ffe14d', boxShadow: '3px 3px 0 var(--ink)', transform: 'rotate(2deg)' }}>
            🔥 {hud.combo}× <span style={{ color: '#d6336c' }}>{hud.mult.toFixed(1)}</span>
          </div>
        )}
        {hud.event && (
          <div className="toast-in rounded-xl border-[3px] border-[var(--ink)] px-2.5 py-0.5 text-right text-base leading-tight" style={{ background: '#ffd6f5', boxShadow: '3px 3px 0 var(--ink)' }}>
            <b>{hud.event.icon} {hud.event.name}</b>
            <span className="opacity-60"> {Math.ceil(hud.eventT)}s</span>
          </div>
        )}
        {hud.starT > 0 && (
          <div className="toast-in rounded-xl border-[3px] border-[var(--ink)] px-2 py-0.5 text-base" style={{ background: '#fff3a3', boxShadow: '3px 3px 0 var(--ink)' }}>
            ⭐ 2× {Math.ceil(hud.starT)}s
          </div>
        )}
        {hud.rocket > 0 && (
          <div className="toast-in rounded-xl border-[3px] border-[var(--ink)] px-2 py-0.5 text-base" style={{ background: '#ffb000', boxShadow: '3px 3px 0 var(--ink)' }}>
            🚀 {hud.rocket.toFixed(1)}s
          </div>
        )}
        {hud.freeze > 0 && (
          <div className="toast-in rounded-xl border-[3px] border-[var(--ink)] px-2 py-0.5 text-base" style={{ background: '#c9f3ff', boxShadow: '3px 3px 0 var(--ink)' }}>
            ❄️ {hud.freeze.toFixed(1)}s
          </div>
        )}
      </div>

      {/* ── bottom: the one voice bar ───────────────────────────────── */}
      <div className="absolute bottom-2 left-1/2 w-[min(620px,96vw)] -translate-x-1/2">
        {hud.hint && (
          <div className="mb-1 text-center text-base leading-tight text-white" style={{ WebkitTextStroke: '3px var(--ink)', paintOrder: 'stroke fill', textShadow: '2px 2px 0 var(--ink)' }}>
            {hud.hint}
          </div>
        )}
        <div className="cbox flex items-center gap-2 px-2 py-1.5 text-sm leading-none">
          <span className="w-7 shrink-0 text-center text-xl">{arrow[hud.heading]}</span>

          {/* ROOK gate bar: empty = you are not moving */}
          <div className="relative h-[18px] min-w-0 flex-1 overflow-hidden rounded-full border-[3px] border-[var(--ink)] bg-white/70">
            <div
              className="h-full"
              style={{
                width: `${Math.round(charge * 100)}%`,
                background: hud.rookGate ? 'linear-gradient(90deg,#22c55e,#facc15,#ff2d55)' : '#c9c2b6',
              }}
            />
            <span className="absolute inset-0 flex items-center justify-center text-xs leading-none text-[var(--ink)]">
              {hud.loudNoRook
                ? '🗣 that is not “ROOK”'
                : hud.rookGate
                  ? 'ROOK! GO!'
                  : hud.micOk && hud.speechOk
                    ? 'say “ROOK” to move'
                    : '⚠️ voice off — open ☰'}
            </span>
          </div>

          {/* rage / mega scream */}
          <div className="relative h-[18px] w-[110px] shrink-0 overflow-hidden rounded-full border-[3px] border-[var(--ink)] bg-white/70">
            <div
              className={`h-full ${rageReady ? 'pulse' : ''}`}
              style={{ width: `${hud.rage}%`, background: rageReady ? 'linear-gradient(90deg,#ff2d55,#ffe14d)' : '#fb923c' }}
            />
            <span className="absolute inset-0 flex items-center justify-center text-[11px] leading-none text-[var(--ink)]">
              {rageReady ? '📣 SCREAM!' : '😡 RAGE'}
            </span>
          </div>
        </div>
        {(!hud.micOk || !hud.speechOk) && (
          <div className="mt-1 text-center text-xs font-bold text-[#ffd6e6]">
            ⚠️ Voice is not listening — you cannot move. Open ☰ to fix it.
          </div>
        )}
        {hud.calibrating && (
          <div className="mt-1 text-center text-xs text-[#ffd6e6]">🤫 calibrating mic — stay quiet…</div>
        )}
      </div>

      {/* ── banner (only on wave starts) ────────────────────────────── */}
      {hud.banner && (
        <div key={hud.banner.id} className="banner pointer-events-none absolute left-1/2 top-[22%] w-[92vw] max-w-[760px] -translate-x-1/2 text-center">
          <div className="title-text text-5xl sm:text-7xl" style={{ WebkitTextStroke: '7px var(--ink)' }}>
            {hud.banner.text}
          </div>
          <div className="mx-auto mt-2 inline-block rounded-lg border-[3px] border-[var(--ink)] bg-white px-3 py-0.5 text-lg sm:text-xl" style={{ boxShadow: '4px 4px 0 var(--ink)' }}>
            {hud.banner.sub}
          </div>
        </div>
      )}
    </div>
  );
}
