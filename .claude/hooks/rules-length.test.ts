// Rules length (CLAUDE.md, Settings): a rules file fails this test when it passes its limit, counted in rows at
// 120 columns (an empty line is one row).
import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(import.meta.dir, '..', '..');
const LIMITS: Record<string, number> = {
  'CLAUDE.md': 160,
  '.claude/skills/build/SKILL.md': 100,
  '.claude/skills/owner-updates/SKILL.md': 40,
  '.claude/skills/release/SKILL.md': 200,
  '.claude/skills/review/SKILL.md': 80,
  '.claude/skills/staged-path/SKILL.md': 90,
  '.claude/skills/visual-check/SKILL.md': 80,
  '.claude/skills/gauntlet/SKILL.md': 60,
  'REVIEW.md': 60,
};

export const rows = (text: string) =>
  text.replace(/\n$/, '').split('\n').reduce((n, line) => n + Math.max(1, Math.ceil(line.length / 120)), 0);

describe('rules length', () => {
  test('counts rows at 120 columns', () => {
    expect(rows('a\n\n' + 'b'.repeat(121) + '\n')).toBe(4);
  });
  for (const [file, limit] of Object.entries(LIMITS))
    test(`${file} stays within ${limit} rows`, () => {
      expect(rows(readFileSync(join(ROOT, file), 'utf8'))).toBeLessThanOrEqual(limit);
    });
});
