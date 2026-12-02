// Allow rules (owner card 2026-12-01 16:53 UTC; spec docs/superpowers/specs/2026-12-01-gh-allow-rules-design.md in
// AutomataFramework): GitHub commands stop asking, but what moves the review gate or deletes still asks. The hooks
// still judge every call first; these rules only remove the prompt. The same block sits in all four repos.
// Read rules (owner 2026-12-01 20:16 UTC; spec 2026-12-01-gh-read-allow-rules-design.md): quoted org endpoints,
// search and -X GET reads stop asking; -X GET can carry a write, so the asks scoped to it keep that asking.
// Write-only asks (owner 2026-12-02): see ASK below.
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
// Write-only asks (owner 2026-12-02 00:02 UTC, "I'm not going to keep doing these approvals"): reads and routine PR
// writes run with no prompt; deletes, odd ways of naming the method, raw bodies, path tricks, repo settings fields and
// writes to the guarded endpoints still ask. Markers carry a dash or space so PR text and base64 content never ask.
// A body file (--input) on a plain POST runs (PR create, comment); with any -X, or on a guarded endpoint, it asks.
// -i is gh api's only one-letter switch with no value, so ` -ii` covers every repeated group before a method or field.
const WRITE = ['-X P', '-X p', '-XP', '-Xp', '-f', '-F', ' -iX', ' -if', ' -iF', '--input'];
const GUARDED = ['/rulesets', '/protection', '/transfer', '/releases', '/tags'];
const ASK = [
  'Bash(gh api *-X D*)',
  'Bash(gh api *-X d*)',
  'Bash(gh api *-XD*)',
  'Bash(gh api *-Xd*)',
  'Bash(gh api *-X=*)',
  'Bash(gh api *-X "*)',
  "Bash(gh api *-X '*)",
  'Bash(gh api *--method*)',
  'Bash(gh api * -iX*)',
  'Bash(gh api * -ii*)',
  'Bash(gh api *--input*-X*)',
  'Bash(gh api *-X*--input*)',
  'Bash(gh api */git/refs*--input*)',
  'Bash(gh api *--input*/git/refs*)',
  'Bash(gh api */..*)',
  'Bash(gh api *%2e*)',
  'Bash(gh api *%2E*)',
  'Bash(gh api *default_branch=*)',
  'Bash(gh api *visibility=*)',
  'Bash(gh api *private=*)',
  'Bash(gh api *force=*)',
  ...GUARDED.flatMap((p) => WRITE.flatMap((w) => [`Bash(gh api *${p}*${w}*)`, `Bash(gh api *${w}*${p}*)`])),
  'Bash(gh repo edit *--default-branch*)',
  'Bash(gh repo edit *--visibility*)',
  'Bash(gh pr merge *--admin*)',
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

// Claude Code's reading of a Bash rule: `*` is any text, a trailing ` *` also matches the bare command, and runs of
// spaces count as one (checked with the real matcher 2026-12-02); deny, then ask, then allow, and nothing matched asks.
const matches = (rule: string, raw: string) => {
  const cmd = raw.replace(/ {2,}/g, ' ');
  const body = /^Bash\(([\s\S]*)\)$/.exec(rule)?.[1]?.replace(/ {2,}/g, ' ');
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

  test('reads of guarded endpoints and routine PR writes run with no prompt', () => {
    const F = 'repos/AutomataFramework/AutomataFramework';
    for (const cmd of [
      'gh api repos/AutomataFramework/AutomataFrameworkSite/rulesets',
      'gh api repos/AutomataFramework/AutomataFrameworkEditors/rulesets',
      `gh api ${F}/rulesets --jq .[].name`,
      `gh api ${F}/branches/main/protection`,
      `gh api ${F}/tags`,
      `gh api ${F}/releases/latest`,
      `gh api ${F}/git/refs/tags`,
      `gh api ${F}/compare/main...claude/x`,
      `gh api ${F}/commits?per_page=5`,
      `gh api -X GET ${F}/rulesets`,
      `gh api ${F}/releases?per_page=5`,
      `gh api ${F}/pulls -X POST -f title=t -f head=claude/x -f base=main -f body="Fix the delete button... Editors is private; tags and releases later. No force-push."`,
      `gh api ${F}/issues/61/comments -f body="Deleted the old visibility note..."`,
      `gh api ${F}/pulls/61/reviews -f event=COMMENT -f body=ok`,
      `gh api ${F}/pulls/61/ccr/auto_merge -X PUT -f merge_method=merge`,
      `gh api ${F}/pulls/61/ccr/ready_for_review -X POST`,
      `gh api ${F}/contents/docs/a.md -X PUT -f message=m -f content=aXDdXPXpXd== -f branch=claude/x`,
      `gh api ${F}/issues/61/assignees -f assignees[]=mcthaydt`,
      `gh api ${F}/pulls/61/requested_reviewers -f reviewers[]=mcthaydt`,
      `gh api ${F}/pulls/61 -X PATCH -f body=updated`,
      `gh api ${F}/git/refs -f ref=refs/heads/claude/x -f sha=abc`,
      `gh api ${F}/pulls --input /tmp/claude-0/-home-user/c72b847a/scratchpad/pr.json --jq .number,.html_url`,
      `gh api ${F}/issues/61/comments --input /tmp/claude-0/-home-user/x/scratchpad/c.json`,
    ])
      expect([cmd, decide(cmd)]).toEqual([cmd, 'allow']);
  });

  test('deletes, repo settings, publishing and gate changes still ask', () => {
    const F = 'repos/AutomataFramework/AutomataFramework';
    const S = 'repos/AutomataFramework/AutomataFrameworkSite';
    for (const cmd of [
      `gh api ${F} -X DELETE`,
      `gh api ${F} -XDELETE`,
      `gh api ${F} -X delete`,
      `gh api ${F} --method DELETE`,
      `gh api ${F} -X "DELETE"`,
      `gh api ${F} -X 'DELETE'`,
      `gh api ${F} -X=DELETE`,
      `gh api ${F} -X  DELETE`,
      `gh api ${F} -iXDELETE`,
      `gh api ${F}/git/refs/heads/claude/x -X DELETE`,
      `gh api ${F}/issues/comments/1 -X DELETE`,
      `gh api ${F} -X PATCH -f default_branch=dev`,
      `gh api ${F} -X PATCH -F private=false`,
      `gh api ${F} -X PATCH -f visibility=public`,
      `gh api ${F}/git/refs/heads/main -X PATCH -F force=true -f sha=abc`,
      `gh api ${F}/transfer -f new_owner=someone`,
      `gh api ${F}/releases -f tag_name=v1`,
      `gh api ${F}/git/refs -f ref=refs/tags/v1 -f sha=abc`,
      `gh api ${F}/git/tags -F tag=v1`,
      `gh api ${S}/rulesets -X POST -f name=x`,
      `gh api ${S}/rulesets/1 -X PUT -f enforcement=disabled`,
      `gh api ${S}/rulesets/1 -XPUT -f enforcement=disabled`,
      `gh api ${S}/rulesets/1 -iXPUT`,
      `gh api ${S}/rulesets/1 --input r.json`,
      `gh api ${F}/branches/main/protection -X PUT -F enforce_admins=true`,
      `gh api ${F}/branches/main/protection/enforce_admins -X POST`,
      `gh api -X PUT ${S}/rulesets/1 -f enforcement=disabled`,
      `gh api -f name=x ${S}/rulesets`,
      `gh api ${F}/../../user/repos -f name=x`,
      `gh api ${F} -X PATCH --input r.json`,
      `gh api ${F} --input r.json -X PATCH`,
      `gh api ${S}/rulesets --input r.json`,
      `gh api ${F}/branches/main/protection --input p.json -X PUT`,
      `gh api ${F}/releases --input rel.json`,
      `gh api ${F}/git/refs --input tag.json`,
      `gh api --input tag.json ${F}/git/refs`,
      `gh api ${F}/git/refs/heads/main --input f.json -iXPATCH`,
      `gh api ${F}/git/refs/heads/claude/x -iiXDELETE`,
      `gh api ${F}/git/refs/heads/claude/x -iiiXDELETE`,
      `gh api ${S}/rulesets/1 -iiXPUT`,
      `gh api ${S}/rulesets -iif name=x`,
      `gh api ${F}/releases -iiF tag_name=v1`,
      `gh api ${F}/git/refs/tags/v1 -iiXPATCH -iif sha=abc`,
      `gh api ${F}/%2e%2e/%2E%2E/user/repos`,
    ])
      expect([cmd, decide(cmd)]).toEqual([cmd, 'ask']);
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
