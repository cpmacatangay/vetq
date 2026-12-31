import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const cssFiles = [
  'theme.css',
  'app.css',
  'shared/layout.css',
  'staff/staff.css',
  'admin/admin.css',
  'kiosk/kiosk.css',
  'display/display.css',
];
const srcDir = resolve(process.cwd(), 'src');

describe('CSS unit policy', () => {
  it('uses rem for text, vw only for full-screen scaling, px only for borders and outlines', () => {
    const violations: string[] = [];
    for (const file of cssFiles) {
      const text = readFileSync(resolve(srcDir, file), 'utf8');
      for (const [index, line] of text.split('\n').entries()) {
        const where = `${file}:${index + 1}`;
        const trimmed = line.trim();
        if (/\dpx\b/.test(line) && !/^(border|outline)\b/.test(trimmed)) {
          violations.push(`${where} px outside border/outline: ${trimmed}`);
        }
        if (/\d(vh|vmin|vmax|ch|dvh|svh|lvh)\b/.test(line)) {
          violations.push(`${where} unused length unit: ${trimmed}`);
        }
        if (/\dem\b/.test(line) && !/^letter-spacing\s*:/.test(trimmed)) {
          violations.push(`${where} em outside letter-spacing: ${trimmed}`);
        }
        if (/font-size\s*:[^;]*\dpx\b/.test(line) || /font\s*:[^;]*\dpx\b/.test(line)) {
          violations.push(`${where} px font size: ${trimmed}`);
        }
        if (/\dvw\b/.test(line) && !/^(padding|gap|font-size|right|bottom)\s*:/.test(trimmed)) {
          violations.push(`${where} vw outside full-screen scaling: ${trimmed}`);
        }
      }
    }
    expect(violations).toEqual([]);
  });

  it('defines the type and spacing scale in rem and keeps border widths in px', () => {
    const theme = readFileSync(resolve(srcDir, 'theme.css'), 'utf8');
    for (const token of [
      '--font-size-base: 1rem',
      '--font-size-title: 1.5rem',
      '--touch-min: 3rem',
      '--space-1: 0.5rem',
      '--space-2: 1rem',
      '--space-3: 1.5rem',
      '--tab-height: 1rem',
    ]) {
      expect(theme).toContain(token);
    }
    expect(theme).not.toContain('--space-4');
    expect(theme).toContain('outline: 3px solid var(--color-focus)');
  });

  it('keeps spacing on three 8px-grid values (0.5rem / 1rem / 1.5rem)', () => {
    const violations: string[] = [];
    for (const file of cssFiles) {
      const text = readFileSync(resolve(srcDir, file), 'utf8');
      for (const [index, line] of text.split('\n').entries()) {
        const trimmed = line.trim();
        if (!/^(padding|margin|gap|row-gap|column-gap|inset)(-[a-z]+)?\s*:/.test(trimmed)) continue;
        if (/var\(--space-[4-9]/.test(trimmed)) {
          violations.push(`${file}:${index + 1} removed spacing token: ${trimmed}`);
        }
        const withoutTokens = trimmed.replace(/var\(--[a-z0-9-]+\)/g, '').replace(/clamp\([^)]*\)/g, '');
        if (/\d\.?\d*rem/.test(withoutTokens)) {
          violations.push(`${file}:${index + 1} literal spacing value: ${trimmed}`);
        }
      }
    }
    expect(violations).toEqual([]);
  });
});
