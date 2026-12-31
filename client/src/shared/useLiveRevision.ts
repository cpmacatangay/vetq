import { useEffect, useRef, useState } from 'react';

export interface LiveRevisionState {
  connected: boolean;
  revision: number | null;
}

const DEBOUNCE_MS = 100;

export function useLiveRevision(onRevision: (revision: number) => void): LiveRevisionState {
  // Without EventSource (jsdom, old browsers) treat the UI as connected so controls stay usable.
  const [connected, setConnected] = useState(typeof EventSource === 'undefined');
  const [revision, setRevision] = useState<number | null>(null);
  const onRevisionRef = useRef(onRevision);

  useEffect(() => {
    onRevisionRef.current = onRevision;
  }, [onRevision]);

  useEffect(() => {
    if (typeof EventSource === 'undefined') return;
    let source: EventSource | null = null;
    let lastRevision = -1;
    let awaitingSync = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let pending = -1;

    const schedule = (rev: number) => {
      pending = Math.max(pending, rev);
      if (timer) return;
      timer = setTimeout(() => {
        timer = null;
        const toApply = pending;
        pending = -1;
        lastRevision = Math.max(lastRevision, toApply);
        setRevision(toApply);
        onRevisionRef.current(toApply);
      }, DEBOUNCE_MS);
    };

    const parseRevision = (event: Event): number | null => {
      try {
        const data = JSON.parse((event as MessageEvent).data as string) as { revision?: unknown };
        return typeof data.revision === 'number' ? data.revision : null;
      } catch {
        return null;
      }
    };

    const handleOpen = () => {
      setConnected(true);
      awaitingSync = true;
    };
    const handleError = () => {
      setConnected(false);
    };
    const handleRevision = (event: Event) => {
      const rev = parseRevision(event);
      if (rev === null) return;
      if (awaitingSync) {
        awaitingSync = false;
        schedule(rev);
        return;
      }
      if (rev > lastRevision) schedule(rev);
    };
    const handleChange = (event: Event) => {
      const rev = parseRevision(event);
      if (rev === null) return;
      if (rev > lastRevision) schedule(rev);
    };

    const detach = (es: EventSource) => {
      es.removeEventListener('open', handleOpen);
      es.removeEventListener('error', handleError);
      es.removeEventListener('revision', handleRevision);
      es.removeEventListener('change', handleChange);
    };

    const connect = () => {
      if (source) {
        detach(source);
        source.close();
      }
      const es = new EventSource('/api/events');
      source = es;
      es.addEventListener('open', handleOpen);
      es.addEventListener('error', handleError);
      es.addEventListener('revision', handleRevision);
      es.addEventListener('change', handleChange);
    };

    const handleBrowserOffline = () => {
      setConnected(false);
      if (source) {
        detach(source);
        source.close();
        source = null;
      }
    };
    const handleBrowserOnline = () => {
      awaitingSync = true;
      connect();
    };

    window.addEventListener('offline', handleBrowserOffline);
    window.addEventListener('online', handleBrowserOnline);
    connect();

    return () => {
      if (timer) clearTimeout(timer);
      window.removeEventListener('offline', handleBrowserOffline);
      window.removeEventListener('online', handleBrowserOnline);
      if (source) {
        detach(source);
        source.close();
      }
    };
  }, []);

  return { connected, revision };
}
