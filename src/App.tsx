import { useCallback, useEffect, useRef, useState } from 'react';
import { Game, type HudState } from './game/engine';
import { MicInput, Sfx } from './game/audio';
import { Hud } from './components/Hud';
import { Panel } from './components/Panel';
import { Permissions } from './components/Permissions';

export default function App() {
  const hostRef = useRef<HTMLDivElement>(null);
  const gameRef = useRef<Game | null>(null);
  const mic = useRef(new MicInput()).current;
  const sfx = useRef(new Sfx()).current;
  const micStarted = useRef(false);
  const [hud, setHud] = useState<HudState | null>(null);
  const [panel, setPanel] = useState(false);
  const [starting, setStarting] = useState(false);
  const [muted, setMuted] = useState(false);
  const [perms, setPerms] = useState(false);
  const statusRef = useRef('menu');
  // Menu is not driven by HUD frames, so poll lightly while it is visible to keep
  // the voice/audio indicator honest.
  const [, menuTick] = useState(0);

  useEffect(() => {
    if (!hostRef.current) return;
    const g = new Game({
      container: hostRef.current,
      mic,
      sfx,
      onHud: (h) => {
        statusRef.current = h.status;
        setHud(h);
      },
    });
    gameRef.current = g;
    (window as any).__game = g;
    return () => {
      g.dispose();
      gameRef.current = null;
    };
  }, [mic, sfx]);

  const togglePanel = useCallback((v?: boolean) => {
    setPanel((cur) => {
      const next = v ?? !cur;
      if (statusRef.current === 'menu' && next) return false;
      gameRef.current?.setPaused(next);
      return next;
    });
  }, []);

  const status = hud?.status ?? 'menu';

  // Returning visitors already granted the mic in a previous session. Browsers
  // remember that, so start listening immediately instead of making them press
  // play and approve a sheet that will never appear again.
  useEffect(() => {
    let alive = true;
    (async () => {
      if (micStarted.current) return;
      const state = await mic.permissionState();
      if (!alive || micStarted.current) return;
      if (state === 'granted') {
        micStarted.current = true;
        void mic.start();
      }
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (status !== 'menu') return;
    const id = setInterval(() => menuTick((n) => n + 1), 400);
    return () => clearInterval(id);
  }, [status]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key.toLowerCase() === 'p') {
        e.preventDefault();
        togglePanel();
      }
    };
    const onVis = () => {
      if (document.hidden && statusRef.current === 'playing') togglePanel(true);
    };
    window.addEventListener('keydown', onKey);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [togglePanel]);

  // Pressing play raises the permission notification FIRST. It asks for voice
  // and audio separately and only unlocks the game once both are really on.
  // Runs DIRECTLY inside the play button's click handler. Mobile browsers only
  // show the native permission sheet when getUserMedia is called synchronously
  // from a real tap — deferring it into an effect silently denies on mobile.
  const begin = () => {
    setStarting(true);
    void sfx.enable(mic.ctx); // audio unlock, same gesture
    if (!micStarted.current) {
      micStarted.current = true;
      void mic.start(); // triggers the browser's "Allow microphone?" sheet
    }
    setPerms(true);
    setStarting(false);
  };

  const startRun = () => {
    setPerms(false);
    setPanel(false);
    gameRef.current?.setPaused(false);
    gameRef.current?.start();
  };

  const restart = () => {
    setPanel(false);
    gameRef.current?.setPaused(false);
    gameRef.current?.start();
  };

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#14101c]">
      <div ref={hostRef} className="absolute inset-0" />
      <div className="vignette" />
      <div className="halftone" />

      {status === 'playing' && hud && <Hud hud={hud} onOpen={() => togglePanel(true)} />}

      {perms && (
        <Permissions
          mic={mic}
          muted={muted}
          onMute={() => {
            sfx.setMuted(!muted);
            setMuted(!muted);
          }}
          onEnableAudio={async () => sfx.enable(mic.ctx)}
          onReady={startRun}
          onDismiss={() => setPerms(false)}
        />
      )}

      {status === 'menu' && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-between p-4 font-comic">
          {/* always-visible permission state, so nothing is a surprise on press */}
          <button
            className="cbtn pointer-events-auto absolute right-3 top-3 flex items-center gap-2 px-2 py-1 text-xs"
            onClick={() => setPerms(true)}
            title="Voice & audio settings"
          >
            <span className={`inline-block h-2.5 w-2.5 rounded-full border-2 border-[var(--ink)] ${mic.ok && mic.speechOk ? 'bg-green-400' : 'bg-red-500'}`} />
            🎤 {mic.ok && mic.speechOk ? 'VOICE ON' : 'VOICE OFF'}
            <span className={`inline-block h-2.5 w-2.5 rounded-full border-2 border-[var(--ink)] ${hud?.audioOn ? 'bg-green-400' : 'bg-red-500'}`} />
            🔊 {hud?.audioOn ? 'ON' : 'OFF'}
          </button>
          <div className="mt-2 text-center sm:mt-6">
            <div className="title-text text-[22vw] sm:text-[9rem]">THE ROOK</div>
            <div className="mt-3 inline-block -rotate-1 rounded-xl border-[3px] border-[var(--ink)] bg-white px-4 py-1 text-xl sm:text-3xl" style={{ boxShadow: '5px 5px 0 var(--ink)' }}>
              SCREAM to charge! SMASH the chess army!
            </div>
          </div>
          <div className="shake-in mb-2 w-full max-w-[640px] text-center">
            <div className="cbox mb-2 grid grid-cols-3 gap-2 px-3 py-1.5 text-base sm:text-lg">
              <div>
                🎤
                <br />
                SAY “ROOK!”
                <br />
                <span className="font-sans text-xs font-bold opacity-70">only that word moves you</span>
              </div>
              <div>
                🧭
                <br />
                AIM: WASD / TAP
                <br />
                <span className="font-sans text-xs font-bold opacity-70">louder = faster</span>
              </div>
              <div>
                📣
                <br />
                MEGA SCREAM
                <br />
                <span className="font-sans text-xs font-bold opacity-70">fill RAGE, then roar</span>
              </div>
            </div>
            <div className="mb-2 flex flex-wrap justify-center gap-1 font-sans text-[11px] font-bold sm:text-xs">
              {['👑 BOSS every 5 waves', '💀 MINI-BOSS every 3', '🗺 40×40 arena', '☄️ meteor showers', '🌪 void wells', '🎁 7 pickups', '⚡ 16 power-ups', '🧬 5 elite variants'].map((t) => (
                <span key={t} className="rounded-full border-2 border-[var(--ink)] bg-white/90 px-2 py-0.5">
                  {t}
                </span>
              ))}
            </div>
            <button className="cbtn red pulse px-8 py-2 text-3xl sm:text-4xl" disabled={starting} onClick={begin}>
              {starting ? 'CHECKING MIC…' : '🎤 START SCREAMING!'}
            </button>
            <div className="mt-2 font-sans text-xs font-bold text-white/80" style={{ textShadow: '1px 1px 0 #000' }}>
              Microphone required — voice is the only control. Works in your browser, no API key. Best in Chrome / Edge.
            </div>
          </div>
        </div>
      )}

      {status === 'over' && hud && (
        <div className="absolute inset-0 z-20 flex items-center justify-center p-4 font-comic">
          <div className="shake-in cbox w-full max-w-[460px] bg-[#fff6d6] p-5 text-center">
            <div className="title-text text-6xl sm:text-7xl" style={{ WebkitTextStroke: '5px var(--ink)', textShadow: '5px 5px 0 var(--ink)' }}>
              CHECKMATE!
            </div>
            <div className="mt-3 text-4xl">{hud.score.toLocaleString()}</div>
            <div className="text-lg opacity-70">BEST {hud.best.toLocaleString()}</div>
            <div className="mt-2 grid grid-cols-2 gap-1 text-lg">
              <span>Wave reached</span>
              <b>{hud.wave}</b>
              <span>Knockouts</span>
              <b>{hud.stats.kills}</b>
              <span>Best combo</span>
              <b>{hud.stats.bestCombo}</b>
            </div>
            <button className="cbtn red mt-4 px-8 py-1 text-3xl" onClick={restart}>
              ↺ AGAIN!
            </button>
          </div>
        </div>
      )}

      {panel && hud && status === 'playing' && (
        <Panel
          hud={hud}
          mic={mic}
          muted={muted}
          onMute={() => {
            sfx.setMuted(!muted);
            setMuted(!muted);
          }}
          onClose={() => togglePanel(false)}
          onRestart={restart}
        />
      )}
    </div>
  );
}
