import { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '../api.ts';
import { BrandMark } from '../shared/BrandMark.tsx';
import { useLiveRevision } from '../shared/useLiveRevision.ts';
import { useOrientation } from '../shared/useOrientation.ts';
import { AudioAnnouncer } from './AudioAnnouncer.tsx';
import { NextUp } from './NextUp.tsx';
import { NowServing } from './NowServing.tsx';
import type { PublicBoard } from './types.ts';
import './display.css';

export function DisplayApp() {
  const orientation = useOrientation();
  const [board, setBoard] = useState<PublicBoard | null>(null);
  const [error, setError] = useState(false);

  const load = useCallback(async () => {
    try {
      setBoard(await apiFetch<PublicBoard>('/api/public/board'));
      setError(false);
    } catch {
      setError(true);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const live = useLiveRevision(() => {
    void load();
  });

  if (!board) {
    return (
      <main className="screen display-screen" data-orientation={orientation}>
        <p>{error ? 'Display cannot connect to the server.' : 'Loading…'}</p>
      </main>
    );
  }

  return (
    <main className="screen display-screen" data-orientation={orientation}>
      {!live.connected && (
        <p role="status" className="display-reconnect">
          Reconnecting…
        </p>
      )}
      <header className="display-header">
        <div className="brand-lockup">
          <BrandMark />
          <span>VetQ</span>
        </div>
        <h1>Now serving</h1>
      </header>
      <div className="display-grid">
        <section aria-label="Now serving" className="display-section display-section--called">
          <NowServing called={board.called} />
        </section>
        <section aria-label="Next up" className="display-section">
          <h2>Next up</h2>
          <NextUp next={board.next} />
        </section>
      </div>
      <AudioAnnouncer
        called={board.called}
        announcementsEnabled={board.announcementsEnabled}
      />
    </main>
  );
}
