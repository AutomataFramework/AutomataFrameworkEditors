// Kit match: every kit-owned file equals the kit's text pinned in .claude/kit/, but for blank fills and the project
// lines listed in .claude/kit/differences.json. Run from the repo root: bun test ./.claude/hooks/
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { compare, kitFiles, problems, rulesProblems } from './kit-match.mjs';

const ROOT = join(import.meta.dirname, '..', '..');
const read = (path: string) => readFileSync(join(ROOT, path), 'utf8');
type Entry = { file: string; reason: string; adds?: string[]; drops?: string[]; fills?: string[]; extraKeys?: string[] };
type Watch = { check: string; mode: string; reason: string };
const listed: { differences: Entry[]; watching: Watch[] } = JSON.parse(read('.claude/kit/differences.json'));
const entries = (file: string) => listed.differences.filter((d) => d.file === file);
const FILES = kitFiles(ROOT);
const RULES = '.claude/hooks/rules.json';
const lists = (file: string) => ({
  adds: entries(file).flatMap((d) => d.adds ?? []),
  drops: entries(file).flatMap((d) => d.drops ?? []),
});

describe('kit match', () => {
  test('the pinned kit holds every kit-owned file', () => {
    expect(FILES.length).toBe(19);
    for (const file of ['CLAUDE.md', 'REVIEW.md', '.claude/settings.json', RULES, '.claude/skills/verify/SKILL.md']) expect(FILES).toContain(file);
  });

  // 1. Each kit-owned file but rules.json matches the kit, but for blank fills and listed lines.
  for (const file of FILES.filter((f) => f !== RULES))
    test(`${file} matches the kit`, () => {
      expect(problems(file, read(`.claude/kit/${file}.kit`), read(file), lists(file))).toEqual([]);
    });

  // 2. Every listed line is used: a stale entry fails.
  test('every line in differences.json is still needed', () => {
    const stale: string[] = [];
    for (const d of listed.differences) {
      if (!FILES.includes(d.file)) { stale.push(`${d.file} is not kit-owned`); continue; }
      if (!d.reason?.trim()) stale.push(`${d.file} has no reason`);
      if (d.file === RULES) continue;
      const r = compare(d.file, read(`.claude/kit/${d.file}.kit`), read(d.file), lists(d.file));
      for (const line of d.adds ?? []) if (!r.usedAdds.has(line)) stale.push(`${d.file} adds: ${line}`);
      for (const line of d.drops ?? []) if (!r.usedDrops.has(line)) stale.push(`${d.file} drops: ${line}`);
    }
    for (const w of listed.watching) if (!w.reason?.trim()) stale.push(`watching ${w.check} has no reason`);
    expect(stale).toEqual([]);
  });

  // 3. rules.json, parsed: the kit's keys and values, listed fills and extra keys, every check on enforce or watched.
  test('rules.json matches the kit as JSON, with every check on enforce but those listed as watching', () => {
    const fills = entries(RULES).flatMap((d) => d.fills ?? []);
    const extraKeys = entries(RULES).flatMap((d) => d.extraKeys ?? []);
    expect(rulesProblems(JSON.parse(read(`.claude/kit/${RULES}.kit`)), JSON.parse(read(RULES)), { fills, extraKeys, watching: listed.watching })).toEqual([]);
  });

  // 4. The kit version and the source of the pinned text.
  test('the kit version is the pinned one, and the pin names v18', () => {
    expect(JSON.parse(read('.claude/kit-version.json'))).toEqual(JSON.parse(read('.claude/kit/.claude/kit-version.json.kit')));
    expect(JSON.parse(read('.claude/kit/source.json'))).toMatchObject({ repo: 'mcthaydt/claude-md-kit', tag: 'v18', folder: 'apps' });
  });
});

