import { describe, expect, it } from 'vitest';
import { loadConfig } from '../../src/config.ts';

describe('loadConfig', () => {
  it('applies defaults when env is empty', () => {
    const config = loadConfig({});
    expect(config.port).toBe(3000);
    expect(config.dataDir).toBe('./data');
    expect(config.session).toEqual({ cookieName: 'vetq_session', maxAgeHours: 12 });
    expect(config.clinicTz.length).toBeGreaterThan(0);
  });

  it('reads overrides from env', () => {
    const config = loadConfig({
      PORT: '4123',
      DATA_DIR: 'C:/vetq-data',
      CLINIC_TZ: 'Asia/Manila',
    });
    expect(config.port).toBe(4123);
    expect(config.dataDir).toBe('C:/vetq-data');
    expect(config.clinicTz).toBe('Asia/Manila');
  });

  it.each(['abc', '0', '70000', '-1', '3.5'])('rejects invalid PORT %s', (raw) => {
    expect(() => loadConfig({ PORT: raw })).toThrow(/Invalid PORT/);
  });
});
