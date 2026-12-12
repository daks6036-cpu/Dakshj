import { useState } from 'react';
import type { HudState } from '../game/engine';
import { ENEMIES, PICKUPS, UPGRADES, VARIANTS } from '../game/data';
import type { MicInput } from '../game/audio';

function Section({ title, children, open = false, badge }: { title: string; children: React.ReactNode; open?: boolean; badge?: string }) {
  const [o, setO] = useState(open);
  return (
    <div className="mb-1.5 overflow-hidden rounded-lg border-[3px] border-[var(--ink)] bg-white">
      <button
        className="flex w-full items-center justify-between gap-2 px-2.5 py-1 text-left font-comic text-lg leading-tight tracking-wide"
        style={{ background: o ? '#ffe14d' : '#fff3a3' }}
        onClick={() => setO(!o)}
      >
        <span className="truncate">
          {title} {badge && <span className="text-sm opacity-60">{badge}</span>}
        </span>
        <span className="shrink-0 text-sm">{o ? '▲' : '▼'}</span>
      </button>
      {o && <div className="px-2.5 py-1.5 text-[14px] font-bold leading-snug">{children}</div>}
    </div>
  );
}

interface Props {
  hud: HudState;
  mic: MicInput;
  muted: boolean;
  onMute: () => void;
  onClose: () => void;
  onRestart: () => void;
}