// 5. The check fails by itself.
describe('kit match fails by itself', () => {
  const kitClaude = read('.claude/kit/CLAUDE.md.kit');
  const G1 = ' Every pull request carries a playable preview link, never deferred (`release`).';

  test('a cut kit sentence is one problem naming the file, its line number and the line', () => {
    expect(kitClaude).toContain(G1);
    const cut = kitClaude.replace(G1, '');
    const line = cut.split('\n').findIndex((l) => l.startsWith('  5. **Check before pushing:**')) + 1;
    const found = problems('CLAUDE.md', kitClaude, cut, { adds: [], drops: [] });
    expect(found).toEqual([`CLAUDE.md:${line}: ${cut.split('\n')[line - 1]}`]);
  });

  test('a blank fill passes; a fill that also changes a kit word on its line does not', () => {
    const filled = kitClaude.replace('# [PROJECT]', '# Some Game');
    expect(problems('CLAUDE.md', kitClaude, filled)).toEqual([]);
    const changed = filled.replace('Stack: [STACK].', 'Stacks: the game stack.');
    expect(problems('CLAUDE.md', kitClaude, changed)).toEqual([expect.stringMatching(/^CLAUDE\.md:\d+: - Stacks: the game stack\.$/)]);
    const oneWord = kitClaude.replace('**Lane 2**, wide: `[WIDE PATHS]`, shared code', '**Lane 2**, wide: `src/`, shared cod');
    expect(problems('CLAUDE.md', kitClaude, oneWord)).toHaveLength(1);
  });

  test('a changed kit word with no blank on its line is a problem', () => {
    const changed = kitClaude.replace('Never force-push.', 'Rarely force-push.');
    expect(problems('CLAUDE.md', kitClaude, changed)).toHaveLength(1);
  });

  test('an unlisted added line in a code file is a problem; listed, it is not', () => {
    const kit = 'const a = 1;\nconst b = 2;\n';
    const repo = 'const a = 1;\nconst extra = 3;\nconst b = 2;\n';
    expect(problems('.claude/hooks/rules.mjs', kit, repo)).toEqual(['.claude/hooks/rules.mjs:2: const extra = 3;']);
    expect(problems('.claude/hooks/rules.mjs', kit, repo, { adds: ['const extra = 3;'], drops: [] })).toEqual([]);
  });

  test('a code file has no blanks: a square bracket line changed in it is a problem', () => {
    expect(problems('.claude/hooks/rules.mjs', 'x("[OWNER GITHUB LOGIN]");\n', 'x("ann");\n')).toHaveLength(1);
  });

  test('a dropped kit line is named as missing', () => {
    expect(problems('.claude/hooks/rules.mjs', 'a\nb\nc\n', 'a\nc\n')).toEqual(['.claude/hooks/rules.mjs:2: missing kit line: b']);
  });

  test('a verify blank left in the file is a problem', () => {
    const kit = '# Verify\n\n<the product in one line>\n';
    expect(problems('.claude/skills/verify/SKILL.md', kit, kit)).toEqual(['.claude/skills/verify/SKILL.md: blank left: <the product in one line>']);
    expect(problems('.claude/skills/verify/SKILL.md', kit, '# Verify\n\nA game.\n')).toEqual([]);
  });

  test('rules.json: a check off enforce, an unlisted key, a blank fill and a stale listing are problems', () => {
    const kit = { a: { mode: 'enforce' }, b: { mode: 'observe', reviewers: ['[OWNER GITHUB LOGIN]'] } };
    expect(rulesProblems(kit, { a: { mode: 'enforce' }, b: { mode: 'enforce', reviewers: ['ann'] } }, { fills: ['b.reviewers'] })).toEqual([]);
    expect(rulesProblems(kit, { a: { mode: 'observe' }, b: { mode: 'enforce', reviewers: ['ann'] } }, { fills: ['b.reviewers'] })).toHaveLength(1);
    expect(rulesProblems(kit, { a: { mode: 'enforce' }, b: { mode: 'enforce', reviewers: ['[OWNER GITHUB LOGIN]'] } }, { fills: ['b.reviewers'] })).toHaveLength(1);
    expect(rulesProblems(kit, { a: { mode: 'enforce' }, b: { mode: 'enforce', reviewers: ['ann'] }, c: { mode: 'enforce' } }, { fills: ['b.reviewers'] })).toHaveLength(1);
    expect(rulesProblems(kit, { a: { mode: 'enforce' }, b: { mode: 'enforce', reviewers: ['ann'] }, c: { mode: 'off' } }, { fills: ['b.reviewers'], extraKeys: ['c'], watching: [{ check: 'c', mode: 'off', reason: 'x' }] })).toEqual([]);
    expect(rulesProblems(kit, { a: { mode: 'enforce' }, b: { mode: 'enforce', reviewers: ['ann'] } }, { fills: ['b.reviewers', 'b.gone'], extraKeys: ['z'] })).toHaveLength(2);
  });

  test('rules.json: an extra key may be a dotted path; unlisted it is a problem, and a listed one that matches nothing too (P7)', () => {
    const kit = { a: { mode: 'enforce', paths: ['x'] } };
    const repo = { a: { mode: 'enforce', paths: ['x'], more: ['y'] } };
    expect(rulesProblems(kit, repo, { extraKeys: ['a.more'] })).toEqual([]);
    expect(rulesProblems(kit, repo)).toEqual(['.claude/hooks/rules.json: a.more is not in the kit and not listed']);
    expect(rulesProblems(kit, kit, { extraKeys: ['a.more'] })).toEqual(['.claude/hooks/rules.json: listed extra key a.more matches nothing']);
  });
});
