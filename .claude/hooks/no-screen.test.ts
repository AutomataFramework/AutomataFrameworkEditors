// No screen yet (owner card D1, 2026-12-08 15:35 UTC): the previewLink check stays off while Editors has no screen.
// The day an apps/ folder appears, this test goes red until previewLink is on enforce with a marker and the verify
// skill no longer says there is nothing to start. Run from the repo root: bun test ./.claude/hooks/
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';

const ROOT = join(import.meta.dirname, '..', '..');
const NOTHING_TO_START = 'There is nothing to start yet';

function screenProblems(root: string): string[] {
  if (!existsSync(join(root, 'apps'))) return [];
  const problems: string[] = [];
  const preview = JSON.parse(readFileSync(join(root, '.claude/hooks/rules.json'), 'utf8')).previewLink ?? {};
  if (preview.mode !== 'enforce' || !preview.marker)
    problems.push('An apps/ folder exists: set previewLink in .claude/hooks/rules.json to enforce with its marker, and take it out of watching in .claude/kit/differences.json.');
  if (readFileSync(join(root, '.claude/skills/verify/SKILL.md'), 'utf8').includes(NOTHING_TO_START))
    problems.push('An apps/ folder exists: fill .claude/skills/verify/SKILL.md with how to start the first screen.');
  return problems;
}

describe('no screen yet', () => {
  test('with no apps/ folder the play link check may stay off; with one, it blocks and verify starts the app', () => {
    expect(screenProblems(ROOT)).toEqual([]);
  });

  test('the check fails by itself once an apps/ folder exists', () => {
    const copy = mkdtempSync(join(tmpdir(), 'no-screen-'));
    try {
      mkdirSync(join(copy, '.claude/hooks'), { recursive: true });
      mkdirSync(join(copy, '.claude/skills/verify'), { recursive: true });
      const write = (path: string, text: string) => writeFileSync(join(copy, path), text);
      write('.claude/hooks/rules.json', JSON.stringify({ previewLink: { mode: 'off', marker: '<!-- link -->' } }));
      write('.claude/skills/verify/SKILL.md', `${NOTHING_TO_START}.`);
      expect(screenProblems(copy)).toEqual([]);
      mkdirSync(join(copy, 'apps'));
      expect(screenProblems(copy).length).toBe(2);
      write('.claude/hooks/rules.json', JSON.stringify({ previewLink: { mode: 'enforce', marker: '' } }));
      expect(screenProblems(copy).length).toBe(2);
      write('.claude/hooks/rules.json', JSON.stringify({ previewLink: { mode: 'enforce', marker: '<!-- link -->' } }));
      write('.claude/skills/verify/SKILL.md', 'Start it with pnpm dev.');
      expect(screenProblems(copy)).toEqual([]);
    } finally {
      rmSync(copy, { recursive: true, force: true });
    }
  });
});
