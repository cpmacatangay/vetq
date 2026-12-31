import { useEffect, useState } from 'react';
import { apiFetch } from '../api.ts';

export function useClinicTimezone(): string {
  const [timeZone, setTimeZone] = useState('UTC');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await apiFetch<{ timezone: string }>('/api/clinic/timezone');
        if (!cancelled && res.timezone) setTimeZone(res.timezone);
      } catch {
        // keep the UTC fallback when the clinic timezone cannot be loaded
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return timeZone;
}
