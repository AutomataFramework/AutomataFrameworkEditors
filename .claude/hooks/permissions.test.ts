// Allow rules (owner card 2026-12-01 16:53 UTC; spec docs/superpowers/specs/2026-12-01-gh-allow-rules-design.md in
// AutomataFramework): GitHub commands stop asking, but what moves the review gate or deletes still asks. The hooks
// still judge every call first; these rules only remove the prompt. The same block sits in all four repos.
// Read rules (owner 2026-12-01 20:16 UTC; spec 2026-12-01-gh-read-allow-rules-design.md): quoted org endpoints,
// search and -X GET reads stop asking; -X GET can carry a write, so the asks scoped to it keep that asking.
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
  'Bash(gh api "repos/AutomataFramework/*)',
  'Bash(gh api "repos/automataframework/*)',
  'Bash(gh api search/*)',
  'Bash(gh api -X GET *)',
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
  'Bash(gh api *--input*)',
  'Bash(gh api *visibility*)',
  'Bash(gh api *private*)',
  'Bash(gh api */transfer*)',
  'Bash(gh api *releases*)',
  'Bash(gh api *tags*)',
  'Bash(gh api *force*)',
  'Bash(gh api *..*)',
  'Bash(gh api -X GET *-X*)',
  'Bash(gh api -X GET *iX*)',
  'Bash(gh api -X GET *--method*)',
  'Bash(gh api -X GET *verride*)',
  'Bash(gh api -X GET *VERRIDE*)',
  'Bash(gh api -X GET *--hostname*)',
  'Bash(gh api -X GET *://*)',
  'Bash(gh api -X GET *=@*)',
  'Bash(gh api -X GET *graphql*)',
  'Bash(gh api -X GET *-"*)',
  "Bash(gh api -X GET *-'*)",
  'Bash(gh api -X GET *\\*)',
  'Bash(gh api -X GET *$*)',
];

// Claude Code's reading of a Bash rule: `*` is any text, a trailing ` *` also matches the bare command; deny, then
// ask, then allow, and nothing matched asks.
const matches = (rule: string, cmd: string) => {
  const body = /^Bash\(([\s\S]*)\)$/.exec(rule)?.[1];
  if (body === undefined) return false;
  const esc = (s: string) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[\\s\\S]*');
  const re = body.endsWith(' *') ? `${esc(body.slice(0, -2))}(?: [\\s\\S]*)?` : esc(body);
  return new RegExp(`^${re}$`).test(cmd);
};
const decide = (cmd: string) =>
  (permissions.deny ?? []).some((r: string) => matches(r, cmd)) ? 'deny'
    : (permissions.ask ?? []).some((r: string) => matches(r, cmd)) ? 'ask'
      : (permissions.allow ?? []).some((r: string) => matches(r, cmd)) ? 'allow' : 'ask';

describe('allow rules', () => {
  test('allow and ask hold exactly the spec lists, in order', () => {
    expect(permissions.allow).toEqual(ALLOW);
    expect(permissions.ask).toEqual(ASK);
  });

  test('no allow rule is broader than the spec', () => {
    const ghApi = [
      'Bash(gh api repos/AutomataFramework/*)', 'Bash(gh api repos/automataframework/*)',
      'Bash(gh api "repos/AutomataFramework/*)', 'Bash(gh api "repos/automataframework/*)',
      'Bash(gh api search/*)', 'Bash(gh api -X GET *)',
    ];
    for (const rule of permissions.allow ?? []) {
      expect(['Bash(*)', 'Bash(gh *)', 'Bash(gh:*)', 'Bash(gh api *)', 'Bash(gh api:*)']).not.toContain(rule);
      if (rule.startsWith('Bash(gh api')) expect(ghApi).toContain(rule);
    }
    expect(permissions.deny ?? []).toEqual([]);
  });

  test('what moves the review gate, deletes or publishes still asks', () => {
    for (const rule of [
      'default_branch', 'rulesets', 'protection', '--default-branch', '--visibility', '--admin', 'DELETE', 'delete', 'Delete',
      '--input', 'visibility', 'private', '/transfer', 'releases', 'tags', 'force', '..',
    ])
      expect(permissions.ask?.some((r: string) => r.includes(`*${rule}*`))).toBe(true);
  });

  test('a merge route through gh api does not ask: the hooks gate it, a sibling repo\'s by that repo\'s own hooks', () => {
    // Spec docs/superpowers/specs/2026-12-01-sibling-repo-hooks-design.md, plan unit 6.
    expect(permissions.ask?.filter((r: string) => r.startsWith('Bash(gh api') && r.includes('merge'))).toEqual([]);
  });

  test('quoted org calls, searches and -X GET reads run with no prompt', () => {
    for (const cmd of [
      'gh api "repos/AutomataFramework/AutomataFramework/pulls"',
      'gh api "repos/automataframework/automataframeworksite/pulls/3" --jq .head.sha',
      'gh api search/issues?q=repo:AutomataFramework/AutomataFramework',
      'gh api -X GET search/issues -f q=repo:AutomataFramework/AutomataFramework',
      'gh api -X GET user/repos',
      'gh api -X GET orgs/x/repos -f per_page=100',
      'gh api -X GET repos/AutomataFramework/AutomataFramework/pulls -f state=open --jq .[].number',
      'gh api repos/AutomataFramework/x/pulls -X POST -f title=t',
    ])
      expect([cmd, decide(cmd)]).toEqual([cmd, 'allow']);
  });

  test('a write dressed as a -X GET read, and what asked before, still ask', () => {
    for (const cmd of [
      'gh api -X GET zen -X PUT',
      'gh api -X GET zen -XPUT',
      'gh api -X GET zen -iXPUT',
      'gh api -X GET zen -iX PUT',
      'gh api -X GET zen -iiXPUT',
      'gh api -X GET zen --method=PUT',
      'gh api -X GET zen --method PUT',
      'gh api -X GET zen -H X-HTTP-Method-Override:PUT',
      'gh api -X GET zen -H x-http-method-override:PUT',
      'gh api -X GET zen -H X-HTTP-METHOD-OVERRIDE:PUT',
      'gh api -X GET zen --hostname evil.example',
      'gh api -X GET https://example.com/',
      'gh api -X GET zen -F a=@f',
      'gh api -X GET graphql -f query=mutation',
      'gh api -X GET zen -"X"PUT',
      "gh api -X GET zen -'X'PUT",
      'gh api -X GET zen -\\XPUT',
      "gh api -X GET zen -$'X'PUT",
      'gh api -X GET zen --input body.json',
      'gh api "repos/AutomataFramework/x/git/refs/heads/y" -X DELETE',
      'gh api search/../user',
      'gh api -X POST user/repos',
      'gh api user/repos -f name=x',
      'gh api graphql -f query=q',
    ])
      expect([cmd, decide(cmd)]).toEqual([cmd, 'ask']);
  });
});
