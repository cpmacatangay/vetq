import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AudioAnnouncer } from '../src/display/AudioAnnouncer.tsx';
import { DisplayApp } from '../src/display/DisplayApp.tsx';
import type { CalledTicket } from '../src/display/types.ts';

interface MockReply {
  status?: number;
  body?: unknown;
}
type Handler = (url: string, init?: RequestInit) => MockReply | Promise<MockReply>;

function installFetch(handler: Handler) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const reply = await handler(url, init);
    const status = reply.status ?? 200;
    return {
      ok: status >= 200 && status < 300,
      status,
      text: async () => (reply.body === undefined ? '' : JSON.stringify(reply.body)),
    };
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function stubEventSource() {
  const instances: MockEventSource[] = [];
  class MockEventSource {
    listeners = new Map<string, Set<(ev: MessageEvent) => void>>();
    closed = false;
    constructor(public url: string) {
      instances.push(this);
    }
    addEventListener(type: string, cb: (ev: MessageEvent) => void) {
      if (!this.listeners.has(type)) this.listeners.set(type, new Set());
      this.listeners.get(type)!.add(cb);
    }
    removeEventListener(type: string, cb: (ev: MessageEvent) => void) {
      this.listeners.get(type)?.delete(cb);
    }
    close() {
      this.closed = true;
    }
    dispatch(type: string, payload?: unknown) {
      const ev = { data: payload === undefined ? undefined : JSON.stringify(payload) } as MessageEvent;
      for (const cb of [...(this.listeners.get(type) ?? [])]) cb(ev);
    }
  }
  vi.stubGlobal('EventSource', MockEventSource as unknown as typeof EventSource);
  return instances;
}

interface Spoken {
  text: string;
  lang: string;
}

function installSpeech(voices: string[] = ['Fake Voice']) {
  const spoken: Spoken[] = [];
  class FakeUtterance {
    text: string;
    lang = '';
    constructor(text: string) {
      this.text = text;
    }
  }
  const synth = {
    speak: vi.fn((utterance: FakeUtterance) => {
      if (utterance.text) spoken.push({ text: utterance.text, lang: utterance.lang });
    }),
    getVoices: vi.fn(() => voices.map((name) => ({ name, lang: 'en-US' }))),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    cancel: vi.fn(),
    pause: vi.fn(),
    resume: vi.fn(),
  };
  vi.stubGlobal('speechSynthesis', synth);
  vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance);
  return { spoken, synth };
}

afterEach(() => {
  localStorage.clear();
  vi.unstubAllGlobals();
});

const call = (number: number, calledAt: string, petName = 'Luna', roomName = 'Room 1'): CalledTicket => ({
  number: String(number),
  petName,
  roomName,
  calledAt,
});

describe('DisplayApp', () => {
  it('renders up to 5 called tickets and 5 next tickets with public data only', async () => {
    const called = [1, 2, 3, 4, 5].map((n) => ({
      number: String(n),
      petName: `Pet${n}`,
      roomName: 'Room 1',
      calledAt: `2026-12-30T02:0${n}:00.000Z`,
    }));
    const next = [6, 7, 8, 9, 10].map((n) => ({ number: String(n), petName: `Pet${n}` }));
    installFetch(() => ({
      body: { revision: 3, announcementsEnabled: true, called, next, updatedAt: '2026-12-30T02:10:00.000Z' },
    }));
    installSpeech();

    render(<DisplayApp />);
    expect(await screen.findByRole('heading', { level: 1, name: 'Now serving' })).toBeTruthy();

    const calledList = within(screen.getByRole('region', { name: 'Now serving' })).getByRole('list');
    expect(within(calledList).getAllByRole('listitem')).toHaveLength(5);
    expect(within(calledList).getByText('Ticket 5')).toBeTruthy();
    expect(within(calledList).getByText('Pet5')).toBeTruthy();

    const nextList = within(screen.getByRole('region', { name: 'Next up' })).getByRole('list');
    expect(within(nextList).getAllByRole('listitem')).toHaveLength(5);
    expect(within(nextList).getByText(/Ticket 10/)).toBeTruthy();
  });

  it('shows friendly empty states when nobody is called or waiting', async () => {
    installFetch(() => ({
      body: { revision: 1, announcementsEnabled: true, called: [], next: [], updatedAt: 'x' },
    }));
    installSpeech();
    render(<DisplayApp />);
    expect(await screen.findByText('No one is being called right now.')).toBeTruthy();
    expect(screen.getByText('No one is waiting.')).toBeTruthy();
  });

  it('refreshes the board when a live revision arrives', async () => {
    const instances = stubEventSource();
    let revision = 0;
    const fetchMock = installFetch(() => {
      revision += 1;
      return {
        body: {
          revision,
          announcementsEnabled: true,
          called:
            revision === 1
              ? []
              : [{ number: '9', petName: 'Milo', roomName: 'Room 2', calledAt: '2026-12-30T02:00:00.000Z' }],
          next: [],
          updatedAt: 'x',
        },
      };
    });
    installSpeech();
    render(<DisplayApp />);
    await screen.findByText('No one is being called right now.');

    act(() => {
      instances[0]!.dispatch('open');
      instances[0]!.dispatch('revision', { revision: 2 });
    });
    expect(await screen.findByText('Ticket 9')).toBeTruthy();
    await waitFor(() =>
      expect(
        fetchMock.mock.calls.filter(([url]) => String(url) === '/api/public/board'),
      ).toHaveLength(2),
    );
  });
});

