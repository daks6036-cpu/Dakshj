import { useEffect, useRef, useState } from 'react';
import type { MicInput } from '../game/audio';

interface Props {
  mic: MicInput;
  /** Called once BOTH voice and audio are confirmed on. */
  onReady: () => void;
  /** Attach/resume the audio context. Returns true when audio is running. */
  onEnableAudio: () => Promise<boolean>;
  muted: boolean;
  onMute: () => void;
  /** Close without playing (back to the menu). */
  onDismiss: () => void;
}

/**
 * PERMISSION GATE — appears the moment you press any play button.
 *
 * Two independent switches, because they fail independently:
 *   • Voice  = microphone stream + browser speech recognition (the only control)
 *   • Audio  = the AudioContext (all game SFX / feedback)
 *
 * The play button stays locked until both are actually ON, so a denied
 * permission can never look like a broken or frozen game again.
 */
export function Permissions({ mic, onReady, onEnableAudio, muted, onMute, onDismiss }: Props) {
  const [, tick] = useState(0);
  const [audioOn, setAudioOn] = useState(false);
  const [busy, setBusy] = useState<'voice' | 'audio' | null>(null);
  const [flash, setFlash] = useState(false);
  const lastAt = useRef(0);
  const autoRan = useRef(false);

  // light poll so the live status text stays accurate
  useEffect(() => {
    const id = setInterval(() => tick((n) => n + 1), 120);
    return () => clearInterval(id);
  }, []);

  // flash the gate when a ROOK is heard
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

  // AudioContext can only start inside a user gesture, so resume on first tap
  // anywhere in this dialog as well as on the explicit button.
  const enableAudio = async (): Promise<boolean> => {
    setBusy('audio');
    const ok = await onEnableAudio();
    setAudioOn(ok);
    setBusy(null);
    return ok;
  };

  const enableVoice = async () => {
    setBusy('voice');
    await mic.start();
    setBusy(null);
  };

  // The parent already fired mic.start() + audio unlock inside the tap.
  // Do NOT call them again here — a second call reset the state and made the
  // permission buttons flash on and off. This effect only mirrors real status.
  useEffect(() => {
    if (autoRan.current) return;
    autoRan.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const micBlocked = mic.micState === 'denied' || mic.micState === 'missing' || mic.micState === 'insecure';
  const insecure = mic.micState === 'insecure';
  const speechDead = mic.speechState === 'unsupported' || mic.speechState === 'denied' || mic.speechState === 'network';
  // Word recognition gone? Then the offline waveform detector drives the game.
  // Voice is still usable as long as the microphone stream is open.
  const usingAcoustic = mic.ok && (speechDead || mic.speechState === 'idle') && mic.acousticOnly;
  const voiceOn = mic.ok && (!speechDead || usingAcoustic) && (mic.speechState !== 'idle' || usingAcoustic);
  const voiceOff = !voiceOn;
  const canPlay = voiceOn && audioOn;

  const voiceDot = voiceOn ? 'bg-green-400' : voiceOff && (micBlocked || (speechDead && !usingAcoustic)) ? 'bg-red-500' : 'bg-yellow-400';

  return (
    <div className="absolute inset-0 z-50 flex items-center justify-center bg-[#14101c]/95 p-3 font-comic">
      <div className="w-[min(520px,96vw)] rounded-xl border-[4px] border-[var(--ink)] p-4" style={{ background: '#fff6d6', boxShadow: '8px 8px 0 var(--ink)' }}>
        {/* notification header */}
        <div className="flex items-start gap-2">
          <div className="text-3xl">🔔</div>
          <div className="flex-1">
            <div className="text-2xl leading-tight tracking-wider">TURN ON VOICE &amp; AUDIO</div>
            <div className="text-xs font-sans font-bold opacity-60">
              THE ROOK needs your microphone to hear “ROOK” and sound output for feedback.
            </div>
          </div>
          <button className="cbtn px-1.5 py-0 text-base leading-none" onClick={onDismiss} aria-label="Not now">
            ✕
          </button>
        </div>

        {/* ---- VOICE row ---- */}
        <div className="mt-3 rounded-lg border-[3px] border-[var(--ink)] bg-white p-2">
          <div className="flex items-center gap-2">
            <span className={`inline-block h-3.5 w-3.5 shrink-0 rounded-full border-2 border-[var(--ink)] ${voiceDot}`} />
            <div className="flex-1 text-lg leading-tight">🎤 Voice control</div>
            {voiceOn ? (
              <span className="rounded-md border-2 border-[var(--ink)] bg-green-300 px-2 py-0.5 text-sm">ON</span>
            ) : (
              <button className="cbtn blue px-2 py-0.5 text-sm" disabled={busy === 'voice'} onClick={enableVoice}>
                {busy === 'voice' ? 'ASKING…' : mic.micState === 'denied' ? 'ALLOW IT' : 'TURN ON'}
              </button>
            )}
          </div>

          <div className="mt-1 text-[13px] font-sans font-bold leading-snug opacity-80">
            {mic.micState === 'denied' && (
              <>
                The mic is <b>blocked</b>. Click the 🎤/<b>lock icon</b> in the address bar → allow microphone → then press{' '}
                <b>ALLOW IT</b>.
              </>
            )}
            {mic.micState === 'missing' && <>No microphone was found. Plug one in, then press TURN ON.</>}
            {mic.micState === 'requesting' && <>Waiting for the browser permission bubble — press <b>Allow</b>.</>}
            {mic.speechState === 'unsupported' && (
              <>
                This browser has <b>no speech recognition</b>, so voice cannot work. Open the game in <b>Chrome</b> or{' '}
                <b>Edge</b>.
              </>
            )}
            {mic.speechState === 'denied' && <>Speech recognition was blocked — reload the page and allow the microphone.</>}
            {mic.speechState === 'network' && <>The speech service is unreachable. Check your internet connection.</>}
            {mic.micState === 'insecure' && (
              <>
                This page is not on a secure connection, so the browser <b>hides the microphone</b>. Open the game over{' '}
                <b>https://</b> (or on localhost) — that is the only way mobile will ask for permission.
              </>
            )}
            {mic.micState === 'idle' && mic.speechState !== 'unsupported' && (
              <>Press <b>TURN ON</b> and allow the microphone when your browser asks.</>
            )}
            {voiceOn && usingAcoustic && (
              <>
                Word recognition is unavailable here, so the game is using <b>offline shout detection</b> — it listens to the{' '}
                <b>shape of your shout</b> (loud, short, sharp) instead. No internet or key needed. Shout a crisp “ROOK!”.
              </>
            )}
            {voiceOn && !usingAcoustic && <>Listening as <b>{mic.lang}</b>. Say “ROOK!” to drive.</>}
          </div>

          {/* live proof that the mic is really hearing you */}
          {mic.ok && !mic.calibrating && (
            <div className="mt-1.5">
              <div className="relative h-6 overflow-hidden rounded-full border-[3px] border-[var(--ink)] bg-white/70">
                <div
                  className="h-full"
                  style={{
                    width: `${Math.round(mic.level * 100)}%`,
                    background: mic.rookActive ? 'linear-gradient(90deg,#22c55e,#facc15,#ff2d55)' : '#c9c2b6',
                  }}
                />
                <span className="absolute inset-0 flex items-center justify-center text-[11px] font-bold text-[var(--ink)]">
                  {flash ? '✅ ROOK DETECTED!' : mic.rookActive ? 'GATE OPEN — GO!' : 'say “ROOK” to test'}
                </span>
              </div>
              <div className="mt-0.5 flex items-center justify-between text-[10px] font-sans font-bold opacity-60">
                <span>
                  {usingAcoustic ? '🎚 OFFLINE SHOUT DETECTOR' : '🗣 WORD RECOGNITION'}
                  {mic.detectMethod === 'acoustic' && ' · last: acoustic'}
                  {mic.detectMethod === 'speech' && ' · last: word'}
                </span>
                <span>peak {Math.round((mic.acoustic?.last?.peak ?? 0) * 100)}%</span>
              </div>
              {mic.lastHeard && <div className="mt-0.5 truncate text-[11px] font-sans font-bold opacity-50">heard: “{mic.lastHeard}”</div>}
            </div>
          )}

          {/* If the browser never showed its sheet, give one obvious tap target.
              getUserMedia must fire from THIS click, not from an effect. */}
          {!mic.ok && !micBlocked && mic.micState !== 'insecure' && (
            <button
              className="cbtn mt-1.5 w-full text-lg"
              style={{ background: '#ffd23f' }}
              disabled={busy === 'voice'}
              onClick={enableVoice}
            >
              👆 TAP TO ALLOW MICROPHONE
            </button>
          )}

          {mic.ok && !voiceOn && !speechDead && (
            <div className="mt-1 flex items-center gap-1.5">
              {['en-IN', 'en-US', 'en-GB'].map((code) => (
                <button
                  key={code}
                  className="cbtn px-1.5 py-0.5 text-[11px]"
                  style={mic.lang === code ? { background: '#8be9ff' } : undefined}
                  onClick={() => mic.setLang(code)}
                >
                  {code}
                </button>
              ))}
              <span className="text-[10px] font-sans font-bold opacity-50">accent — try 🇮🇳 if ROOK is never heard</span>
            </div>
          )}
        </div>

        {/* ---- AUDIO row ---- */}
        <div className="mt-2 rounded-lg border-[3px] border-[var(--ink)] bg-white p-2">
          <div className="flex items-center gap-2">
            <span className={`inline-block h-3.5 w-3.5 shrink-0 rounded-full border-2 border-[var(--ink)] ${audioOn ? 'bg-green-400' : 'bg-red-500'}`} />
            <div className="flex-1 text-lg leading-tight">🔊 Audio &amp; sound</div>
            {audioOn ? (
              <div className="flex items-center gap-1">
                <span className="rounded-md border-2 border-[var(--ink)] bg-green-300 px-2 py-0.5 text-sm">ON</span>
                <button className="cbtn px-1.5 py-0.5 text-[11px]" onClick={onMute}>
                  {muted ? '🔇' : '🔊'}
                </button>
              </div>
            ) : (
              <button className="cbtn blue px-2 py-0.5 text-sm" disabled={busy === 'audio'} onClick={() => void enableAudio()}>
                {busy === 'audio' ? 'STARTING…' : 'TURN ON'}
              </button>
            )}
          </div>
          <div className="mt-1 text-[13px] font-sans font-bold leading-snug opacity-80">
            {audioOn
              ? 'Sound effects and music cues are running. Use the speaker button to mute.'
              : 'Your browser suspended audio. Press TURN ON to start it.'}
          </div>
        </div>

        {/* ---- ACTION ---- */}
        <button
          className="cbtn red mt-3 w-full text-2xl"
          disabled={!canPlay}
          onClick={() => {
            if (canPlay) onReady();
          }}
        >
          {canPlay ? '✅ LET’S GO!' : voiceOff && !audioOn ? 'TURN ON BOTH TO PLAY' : voiceOff ? 'VOICE IS STILL OFF' : 'AUDIO IS STILL OFF'}
        </button>
        {!canPlay && (
          <div className="mt-1 text-center text-[11px] font-sans font-bold opacity-60">
            {insecure
              ? 'Microphone is blocked on non-https pages. Open the game over https:// to allow it.'
              : micBlocked
                ? 'Allow the microphone to play — voice is the only control.'
                : 'Both switches must be ON. Voice is the only way to move.'}
          </div>
        )}
      </div>
    </div>
  );
}