export function Panel({ hud, mic, muted, onMute, onClose, onRestart }: Props) {
  const [sens, setSens] = useState(mic.sensitivity);
  const [tab, setTab] = useState<'play' | 'voice' | 'guide'>('play');
  const owned = UPGRADES.filter((u) => hud.upgrades[u.id]);
  const mm = Math.floor(hud.stats.time / 60);
  const ss = Math.floor(hud.stats.time % 60)
    .toString()
    .padStart(2, '0');

  return (
    <div className="absolute inset-0 z-30 flex items-start justify-center bg-black/35 p-2 sm:items-center">
      <div className="drawer flex max-h-[92vh] w-[min(680px,96vw)] flex-col overflow-hidden rounded-xl border-[4px] border-[var(--ink)]" style={{ background: '#fff6d6', boxShadow: '8px 8px 0 var(--ink)' }}>
        <div className="flex items-center justify-between gap-2 border-b-[3px] border-[var(--ink)] bg-[#ffe14d] px-3 py-1.5">
          <div className="font-comic text-2xl tracking-wider">⏸ PAUSED</div>
          <button className="cbtn red text-lg" onClick={onClose}>
            ▶ RESUME
          </button>
        </div>

        {/* tabs keep it to one screen instead of 7 stacked boxes */}
        <div className="flex gap-1.5 px-2 pt-2">
          {([
            ['play', '🎮 PLAY'],
            ['voice', '🎤 VOICE'],
            ['guide', '♟ GUIDE'],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              className={`cbtn flex-1 text-base ${tab === id ? '' : 'opacity-60'}`}
              style={tab === id ? { background: '#8be9ff' } : undefined}
              onClick={() => setTab(id)}
            >
              {label}
            </button>
          ))}
        </div>

        {/* loud warning: with SPACE removed, a dead mic means you cannot move */}
        {(!hud.micOk || hud.speechState === 'unsupported' || hud.speechState === 'denied' || hud.speechState === 'network') && (
          <div className="mx-2 mt-2 rounded-lg border-[3px] border-[#d6336c] bg-[#ffe3ee] px-2 py-1.5 text-[13px] font-bold leading-snug">
            ⚠️ Voice is not working, and there is no keyboard fallback — you will not be able to move.
            {hud.speechState === 'unsupported' && ' This browser has no speech recognition; use Chrome or Edge.'}
            {hud.speechState === 'denied' && ' Allow the microphone, then reload.'}
            {hud.speechState === 'network' && ' The speech service is unreachable — check your internet.'}
          </div>
        )}

        <div className="scroll-comic min-h-0 flex-1 overflow-y-auto p-2">
          {tab === 'play' && (
            <>
              <Section title="⚡ QUICK START" open>
                <ol className="list-decimal space-y-0.5 pl-5">
                  <li>
                    <b>Yell “ROOK!”</b> — that word and only that word moves you. Stop saying it and you stop dead.
                  </li>
                  <li>
                    <b>Louder = faster.</b> Whisper barely creeps; a full scream launches you across the board.
                  </li>
                  <li>
                    <b>Aim</b> with WASD / arrows, or tap the screen edge. (Direction words like “left” also work.)
                  </li>
                  <li>
                    <b>Ram pieces</b> at speed to smash them. Too slow = bounce off and take the hit.
                  </li>
                  <li>
                    <b>Rage full?</b> Scream your loudest (or press <b>E</b>) for the MEGA SCREAM.
                  </li>
                  <li>
                    Clear a wave → ram a glowing <b>totem</b> for an upgrade. <b>P/Esc</b> opens this panel.
                  </li>
                </ol>
              </Section>
              <Section title="📊 THIS RUN" open badge={`${mm}:${ss}`}>
                <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 sm:grid-cols-4">
                  <span className="opacity-60">Wave</span>
                  <b>
                    {hud.wave} · {hud.waveName}
                  </b>
                  <span className="opacity-60">Score</span>
                  <b>
                    {hud.score.toLocaleString()} <span className="text-xs opacity-60">best {hud.best.toLocaleString()}</span>
                  </b>
                  <span className="opacity-60">Knockouts</span>
                  <b>{hud.stats.kills}</b>
                  <span className="opacity-60">Best combo</span>
                  <b>{hud.stats.bestCombo}</b>
                  <span className="opacity-60">Arena</span>
                  <b>{hud.theme}</b>
                  <span className="opacity-60">Falls</span>
                  <b>{hud.stats.falls}</b>
                </div>
                <div className="mt-1.5 font-comic text-base">YOUR POWER-UPS</div>
                {owned.length === 0 ? (
                  <div className="text-sm opacity-70">None yet — clear a wave and ram a totem!</div>
                ) : (
                  <div className="flex flex-wrap gap-1">
                    {owned.map((u) => (
                      <span key={u.id} className="rounded-lg border-2 border-[var(--ink)] px-1.5 py-0.5 text-xs" style={{ background: u.color + '55' }}>
                        {u.icon} {u.name} ×{hud.upgrades[u.id]}
                      </span>
                    ))}
                  </div>
                )}
              </Section>
              <Section title="🌋 WHAT IS CHASING YOU" badge="(7 things)">
                <div className="space-y-1">
                  <div>
                    <b>👑 BOSS every 5 waves</b> — kings & empresses with stomps, summons and cross lasers. <b>Mini-boss every 3rd wave.</b>
                  </div>
                  <div>
                    <b>☄️ Space stuff:</b> meteor showers, <b>void wells</b> that drag you in, and a floor that keeps collapsing under everyone.
                  </div>
                  <div>
                    <b>🏛 Obstacles:</b> smashable crates, bombs you can kick, boost pads and healing crystals scattered on the board.
                  </div>
                  <div>
                    <b>⚡ War events:</b> meteor showers, golden rushes, rage frenzies, slow-mo, magnet storms, earthquake and pickup rain.
                  </div>
                </div>
              </Section>
            </>
          )}

          {tab === 'voice' && (
            <>
              <Section title="🎤 VOICE & SOUND" open>
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2">
                    <span className={`inline-block h-3 w-3 shrink-0 rounded-full border-2 border-[var(--ink)] ${hud.micOk ? 'bg-green-400' : 'bg-red-500'}`} />
                    Mic: <b>{{
                      idle: 'not started',
                      requesting: 'asking permission…',
                      on: 'connected ✅',
                      denied: 'BLOCKED — allow it in the address bar',
                      missing: 'no microphone found',
                      insecure: 'needs https',
                    }[hud.micState] ?? hud.micState}</b>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className={`inline-block h-3 w-3 shrink-0 rounded-full border-2 border-[var(--ink)] ${hud.speechState === 'listening' ? 'bg-green-400' : hud.speechState === 'restarting' ? 'bg-yellow-400' : 'bg-red-500'}`} />
                    Speech: <b>{{
                      idle: 'starting…',
                      listening: 'listening ✅',
                      restarting: 'reconnecting…',
                      denied: 'blocked — reload & allow',
                      unsupported: 'UNSUPPORTED — use Chrome or Edge',
                      network: 'offline / blocked',
                      error: 'error',
                    }[hud.speechState] ?? hud.speechState}</b>
                  </div>
                  {hud.lastHeard && <div className="rounded border-2 border-dashed border-[var(--ink)] px-2 py-0.5 text-sm">I heard: “{hud.lastHeard}”</div>}
                  <div className="relative h-4 overflow-hidden rounded-full border-2 border-[var(--ink)] bg-white/70">
                    <div className="h-full" style={{ width: `${hud.level * 100}%`, background: 'linear-gradient(90deg,#22c55e,#facc15 55%,#ef4444)' }} />
                  </div>
                  <div className="text-xs opacity-70">
                    Only “ROOK” counts. The matcher accepts accent spellings the browser returns — ruk, rukh, ruck, rock, roooook — but ignores
                    everything else. That is the fix for “any shout moves me”.
                  </div>
                  <label className="block">
                    Mic sensitivity: <b>{sens.toFixed(2)}×</b>
                    <input
                      type="range"
                      min={0.5}
                      max={2.5}
                      step={0.05}
                      value={sens}
                      className="w-full"
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        setSens(v);
                        mic.sensitivity = v;
                      }}
                    />
                    <span className="text-xs opacity-70">Higher = easier to hit full speed.</span>
                  </label>
                  <div>
                    <div className="text-xs opacity-70">Recognition accent</div>
                    <div className="flex flex-wrap gap-1">
                      {['en-IN', 'en-US', 'en-GB', 'en-AU'].map((code) => (
                        <button
                          key={code}
                          className="cbtn px-1.5 py-0.5 text-xs"
                          style={mic.lang === code ? { background: '#8be9ff' } : undefined}
                          onClick={() => mic.setLang(code)}
                        >
                          {code}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button className="cbtn blue text-base" onClick={() => mic.start()}>
                      🔄 TRY AGAIN
                    </button>
                    <button className="cbtn text-base" onClick={() => mic.recalibrate()}>
                      🤫 RECALIBRATE
                    </button>
                    <button className="cbtn text-base" onClick={onMute}>
                      {muted ? '🔇 SOUND OFF' : '🔊 SOUND ON'}
                    </button>
                  </div>
                </div>
              </Section>
              <Section title="🗣 SAY IT LIKE THIS" open>
                <div className="space-y-0.5">
                  <div>✅ “ROOOOOK!” — long and loud = long fast charge</div>
                  <div>✅ “rook” (firm) — short dash burst</div>
                  <div className="opacity-60">❌ “Rooock” while whispering — you creep slowly</div>
                  <div className="opacity-60">❌ “GO!”, “ARGGH”, “YEAH!” — nothing happens (on purpose)</div>
                  <div className="opacity-60">❌ “LOOK!” / “LUKE!” — deliberately NOT accepted (they used to trigger false moves)</div>
                  <div className="pt-1 text-xs opacity-70">
                    HUD shows the transcript the browser produced. If it keeps writing something odd, use ☰ → 🎤 VOICE → TRY AGAIN.
                  </div>
                </div>
              </Section>
            </>
          )}

          {tab === 'guide' && (
            <>
              <Section title="♟ ENEMY GUIDE" open>
                <div className="space-y-1">
                  {(Object.keys(ENEMIES) as (keyof typeof ENEMIES)[]).map((k) => {
                    const e = ENEMIES[k];
                    return (
                      <div key={k} className="flex gap-2">
                        <span className="mt-1 h-3.5 w-3.5 shrink-0 rounded-full border-2 border-[var(--ink)]" style={{ background: '#' + e.color.toString(16).padStart(6, '0') }} />
                        <div>
                          <b className="font-comic text-base tracking-wide">{e.name}</b>{' '}
                          <span className="text-xs opacity-70">
                            ≥{Math.round(e.armor * 100)}% speed · {e.pts} pts
                          </span>
                          <div className="text-sm font-normal leading-snug">{e.desc}</div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </Section>
              <Section title="🧬 SPECIAL VARIANTS" badge="(5)">
                <div className="space-y-0.5">
                  {Object.values(VARIANTS).map((v) => (
                    <div key={v.name}>
                      <b>{v.name}</b> <span className="text-xs opacity-70">{v.pts} pts</span> — {v.desc}
                    </div>
                  ))}
                </div>
              </Section>
              <Section title="🎁 PICKUPS">
                <div className="space-y-0.5">
                  {Object.values(PICKUPS).map((p) => (
                    <div key={p.name}>
                      {p.icon} <b>{p.name}</b> — {p.desc}
                    </div>
                  ))}
                </div>
              </Section>
              <Section title="⚡ ALL 16 POWER-UPS">
                <div className="grid gap-x-2 gap-y-0.5 sm:grid-cols-2">
                  {UPGRADES.map((u) => (
                    <div key={u.id}>
                      {u.icon} <b>{u.name}</b> — <span className="font-normal">{u.desc}</span>
                    </div>
                  ))}
                </div>
              </Section>
            </>
          )}
        </div>

        <div className="flex gap-2 border-t-[3px] border-[var(--ink)] p-2">
          <button className="cbtn red flex-1 text-lg" onClick={onClose}>
            ▶ RESUME
          </button>
          <button className="cbtn flex-1 text-lg" onClick={onRestart}>
            ↺ RESTART
          </button>
        </div>
      </div>
    </div>
  );
}