describe('AudioAnnouncer', () => {
  it('announces a new call by default once and re-announces once when recalled', async () => {
    const { spoken } = installSpeech();
    const first = call(1, '2026-12-30T02:00:00.000Z');
    const { rerender } = render(<AudioAnnouncer called={[first]} announcementsEnabled />);
    expect(screen.queryByRole('button', { name: 'Enable sound' })).toBeNull();
    expect(spoken).toHaveLength(0);

    const second = call(2, '2026-12-30T02:01:00.000Z', 'Milo', 'Room 2');
    rerender(<AudioAnnouncer called={[second, first]} announcementsEnabled />);
    await waitFor(() => expect(spoken).toHaveLength(1));
    expect(spoken[0]!.text).toBe('Ticket 2, Room 2');
    expect(spoken[0]!.lang).toBe('en-US');
    expect(spoken[0]!.text).not.toContain('Milo');

    rerender(<AudioAnnouncer called={[{ ...second }, { ...first }]} announcementsEnabled />);
    expect(spoken).toHaveLength(1);

    const recalled = { ...second, calledAt: '2026-12-30T02:02:00.000Z' };
    rerender(<AudioAnnouncer called={[recalled, first]} announcementsEnabled />);
    await waitFor(() => expect(spoken).toHaveLength(2));
    expect(spoken[1]!.text).toBe('Ticket 2, Room 2');
  });

  it('honours server-disabled announcements and has no mute control', async () => {
    const { spoken } = installSpeech();
    const first = call(1, '2026-12-30T02:00:00.000Z');
    const { rerender } = render(<AudioAnnouncer called={[first]} announcementsEnabled />);
    expect(screen.queryByRole('button')).toBeNull();

    const second = call(2, '2026-12-30T02:01:00.000Z');
    rerender(<AudioAnnouncer called={[second, first]} announcementsEnabled />);
    await waitFor(() => expect(spoken.map((s) => s.text)).toEqual(['Ticket 2, Room 1']));

    const third = call(3, '2026-12-30T02:02:00.000Z');
    rerender(<AudioAnnouncer called={[third, second, first]} announcementsEnabled={false} />);
    expect(screen.getByText('Audio muted')).toBeTruthy();
    expect(spoken).toHaveLength(1);
  });

  it('defers the announcement when autoplay is blocked and replays it after a gesture', async () => {
    const { spoken } = installSpeech();
    class FakeAudioContext {
      state = 'suspended';
      currentTime = 0;
      destination = {};
      resumes = 0;
      resume() {
        this.resumes += 1;
        if (this.resumes > 1) {
          this.state = 'running';
          return Promise.resolve();
        }
        return new Promise<void>(() => undefined);
      }
      createOscillator() {
        return {
          type: 'sine',
          frequency: { value: 0 },
          connect: () => undefined,
          start: () => undefined,
          stop: () => undefined,
        };
      }
      createGain() {
        return {
          gain: {
            setValueAtTime: () => undefined,
            exponentialRampToValueAtTime: () => undefined,
          },
          connect: () => undefined,
        };
      }
    }
    vi.stubGlobal('AudioContext', FakeAudioContext);
    const first = call(1, '2026-12-30T02:00:00.000Z');
    const { rerender } = render(<AudioAnnouncer called={[first]} announcementsEnabled />);
    const second = call(2, '2026-12-30T02:01:00.000Z', 'Milo', 'Room 2');
    rerender(<AudioAnnouncer called={[second, first]} announcementsEnabled />);
    expect(spoken).toHaveLength(0);
    expect(screen.queryByText(/Click anywhere/)).toBeNull();

    fireEvent.pointerDown(window);
    await waitFor(() => expect(spoken.map((s) => s.text)).toEqual(['Ticket 2, Room 2']));
  });

  it('plays Kokoro announcement audio from the server when available', async () => {
    const { spoken } = installSpeech();
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      arrayBuffer: async () => new ArrayBuffer(8),
    }));
    vi.stubGlobal('fetch', fetchMock);
    const played: string[] = [];
    class FakeAudioContext {
      state = 'running';
      currentTime = 0;
      destination = {};
      decodeAudioData = vi.fn(async () => ({ duration: 1 }));
      createBufferSource() {
        return {
          buffer: null,
          connect: () => undefined,
          addEventListener: () => undefined,
          start: () => played.push('started'),
          stop: () => undefined,
        };
      }
      createOscillator() {
        return {
          type: 'sine',
          frequency: { value: 0 },
          connect: () => undefined,
          start: () => undefined,
          stop: () => undefined,
        };
      }
      createGain() {
        return {
          gain: {
            setValueAtTime: () => undefined,
            exponentialRampToValueAtTime: () => undefined,
          },
          connect: () => undefined,
        };
      }
      resume() {
        return Promise.resolve();
      }
    }
    vi.stubGlobal('AudioContext', FakeAudioContext);
    const first = call(1, '2026-12-30T02:00:00.000Z');
    const { rerender } = render(<AudioAnnouncer called={[first]} announcementsEnabled />);
    const second = call(2, '2026-12-30T02:01:00.000Z', 'Milo', 'Room 2');
    rerender(<AudioAnnouncer called={[second, first]} announcementsEnabled />);
    await waitFor(() => expect(played).toEqual(['started']));
    expect(spoken).toHaveLength(0);
    expect(fetchMock).toHaveBeenCalledWith('/api/public/announcements/2', {
      credentials: 'same-origin',
    });
  });

  it('shows Audio unavailable and skips speech when no voice exists', () => {
    const { spoken } = installSpeech([]);
    const first = call(1, '2026-12-30T02:00:00.000Z');
    const { rerender } = render(<AudioAnnouncer called={[first]} announcementsEnabled />);
    expect(screen.getByText('Audio unavailable')).toBeTruthy();
    const second = call(2, '2026-12-30T02:01:00.000Z');
    rerender(<AudioAnnouncer called={[second, first]} announcementsEnabled />);
    expect(spoken).toHaveLength(0);
  });
});
