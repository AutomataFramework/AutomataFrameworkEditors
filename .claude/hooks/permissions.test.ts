// Allow rules (owner card 2026-12-01 16:53 UTC; spec docs/superpowers/specs/2026-12-01-gh-allow-rules-design.md in
// AutomataFramework): GitHub commands stop asking, but what moves the review gate or deletes still asks. The hooks
// still judge every call first; these rules only remove the prompt. The same block sits in all four repos.
import { describe, expect, test } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const HOOKS = import.meta.dir;
const SETTINGS = existsSync(join(HOOKS, 'settings.json')) ? join(HOOKS, 'settings.json') : join(HOOKS, '..', 'settings.json');
const permissions = JSON.parse(readFileSync(SETTINGS, 'utf8')).permissions ?? {};

const ALLOW = [
  'Bash(gh pr merge *)',
  'Bash(gh api repos/AutomataFramework/*)',
  'Bash(gh api repos/automataframework/*)',
  'Bash(gh secret set *)',
  'Bash(gh variable set *)',
  'Bash(gh repo edit *)',
];
const ASK = [
  'Bash(gh api *DELETE*)',
  'Bash(gh api *delete*)',
  'Bash(gh api *Delete*)',
  'Bash(gh api *default_branch*)',
  'Bash(gh api *rulesets*)',
  'Bash(gh api *protection*)',
  'Bash(gh repo edit *--default-branch*)',
  'Bash(gh repo edit *--visibility*)',
  'Bash(gh pr merge *--admin*)',
  'Bash(gh api *pulls/*/merge*)',
  'Bash(gh api *auto_merge*)',
  'Bash(gh api *--input*)',
  'Bash(gh api *visibility*)',
  'Bash(gh api *private*)',
  'Bash(gh api */transfer*)',
  'Bash(gh api *releases*)',
  'Bash(gh api *tags*)',
  'Bash(gh api *force*)',
  'Bash(gh api *..*)',
];

describe('allow rules', () => {
  test('allow and ask hold exactly the spec lists, in order', () => {
    expect(permissions.allow).toEqual(ALLOW);
    expect(permissions.ask).toEqual(ASK);
  });

  test('no allow rule is broader than the spec', () => {
    for (const rule of permissions.allow ?? []) {
      expect(['Bash(*)', 'Bash(gh *)', 'Bash(gh:*)', 'Bash(gh api *)', 'Bash(gh api:*)']).not.toContain(rule);
      if (rule.startsWith('Bash(gh api'))
        expect(/^Bash\(gh api repos\/(AutomataFramework|automataframework)\//.test(rule)).toBe(true);
    }
    expect(permissions.deny ?? []).toEqual([]);
  });

  test('what moves the review gate, deletes, publishes or reaches another repo\'s merge still asks', () => {
    for (const rule of [
      'default_branch', 'rulesets', 'protection', '--default-branch', '--visibility', '--admin', 'DELETE', 'delete', 'Delete',
      'pulls/*/merge', 'auto_merge', '--input', 'visibility', 'private', '/transfer', 'releases', 'tags', 'force', '..',
    ])
      expect(permissions.ask?.some((r: string) => r.includes(`*${rule}*`))).toBe(true);
  });
});
