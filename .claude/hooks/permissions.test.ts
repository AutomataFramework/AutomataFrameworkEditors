// Permission rules: GitHub commands run with no prompt, while deletes, repo settings, publishing and changes to the
// review gate still ask. The hooks still judge every call first; these rules only remove the prompt. Reads never ask;
// a write asks only when it deletes, names its method in an odd way, sends a raw body, plays path tricks, sets a repo
// field or writes to a guarded endpoint. Setup fills [GITHUB OWNER] (as GitHub writes it) and its lowercase form.
import { describe, expect, test } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const HOOKS = import.meta.dirname;
const SETTINGS = existsSync(join(HOOKS, 'settings.json')) ? join(HOOKS, 'settings.json') : join(HOOKS, '..', 'settings.json');
const permissions = JSON.parse(readFileSync(SETTINGS, 'utf8')).permissions ?? {};

// The owners the repo's rules name: the blanks in the kit, the GitHub owner as written and in lowercase in a project.
const OWNERS: string[] = (permissions.allow ?? []).flatMap((r: string) => /^Bash\(gh api repos\/([^/*"]+)\/\*\)$/.exec(r)?.[1] ?? []);
const O = OWNERS[0] ?? 'none';
const ALLOW = [
  'Bash(gh pr merge *)',
  ...OWNERS.map((o) => `Bash(gh api repos/${o}/*)`),
  'Bash(gh secret set *)',
  'Bash(gh variable set *)',
  'Bash(gh repo edit *)',
  ...OWNERS.map((o) => `Bash(gh api "repos/${o}/*)`),
  'Bash(gh api search/*)',
  'Bash(gh api -X GET *)',
];
// Write-only asks: reads and routine PR writes run with no prompt; deletes, odd ways of naming the method, raw bodies,
// path tricks, repo settings fields and writes to the guarded endpoints still ask. Markers carry a dash or space so
// PR text and base64 content never ask.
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
    expect(OWNERS.length).toBeGreaterThan(0);
    expect(permissions.allow).toEqual(ALLOW);
    expect(permissions.ask).toEqual(ASK);
  });

  test('no allow rule is broader than the spec', () => {
    const ghApi = [
      ...OWNERS.flatMap((o) => [`Bash(gh api repos/${o}/*)`, `Bash(gh api "repos/${o}/*)`]),
      'Bash(gh api search/*)', 'Bash(gh api -X GET *)',
    ];
    for (const rule of permissions.allow ?? []) {
      expect(['Bash(*)', 'Bash(gh *)', 'Bash(gh:*)', 'Bash(gh api *)', 'Bash(gh api:*)']).not.toContain(rule);
      if (rule.startsWith('Bash(gh api')) expect(ghApi).toContain(rule);
    }
    expect(permissions.deny ?? []).toEqual([]);
  });

  test('reads of guarded endpoints and routine PR writes run with no prompt', () => {
    const F = `repos/${O}/app`;
    for (const cmd of [
      `gh api repos/${O}/site/rulesets`,
      `gh api repos/${O}/editors/rulesets`,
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
      `gh api ${F}/pulls --input /tmp/scratchpad/pr.json --jq .number,.html_url`,
      `gh api ${F}/issues/61/comments --input /tmp/scratchpad/c.json`,
    ])
      expect([cmd, decide(cmd)]).toEqual([cmd, 'allow']);
  });

  test('deletes, repo settings, publishing and gate changes still ask', () => {
    const F = `repos/${O}/app`;
    const S = `repos/${O}/site`;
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

  test('a merge route through gh api does not ask: the hooks gate it', () => {
    expect(permissions.ask?.filter((r: string) => r.startsWith('Bash(gh api') && r.includes('merge'))).toEqual([]);
  });

  test('quoted org calls, searches and -X GET reads run with no prompt', () => {
    for (const cmd of [
      ...OWNERS.map((o) => `gh api "repos/${o}/app/pulls"`),
      `gh api "repos/${OWNERS.at(-1)}/site/pulls/3" --jq .head.sha`,
      `gh api search/issues?q=repo:${O}/app`,
      `gh api -X GET search/issues -f q=repo:${O}/app`,
      'gh api -X GET user/repos',
      'gh api -X GET orgs/x/repos -f per_page=100',
      `gh api -X GET repos/${O}/app/pulls -f state=open --jq .[].number`,
      `gh api repos/${O}/x/pulls -X POST -f title=t`,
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
      `gh api "repos/${O}/x/git/refs/heads/y" -X DELETE`,
      'gh api repos/someone-else/x/pulls -X POST -f title=t',
      'gh api search/../user',
      'gh api -X POST user/repos',
      'gh api user/repos -f name=x',
      'gh api graphql -f query=q',
    ])
      expect([cmd, decide(cmd)]).toEqual([cmd, 'ask']);
  });
});
