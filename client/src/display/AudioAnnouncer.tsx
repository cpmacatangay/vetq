import { useCallback, useEffect, useRef, useState } from 'react';
import type { CalledTicket } from './types.ts';

export interface AudioAnnouncerProps {
  called: CalledTicket[];
  announcementsEnabled: boolean;
}

function detectSpeech(): boolean {
  if (typeof window === 'undefined') return false;
  if (typeof speechSynthesis === 'undefined' || typeof SpeechSynthesisUtterance === 'undefined') {
    return false;
  }
  try {
    const voices = typeof speechSynthesis.getVoices === 'function' ? speechSynthesis.getVoices() : [];
    return Array.isArray(voices) && voices.length > 0;
  } catch {
    return false;
  }
}

function useSpeechAvailable(): boolean {
  const [available, setAvailable] = useState<boolean>(() => detectSpeech());
  useEffect(() => {
    const synth = typeof speechSynthesis === 'undefined' ? undefined : speechSynthesis;
    if (!synth || typeof synth.addEventListener !== 'function') return;
    const update = () => setAvailable(detectSpeech());
    synth.addEventListener('voiceschanged', update);
    update();
    return () => synth.removeEventListener('voiceschanged', update);
  }, []);
  return available;
}

function speakTicket(ticket: CalledTicket): void {
  if (!detectSpeech()) return;
  if (typeof speechSynthesis === 'undefined' || typeof SpeechSynthesisUtterance === 'undefined') {
    return;
  }
  try {
    const utterance = new SpeechSynthesisUtterance(`Ticket ${ticket.number}, ${ticket.roomName}`);
    utterance.lang = 'en-US';
    speechSynthesis.speak(utterance);
  } catch {
    // speech synthesis failed; chime already attempted
  }
}

function playChime(ctx: AudioContext | null): void {
  if (!ctx || ctx.state !== 'running') return;
  try {
    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();
    oscillator.type = 'sine';
    oscillator.frequency.value = 880;
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.2, ctx.currentTime + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.35);
    oscillator.connect(gain);
    gain.connect(ctx.destination);
    oscillator.start();
    oscillator.stop(ctx.currentTime + 0.4);
  } catch {
    // audio output unavailable; the visual board still updates
  }
}

export function AudioAnnouncer({ called, announcementsEnabled }: AudioAnnouncerProps) {
  const speechAvailable = useSpeechAvailable();
  const audioCtxRef = useRef<AudioContext | null>(null);
  const sourceRef = useRef<AudioBufferSourceNode | null>(null);
  const seenRef = useRef<Map<string, string> | null>(null);
  const pendingRef = useRef<CalledTicket | null>(null);
  const unlockedRef = useRef(false);

  const stopAudio = useCallback(() => {
    if (sourceRef.current) {
      try {
        sourceRef.current.stop();
      } catch {
        // already stopped
      }
      sourceRef.current = null;
    }
  }, []);

  useEffect(() => () => stopAudio(), [stopAudio]);

  const playAnnouncement = useCallback(
    async (ticket: CalledTicket) => {
      const ctx = audioCtxRef.current;
      if (ctx && ctx.state === 'running') {
        try {
          const res = await fetch(
            `/api/public/announcements/${encodeURIComponent(ticket.number)}`,
            { credentials: 'same-origin' },
          );
          if (res.ok) {
            const data = await res.arrayBuffer();
            const buffer = await ctx.decodeAudioData(data);
            stopAudio();
            const source = ctx.createBufferSource();
            source.buffer = buffer;
            source.connect(ctx.destination);
            source.addEventListener(
              'ended',
              () => {
                if (sourceRef.current === source) sourceRef.current = null;
              },
              { once: true },
            );
            sourceRef.current = source;
            source.start();
            return;
          }
        } catch {
          // fall through to browser speech
        }
      }
      speakTicket(ticket);
    },
    [stopAudio],
  );

  const playTicket = useCallback(
    (ticket: CalledTicket, ctx: AudioContext | null) => {
      pendingRef.current = null;
      unlockedRef.current = true;
      playChime(ctx);
      void playAnnouncement(ticket);
    },
    [playAnnouncement],
  );

  const announce = useCallback(
    (ticket: CalledTicket) => {
      let ctx: AudioContext | null = null;
      if (typeof AudioContext !== 'undefined') {
        try {
          audioCtxRef.current ??= new AudioContext();
          ctx = audioCtxRef.current;
        } catch {
          ctx = null;
        }
      }
      if (!ctx || ctx.state === 'running') {
        playTicket(ticket, ctx);
        return;
      }
      pendingRef.current = ticket;
      if (ctx.state !== 'suspended') return;
      void ctx
        .resume()
        .then(() => {
          if (pendingRef.current === ticket) playTicket(ticket, ctx);
        })
        .catch(() => undefined);
    },
    [playTicket],
  );

  const unlockAudio = useCallback(() => {
    if (unlockedRef.current && audioCtxRef.current?.state === 'running' && !pendingRef.current) {
      return;
    }
    unlockedRef.current = true;
    try {
      if (typeof AudioContext !== 'undefined') {
        audioCtxRef.current ??= new AudioContext();
        const ctx = audioCtxRef.current;
        const replayPending = () => {
          if (pendingRef.current) playTicket(pendingRef.current, ctx);
        };
        if (ctx.state === 'suspended') {
          void ctx
            .resume()
            .then(replayPending)
            .catch(() => undefined);
        } else {
          replayPending();
        }
      } else if (pendingRef.current) {
        playTicket(pendingRef.current, null);
      }
      if (typeof SpeechSynthesisUtterance !== 'undefined' && typeof speechSynthesis !== 'undefined') {
        const prime = new SpeechSynthesisUtterance('');
        prime.volume = 0;
        speechSynthesis.speak(prime);
      }
    } catch {
      // audio context unavailable; speech may still work
    }
  }, [playTicket]);

  useEffect(() => {
    // Autoplay works immediately when Chromium runs with
    // --autoplay-policy=no-user-gesture-required; otherwise the first gesture unlocks it.
    const onGesture = () => unlockAudio();
    const events = ['pointerdown', 'mousedown', 'touchstart', 'keydown', 'click'] as const;
    for (const name of events) window.addEventListener(name, onGesture, { passive: true });
    return () => {
      for (const name of events) window.removeEventListener(name, onGesture);
    };
  }, [unlockAudio]);

  useEffect(() => {
    if (seenRef.current === null) {
      // First board snapshot: remember existing calls without replaying them.
      seenRef.current = new Map(called.map((ticket) => [ticket.number, ticket.calledAt]));
      return;
    }
    const seen = seenRef.current;
    const fresh: CalledTicket[] = [];
    for (const ticket of called) {
      if (seen.get(ticket.number) !== ticket.calledAt) fresh.push(ticket);
      seen.set(ticket.number, ticket.calledAt);
    }
    if (fresh.length === 0) return;
    if (!announcementsEnabled) return;
    const ordered = [...fresh].sort(
      (a, b) => a.calledAt.localeCompare(b.calledAt) || a.number.localeCompare(b.number),
    );
    for (const ticket of ordered) announce(ticket);
  }, [called, announcementsEnabled, announce]);

  const badge = !announcementsEnabled
    ? 'Audio muted'
    : !speechAvailable
      ? 'Audio unavailable'
      : null;

  return (
    <div className="display-audio">
      {badge && (
        <span role="status" className="display-audio-badge">
          {badge}
        </span>
      )}
    </div>
  );
}
