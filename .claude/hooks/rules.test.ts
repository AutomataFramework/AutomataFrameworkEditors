// The rule hooks in this folder, written from the rules in CLAUDE.md and `release` ("The hooks"). Each check gets one
// case it refuses and one it lets through, run against a throwaway git repo with a stand-in `gh`. After changing a
// hook, run them from the repo root: bun test ./.claude/hooks/
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, test } from 'vitest';

const HOOKS = import.meta.dirname;
// In a project the hooks sit in .claude/hooks/ and settings.json one folder up; in the kit's hooks/ folder, side by side.
const SETTINGS = existsSync(join(HOOKS, 'settings.json')) ? join(HOOKS, 'settings.json') : join(HOOKS, '..', 'settings.json');
const CLAUDE_MD = 'Every commit is authored by Ann <ann@example.com>. Pull requests end with "Requested by **Ann**".\n- Pull requests open: 3.\n- Flaky cap: 1.\n';
const LINK_LINE = '**[Play the test game for this pull request](https://pr-5.example.dev)** <!-- automata-preview-link -->';
const GOOD_BODY = `${LINK_LINE}\n\n## Lane\n2\n\n## Acceptance criteria\n- works\n\n## Reaches\n- the home screen\n\nRequested by **Ann**`;
const NO_LINK = GOOD_BODY.replace(`${LINK_LINE}\n\n`, '');
const FAKE_GH = `#!/usr/bin/env node
const answers = JSON.parse(process.env.FAKE_GH || '{}');
const args = process.argv.slice(2).join(' ');
const key = Object.keys(answers).find((k) => args.startsWith(k));
if (key === undefined) process.exit(1);
process.stdout.write(answers[key]);
`;

let root: string; let repo: string; let bin: string;
const sh = (cwd: string, cmd: string, ...args: string[]) => execFileSync(cmd, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const g = (...args: string[]) => sh(repo, 'git', ...args);
const write = (path: string, text: string) => { mkdirSync(join(repo, path, '..'), { recursive: true }); writeFileSync(join(repo, path), text); };
const commit = (path: string, text: string, message = 'Change\n\nChecked: none (test)') => { write(path, text); g('add', '-A'); g('commit', '-q', '-m', message); return g('rev-parse', 'HEAD'); };
const config = (changes: Record<string, object> = {}) => {
  const rules = JSON.parse(readFileSync(`${HOOKS}/rules.json`, 'utf8'));
  for (const key of Object.keys(rules)) if (rules[key].mode) rules[key].mode = 'enforce';
  rules.prFlow = { ...rules.prFlow, reviewers: ['ann'] };
  for (const [key, value] of Object.entries(changes)) rules[key] = { ...rules[key], ...value };
  write('.claude/hooks/rules.json', JSON.stringify(rules));
};

function hook(input: object, gh: Record<string, unknown> = {}, cwd = repo, env: Record<string, string> = {}, args: string[] = []) {
  const answers = Object.fromEntries(Object.entries(gh).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)]));
  const r = spawnSync('node', [join(repo, '.claude/hooks/rules.mjs'), ...args], {
    input: JSON.stringify({ cwd, ...input }), encoding: 'utf8',
    env: { ...process.env, CLAUDE_PROJECT_DIR: repo, PATH: `${bin}:${process.env.PATH}`, FAKE_GH: JSON.stringify(answers), ...env },
  });
  return { status: r.status, text: `${r.stdout}${r.stderr}` };
}
const bash = (command: string, gh: Record<string, unknown> = {}) => hook({ hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command } }, gh);
const refused = (r: { status: number | null }) => r.status === 2;
const AS_ANN = 'git -c user.name=Ann -c user.email=ann@example.com';
// The trusted reviewer the test config lists, as gh pr view and the REST API each show a comment's author.
const BY_ANN = { author: { login: 'ann' }, authorAssociation: 'MEMBER' };
const BY_ANN_REST = { user: { login: 'ann' }, author_association: 'MEMBER' };

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'kit-hooks-'));
  repo = join(root, 'repo'); bin = join(root, 'bin');
  mkdirSync(repo); mkdirSync(bin);
  writeFileSync(join(bin, 'gh'), FAKE_GH, { mode: 0o755 });
  sh(root, 'git', 'init', '-q', '--bare', '-b', 'main', join(root, 'o', 'r.git'));
  g('init', '-q', '-b', 'main');
  g('config', 'user.name', 'Ann'); g('config', 'user.email', 'ann@example.com');
  g('remote', 'add', 'origin', join(root, 'o', 'r.git'));
  for (const f of ['rules.mjs', 'launch.mjs', 'check.mjs']) { mkdirSync(join(repo, '.claude/hooks'), { recursive: true }); copyFileSync(`${HOOKS}/${f}`, join(repo, '.claude/hooks', f)); }
  copyFileSync(SETTINGS, join(repo, '.claude/settings.json'));
  write('CLAUDE.md', CLAUDE_MD);
  config();
  commit('README.md', 'hi\n');
  g('push', '-q', 'origin', 'main');
  g('checkout', '-q', '-b', 'feature');
});

describe('commits', () => {
  test('identity: the author and committer are the one CLAUDE.md names', () => {
    expect(refused(bash('git -c user.email=bob@example.com commit -m "x\n\nChecked: lint"'))).toBe(true);
    expect(refused(bash(`${AS_ANN} commit -m "x\n\nChecked: lint"`))).toBe(false);
  });
  test('attribution: no Claude co-author line', () => {
    expect(refused(bash(`${AS_ANN} commit -m "x\n\nChecked: lint\nCo-Authored-By: Claude <noreply@anthropic.com>"`))).toBe(true);
  });
  test('checked: every commit carries a Checked: line, also through a heredoc', () => {
    expect(refused(bash(`${AS_ANN} commit -m "x"`))).toBe(true);
    expect(refused(bash(`${AS_ANN} commit -m "$(cat <<'EOF'\nx\n\nChecked: unit tests\nEOF\n)"`))).toBe(false);
    expect(refused(bash(`${AS_ANN} commit -F - <<'EOF'\nx\n\nChecked: none (docs)\nEOF`))).toBe(false);
  });
  test('bypassFlags: no --no-verify', () => {
    expect(refused(bash(`${AS_ANN} commit --no-verify -m "x\n\nChecked: lint"`))).toBe(true);
  });
  test('bypassFlags: -n counts inside a group, before a letter that takes the rest of the word', () => {
    expect(refused(bash(`${AS_ANN} commit -anm "x\n\nChecked: lint"`))).toBe(true);
    expect(refused(bash(`${AS_ANN} commit -na -m "x\n\nChecked: lint"`))).toBe(true);
    expect(refused(bash(`${AS_ANN} commit -am "x\n\nChecked: lint"`))).toBe(false);
    expect(refused(bash(`${AS_ANN} commit -Sn -m "x\n\nChecked: lint"`))).toBe(false); // n is the key id
    // Review 1, nit 2: a message word that starts with -n is a value, not an option.
    expect(refused(bash(`${AS_ANN} commit -m "Subject" -m "- did one thing\n\nChecked: lint"`))).toBe(false);
    expect(refused(bash(`${AS_ANN} commit -m "- one\n\nChecked: lint"`))).toBe(false);
    expect(refused(bash(`${AS_ANN} commit -m "-n is a word\n\nChecked: lint"`))).toBe(false);
  });
  test('git long options: a unique prefix is the whole option, as git takes it', () => {
    expect(refused(bash(`${AS_ANN} commit --no-veri -m "x\n\nChecked: lint"`))).toBe(true);
    expect(refused(bash(`${AS_ANN} commit --auth="Bob <bob@example.com>" -m "x\n\nChecked: lint"`))).toBe(true);
    // Review 1, finding 1: -S (and pull's -r and -j) take only an attached value, so --squa after -Sm is an option.
    for (const cmd of ['git push --mirr origin', 'git push --force-w origin feature', 'git merge --squa main', 'git pull --squ origin main',
      'git merge -Sm --squa main', 'git merge -Ss --squa main', 'git pull -Ss --squ origin main', 'git pull -os --squ origin main'])
      expect([cmd, refused(bash(cmd))]).toEqual([cmd, true]);
    for (const cmd of ['git push origin feature', 'git merge --no-ff main', `${AS_ANN} commit -m "--auth is a word\n\nChecked: lint"`, `${AS_ANN} commit -m "--auth=x\n\nChecked: lint"`,`${AS_ANN} commit --mess="x\n\nChecked: lint"`,
      'git merge -m --squa main', 'git pull -o --squ origin main'])
      expect([cmd, refused(bash(cmd))]).toEqual([cmd, false]);
  });
  test('liveState: the live file keeps its four lines', () => {
    write('docs/superpowers/live/feature.md', 'Task: x\nLast commit: abc\n');
    expect(refused(bash(`${AS_ANN} commit -m "x\n\nChecked: lint"`))).toBe(true);
    write('docs/superpowers/live/feature.md', 'Task: x\nLast commit: abc\nNext step: y\nOpen decisions: none\n');
    expect(refused(bash(`${AS_ANN} commit -m "x\n\nChecked: lint"`))).toBe(false);
  });
  test('flakyCap: more open flakes than the cap pauses feature work, not flake fixes', () => {
    write('docs/superpowers/flaky/a.md', 'Cause: race\n'); write('docs/superpowers/flaky/b.md', 'Cause: state\n');
    g('add', 'docs'); g('commit', '-q', '-m', 'flakes');
    write('src/x.ts', 'x'); g('add', 'src');
    expect(refused(bash(`${AS_ANN} commit -m "x\n\nChecked: lint"`))).toBe(true);
    write('docs/superpowers/flaky/b.md', 'Cause: state\nClosed: fixed in abc\n'); g('add', 'docs');
    expect(refused(bash(`${AS_ANN} commit -m "x\n\nChecked: lint"`))).toBe(false);
  });
  test('flakyCap: a Closed: line written as a list item closes the record too; a mention mid-line does not', () => {
    write('docs/superpowers/flaky/a.md', 'Cause: race\n'); write('docs/superpowers/flaky/b.md', 'Cause: state\nthen a `Closed:` line names the run\n');
    g('add', 'docs'); g('commit', '-q', '-m', 'flakes');
    write('src/x.ts', 'x'); g('add', 'src');
    expect(refused(bash(`${AS_ANN} commit -m "x\n\nChecked: lint"`))).toBe(true);
    for (const closed of ['Closed: fixed in abc', '- Closed: fixed in abc', '* Closed: fixed in abc', '  - Closed: fixed in abc']) {
      write('docs/superpowers/flaky/b.md', `Cause: state\n${closed}\n`);
      expect([closed, refused(bash(`${AS_ANN} commit -m "x\n\nChecked: lint"`))]).toEqual([closed, false]);
    }
  });
  test('observe: a check in observe lets the call through and the next PostToolUse shows it', () => {
    config({ checked: { mode: 'observe' } });
    expect(refused(bash(`${AS_ANN} commit -m "x"`))).toBe(false);
    const after = hook({ hook_event_name: 'PostToolUse', tool_name: 'Bash', tool_input: { command: 'true' } });
    expect(after.text).toContain('Observe (not blocking yet)');
    expect(after.text).toContain('Checked: line');
  });
});

describe('pushes', () => {
  test('forcePush: never force-push', () => {
    expect(refused(bash('git push -f origin feature'))).toBe(true);
    expect(refused(bash('git push origin +feature'))).toBe(true);
    expect(refused(bash('git push -u origin feature'))).toBe(false);
  });
  test('defaultBranchPush: never push to main', () => {
    expect(refused(bash('git push origin HEAD:main'))).toBe(true);
    g('checkout', '-q', 'main');
    expect(refused(bash('git push'))).toBe(true);
  });
  test('a command in another repo is left to that repo\'s hooks', () => {
    const other = join(root, 'other'); mkdirSync(other); sh(other, 'git', 'init', '-q');
    expect(refused(bash(`cd ${other} && git push -f origin x`))).toBe(false);
  });
});

describe('pull requests', () => {
  const create = (flags: string, body = GOOD_BODY, open = 0) =>
    bash(`gh pr create ${flags} --body-file - <<'EOF'\n${body}\nEOF`, { 'pr list': Array.from({ length: open }, (_, n) => ({ number: n })) });
  test('prBody: Lane, Acceptance criteria, Reaches and the last line', () => {
    expect(refused(create('--draft'))).toBe(false);
    expect(refused(create('--draft', GOOD_BODY.replace('## Reaches', '## Notes')))).toBe(true);
    expect(refused(create('--draft', `${GOOD_BODY}\n🤖 Generated with Claude Code`))).toBe(true);
  });
  test('drafts: every pull request opens as a draft, except lane 1 on a private repo', () => {
    expect(refused(create(''))).toBe(true);
    const lane1 = GOOD_BODY.replace('## Lane\n2', '## Lane\n1');
    expect(refused(bash(`gh pr create --body-file - <<'EOF'\n${lane1}\nEOF`, { 'pr list': [], 'repo view': 'false' }))).toBe(true);
    expect(refused(bash(`gh pr create --body-file - <<'EOF'\n${lane1}\nEOF`, { 'pr list': [], 'repo view': 'true' }))).toBe(false);
  });
  test('openPrs: no new pull request at the limit', () => {
    expect(refused(create('--draft', GOOD_BODY, 3))).toBe(true);
    expect(refused(create('--draft', GOOD_BODY, 2))).toBe(false);
  });
  test('gh api: opening a pull request with POST .../pulls meets the same checks as gh pr create', () => {
    // gh pr create needs GraphQL, which some hosts refuse, so the REST route is the only way to open one there.
    const open = (args: string, n = 0) => bash(`gh api repos/o/r/pulls -f title=x -f head=feature -f base=main ${args}`, { 'pr list': Array.from({ length: n }, (_, k) => ({ number: k })) });
    write('good.md', GOOD_BODY);
    write('bad.md', GOOD_BODY.replace('## Reaches', '## Notes'));
    write('claude.md', `${GOOD_BODY}\n🤖 Generated with Claude Code`);
    expect(refused(open('-F draft=true -F body=@good.md'))).toBe(false);
    expect(refused(open('-X POST -F draft=true -F body=@good.md'))).toBe(false);
    expect(refused(open(`-F draft=true -F body=@- <<'EOF'\n${GOOD_BODY}\nEOF`))).toBe(false);
    expect(refused(open(`-F draft=true -f body='${GOOD_BODY}'`))).toBe(false);
    expect(refused(bash(`cd / && gh api repos/o/r/pulls -F draft=true -F body=@${join(repo, 'bad.md')}`, { 'pr list': [] }))).toBe(true);
    // prBody
    expect(refused(open('-F draft=true -F body=@bad.md'))).toBe(true);
    expect(refused(open('-F draft=true -F body=@claude.md'))).toBe(true);
    expect(refused(open('-F draft=true -F body=@missing.md'))).toBe(true);
    expect(refused(open('-F draft=true'))).toBe(true);
    expect(refused(open('-F draft=true -F body="$BODY"'))).toBe(true);
    expect(refused(bash(`gh api repos/o/r/pulls -F draft=true --input pr.json`, { 'pr list': [] }))).toBe(true);
    // drafts: draft must be the JSON true that -F sends
    expect(refused(open('-F body=@good.md'))).toBe(true);
    expect(refused(open('-f draft=true -F body=@good.md'))).toBe(true);
    expect(refused(open('-F draft=false -F body=@good.md'))).toBe(true);
    // openPrs
    expect(refused(open('-F draft=true -F body=@good.md', 3))).toBe(true);
    expect(refused(open('-F draft=true -F body=@good.md', 2))).toBe(false);
    // Every other write to pulls, merges or refs still goes through gh pr and git push.
    expect(refused(bash('gh api -X PATCH repos/o/r/pulls/5 -f state=closed'))).toBe(true);
    expect(refused(bash('gh api -X POST repos/o/r/merges -f base=main -f head=feature'))).toBe(true);
    expect(refused(bash('gh api -X POST repos/o/r/git/refs -f ref=refs/heads/x -f sha=abc'))).toBe(true);
    expect(refused(bash('gh api -X DELETE repos/o/r/pulls -F draft=true -F body=@good.md'))).toBe(true);
    // Implementation audit 1, finding 1: issue takes the body from an issue, so only the create fields go through.
    expect(refused(open('-F issue=5 -F draft=true -F body=@good.md'))).toBe(true);
    expect(refused(open('-F maintainer_can_modify=true -F draft=true -F body=@good.md'))).toBe(false);
    // Finding 2: a method the hooks cannot read is refused, from any folder.
    expect(refused(bash('cd / && M=POST && gh api -X "$M" repos/o/r/pulls -f title=x -f body=bad', { 'pr list': [] }))).toBe(true);
    expect(refused(bash('M=POST && gh api -X "$M" repos/o/r/pulls -F draft=true -F body=@good.md', { 'pr list': [] }))).toBe(true);
    // Finding 3: a placeholder the hooks cannot fill, outside a git folder, is refused for a create.
    expect(refused(bash("export GH_REPO=o/r && cd / && gh api 'repos/{owner}/{repo}/pulls' -f title=x -f body=bad", { 'pr list': [] }))).toBe(true);
    // Finding 4: body or draft given twice is refused.
    expect(refused(open(`-F draft=true -F body=@bad.md -f body='${GOOD_BODY}'`))).toBe(true);
    expect(refused(open('-F draft=true -F draft=true -F body=@good.md'))).toBe(true);
  });
  test('mergeMethod: a merge commit, never a squash, and no merging around gh pr', () => {
    expect(refused(bash('gh pr merge 5 --squash'))).toBe(true);
    expect(refused(bash('gh api -X PUT repos/o/r/pulls/5/merge'))).toBe(true);
    expect(refused(bash(`gh api graphql -f query='mutation { mergePullRequest(input:{pullRequestId:"X"}) { clientMutationId } }'`))).toBe(true);
    expect(refused(bash(`gh api graphql -f query='query { viewer { login } }'`))).toBe(false);
    expect(refused(hook({ hook_event_name: 'PreToolUse', tool_name: 'mcp__github__merge_pull_request', tool_input: { owner: 'o', repo: 'r', pullNumber: 5, merge_method: 'squash' } }, {}))).toBe(true);
  });
  test('gh api: what the hooks cannot read, they refuse', () => {
    const MERGE = 'mutation { mergePullRequest(input:{pullRequestId:"X"}) { clientMutationId } }';
    const READ = 'query { viewer { login } }';
    write('merge.graphql', MERGE); write('read.graphql', READ);
    expect(refused(bash(`Q='${MERGE}'; gh api graphql -f query="$Q"`))).toBe(true);
    expect(refused(bash('gh api graphql -f query="$(cat merge.graphql)"'))).toBe(true);
    expect(refused(bash('gh api graphql -f query="`cat merge.graphql`"'))).toBe(true);
    expect(refused(bash('gh api graphql -F query=@merge.graphql'))).toBe(true);
    expect(refused(bash('gh api graphql -F query=@missing.graphql'))).toBe(true);
    expect(refused(bash(`gh api graphql --input - <<'EOF'\n${JSON.stringify({ query: MERGE })}\nEOF`))).toBe(true);
    expect(refused(bash('gh api graphql $ARGS'))).toBe(true);
    expect(refused(bash(`gh api -f query='${MERGE}' graphql`))).toBe(true);
    expect(refused(bash('gh api -X PUT "$URL"'))).toBe(true);
    expect(refused(bash('gh api "$URL" -f a=b'))).toBe(true);
    // stdin from a pipe or a redirect is not a heredoc the hooks can read.
    write('merge.json', JSON.stringify({ query: MERGE }));
    expect(refused(bash('cat merge.json | gh api graphql --input -'))).toBe(true);
    expect(refused(bash('gh api graphql --input - < merge.json'))).toBe(true);
    expect(refused(bash(`printf '%s' "$Q" | gh api graphql -F query=@-`))).toBe(true);
    // --input is JSON: GitHub reads \u escapes as letters, so the hooks do too.
    const escaped = JSON.stringify({ query: MERGE }).replace('mergePullRequest', '\\u006dergePullRequest');
    expect(refused(bash(`gh api graphql --input - <<'EOF'\n${escaped}\nEOF`))).toBe(true);
    expect(refused(bash(`gh api graphql --input - <<'EOF'\nnot json\nEOF`))).toBe(true);
    expect(refused(bash('gh api graphql -F query=@read.graphql'))).toBe(false);
    expect(refused(bash(`gh api graphql --input - <<'EOF'\n${JSON.stringify({ query: READ })}\nEOF`))).toBe(false);
    expect(refused(bash(`gh api graphql -f query='query($o: String!) { repositoryOwner(login: $o) { id } }' -F o="$OWNER"`))).toBe(false);
    expect(refused(bash('gh api "$URL"'))).toBe(false);
    expect(refused(bash('gh api -X POST repos/o/r/issues/5/comments -f body="$TEXT"'))).toBe(false);
  });
  test('the GitHub tools get the same checks: a draft on create, a PASS before ready', () => {
    const mcp = (name: string, input: object, gh: Record<string, unknown> = {}) => hook({ hook_event_name: 'PreToolUse', tool_name: `mcp__github__${name}`, tool_input: { owner: 'o', repo: 'r', ...input } }, gh);
    expect(refused(mcp('create_pull_request', { body: GOOD_BODY, draft: false }, { 'pr list': [], 'repo view': 'false' }))).toBe(true);
    expect(refused(mcp('create_pull_request', { body: GOOD_BODY, draft: true }, { 'pr list': [] }))).toBe(false);
    const head = commit('src/a.ts', 'a');
    const view = (comments: string[]) => ({ 'pr view': { number: 5, headRefName: 'feature', headRefOid: head, body: GOOD_BODY, reviews: [], files: [], comments: comments.map((body) => ({ body, createdAt: '2026-01-01T00:00:00Z', ...BY_ANN })) } });
    expect(refused(mcp('update_pull_request', { pullNumber: 5, draft: false }, view([])))).toBe(true);
    expect(refused(mcp('update_pull_request', { pullNumber: 5, draft: false }, view([`${head.slice(0, 7)} PASS`])))).toBe(false);
  });
  test('bypassFlags: no --admin merge', () => {
    expect(refused(bash('gh pr merge 5 --merge --admin'))).toBe(true);
  });
});

describe('ready and merge', () => {
  const view = (head: string, comments: string[], extra: object = {}) => ({
    'pr view': { number: 5, headRefName: 'feature', headRefOid: head, body: GOOD_BODY, reviews: [], files: [],
      comments: comments.map((body, n) => ({ body, createdAt: `2026-01-0${n + 1}T00:00:00Z`, ...BY_ANN })), ...extra },
  });
  test('prBody: a session edits the title and body of its own pull request over gh api, and nothing else', () => {
    write('good.md', GOOD_BODY); write('bad.md', 'no sections\n\nRequested by **Ann**');
    const pr = (ref: string, repo = 'o/r', state = 'open') => ({ 'api repos/o/r/pulls/5': { number: 5, state, head: { ref, repo: { full_name: repo } } } });
    const mine = pr('feature');
    const theirs = pr('other');
    const edit = (fields: string, gh: object = mine) => refused(bash(`gh api -X PATCH repos/o/r/pulls/5 ${fields}`, gh));
    expect(edit('-F body=@good.md')).toBe(false);
    expect(edit('-f title="New title"')).toBe(false);
    expect(edit(`-f title=x -f body='${GOOD_BODY}'`)).toBe(false);
    expect(refused(bash('cd / && gh api -X PATCH repos/o/r/pulls/5 -F body=@' + join(repo, 'good.md'), mine))).toBe(false);
    // The new body meets the create checks.
    expect(edit('-F body=@bad.md')).toBe(true);
    expect(edit(`-f body='${GOOD_BODY}\n\nGenerated with Claude Code'`)).toBe(true);
    expect(edit('-f body="$BODY"')).toBe(true);
    // Only this folder's own pull request, read from GitHub.
    expect(edit('-F body=@good.md', theirs)).toBe(true);
    expect(edit('-F body=@good.md', {})).toBe(true);
    // Review 2's nit: a fork's branch of the same name, and a closed pull request whose branch name came back.
    expect(edit('-F body=@good.md', pr('feature', 'stranger/r'))).toBe(true);
    expect(edit('-F body=@good.md', pr('feature', 'o/r', 'closed'))).toBe(true);
    // Only title and body: closing, retargeting or anything else still goes through gh pr.
    expect(edit('-f state=closed')).toBe(true);
    expect(edit('-f title=x -f base=other')).toBe(true);
    expect(edit('')).toBe(true);
    expect(edit('-F body=@good.md -F body=@bad.md')).toBe(true);
    expect(edit('-F body=@good.md --input pr.json')).toBe(true);
    expect(refused(bash("gh api -X PATCH 'repos/o/r/pulls/5?state=closed' -F body=@good.md", mine))).toBe(true);
    expect(refused(bash('M=PATCH && gh api -X "$M" repos/o/r/pulls/5 -F body=@good.md', mine))).toBe(true);
    expect(refused(bash('gh api -X PUT repos/o/r/pulls/5 -F body=@good.md', mine))).toBe(true);
  });
  test('prFlow: lane 2 needs the newest verdict on the head to be a PASS', () => {
    const a = commit('src/a.ts', 'a');
    expect(refused(bash('gh pr ready 5', view(a, [`**${a.slice(0, 7)} PASS**`])))).toBe(false);
    expect(refused(bash('gh pr ready 5', view(a, [`${a.slice(0, 7)} PASS`, `${a.slice(0, 7)} FAIL: 1 important`])))).toBe(true);
    expect(refused(bash('gh pr ready 5', view(a, ['Looks good, PASS'])))).toBe(true);
  });
  test('gh api merges and mark-ready meet the same checks as gh pr, with this repo\'s real modes', () => {
    const rules = JSON.parse(readFileSync(`${HOOKS}/rules.json`, 'utf8'));
    write('.claude/hooks/rules.json', JSON.stringify({ ...rules, prFlow: { ...rules.prFlow, reviewers: ['ann'] } }));
    const a = commit('src/a.ts', 'a');
    const pass = view(a, [`${a.slice(0, 7)} PASS`]); const none = view(a, []);
    for (const name of ['mergePullRequest', 'enablePullRequestAutoMerge', 'markPullRequestReadyForReview'])
      expect(refused(bash(`gh api graphql -f query='mutation { ${name}(input:{pullRequestId:"X"}) { clientMutationId } }'`, pass))).toBe(true);
    expect(refused(bash('gh api graphql -f query="$Q"', pass))).toBe(true);
    for (const path of ['merge', 'ccr/auto_merge']) {
      const put = (fields: string, gh: object) => refused(bash(`gh api -X PUT repos/o/r/pulls/5/${path} ${fields}`, gh));
      expect(put('-f merge_method=merge', none)).toBe(true);
      expect(put('-f merge_method=merge', pass)).toBe(false);
      expect(put('-f merge_method=squash', pass)).toBe(true);
      expect(put('', pass)).toBe(true);
      expect(put('-f merge_method="$M"', pass)).toBe(true);
    }
    expect(refused(bash('gh api -X POST repos/o/r/pulls/5/ccr/ready_for_review', none))).toBe(true);
    expect(refused(bash('gh api -X POST repos/o/r/pulls/5/ccr/ready_for_review', pass))).toBe(false);
    expect(refused(bash('U=repos/o/r/pulls/5/merge; gh api -X PUT "$U" -f merge_method=merge', pass))).toBe(true);
  });
  test('gh api: other spellings of the same route, stray variables, other folders and stdin meet the same checks', () => {
    const rules = JSON.parse(readFileSync(`${HOOKS}/rules.json`, 'utf8'));
    write('.claude/hooks/rules.json', JSON.stringify({ ...rules, prFlow: { ...rules.prFlow, reviewers: ['ann'] } }));
    const a = commit('src/a.ts', 'a');
    const pass = view(a, [`${a.slice(0, 7)} PASS`]); const none = view(a, []);
    const MERGE = 'mutation { mergePullRequest(input:{pullRequestId:"X"}) { clientMutationId } }';
    // Implementation audit 1, finding 1: a query string, a full URL, doubled slashes and %xx are the same route.
    for (const e of ["'repos/o/r/pulls/5/merge?x=1'", 'https://api.github.com/repos/o/r/pulls/5/merge', 'repos/o/r//pulls/5/merge', '/repos/o/r/pulls/5/%6derge', "'repos/o/r/pulls/5/ccr/auto_merge?x'"]) {
      expect(refused(bash(`gh api -X PUT ${e} -f merge_method=merge`, none))).toBe(true);
      expect(refused(bash(`gh api -X PUT ${e} -f merge_method=squash`, pass))).toBe(true);
    }
    expect(refused(bash("gh api -X POST 'repos/o/r/pulls/5/ccr/ready_for_review?x'", none))).toBe(true);
    for (const e of ["'graphql?x=1'", 'graphql/', "'https://api.github.com/graphql?x'"])
      expect(refused(bash(`gh api ${e} -f query='${MERGE}'`, pass))).toBe(true);
    // Finding 2: a variable that the shell splits into words can hold the method and fields.
    expect(refused(bash('gh api repos/o/r/pulls/5/merge $ARGS', pass))).toBe(true);
    expect(refused(bash('gh api repos/o/r/pulls/5/merge $(cat args.txt)', pass))).toBe(true);
    expect(refused(bash('gh api $URL', pass))).toBe(true);
    expect(refused(bash('gh api "$E" $ARGS', pass))).toBe(true);
    expect(refused(bash(`gh api graphql -f{query,x}='${MERGE}'`, pass))).toBe(true);
    // Finding 3: gh api names its repository in the endpoint, so the folder it runs from does not matter.
    expect(refused(bash('cd / && gh api -X PUT repos/o/r/pulls/5/merge -f merge_method=squash', pass))).toBe(true);
    expect(refused(bash('cd / && gh api -X PUT repos/o/r/pulls/5/merge -f merge_method=merge', none))).toBe(true);
    expect(refused(bash(`cd / && gh api graphql -f query='${MERGE}'`, pass))).toBe(true);
    expect(refused(bash('cd / && gh api -X PUT "$U" -f merge_method=merge', pass))).toBe(true);
    expect(refused(bash('cd / && gh api -X PUT repos/other/repo/pulls/5/merge -f merge_method=squash', pass))).toBe(false);
    // Finding 4: with --input the fields go to the query string and the body carries the method.
    write('squash.json', '{"merge_method":"squash"}');
    expect(refused(bash('gh api -X PUT repos/o/r/pulls/5/merge -f merge_method=merge --input squash.json', pass))).toBe(true);
    // Finding 5: a later < file, a here-string or a heredoc on another descriptor is not the heredoc's stdin.
    write('merge.json', JSON.stringify({ query: MERGE }));
    const READ = JSON.stringify({ query: 'query { viewer { login } }' });
    expect(refused(bash(`gh api graphql --input - <<'EOF' < merge.json\n${READ}\nEOF`, pass))).toBe(true);
    expect(refused(bash(`gh api graphql --input - 3<<'EOF'\n${READ}\nEOF`, pass))).toBe(true);
    expect(refused(bash(`gh api graphql --input - <<< '${READ}'`, pass))).toBe(true);
    expect(refused(bash(`gh api graphql --input - <<'EOF'\n${READ}\nEOF`, pass))).toBe(false);
    // Implementation audit 2: {owner}, {repo}, :owner and :repo are filled as gh fills them, then must name this repo.
    expect(refused(bash('gh api -X PUT repos/:owner/:repo/pulls/5/merge -f merge_method=squash', pass))).toBe(true);
    expect(refused(bash('gh api -X PUT repos/{owner}/{repo}/pulls/5/merge -f merge_method=merge', none))).toBe(true);
    expect(refused(bash('gh api -X PUT repos/{owner}/{repo}/pulls/5/merge -f merge_method=merge', pass))).toBe(false);
    expect(refused(bash('cd / && gh api -X PUT repos/{owner}/{repo}/pulls/5/merge -f merge_method=squash', pass))).toBe(true);
    expect(refused(bash('GH_REPO=o/r gh api -X PUT repos/{owner}/{repo}/pulls/5/merge -f merge_method=squash', pass))).toBe(true);
    // Another repo of the same owner is handed to that repo's hooks; with no copy of it next to this one, refused.
    expect(refused(bash('GH_REPO=o/other gh api -X PUT repos/{owner}/{repo}/pulls/5/merge -f merge_method=squash', pass))).toBe(true);
    expect(refused(bash('gh api -X PUT repos/{owner}/other/pulls/5/merge -f merge_method=squash', pass))).toBe(true);
    expect(refused(bash('GH_REPO=x/other gh api -X PUT repos/{owner}/{repo}/pulls/5/merge -f merge_method=squash', pass))).toBe(false);
    expect(refused(bash("gh api -X PUT 'repos/o/r/pulls/5/merge?merge_method=squash' -f merge_method=merge", pass))).toBe(true);
    // Turning auto-merge off is not a merge.
    expect(refused(bash('gh api -X DELETE repos/o/r/pulls/5/ccr/auto_merge', none))).toBe(false);
    // Plain reads and quoted variables stay fine.
    expect(refused(bash('gh api "$URL"', none))).toBe(false);
    expect(refused(bash('gh api repos/o/r/pulls/5', none))).toBe(false);
  });
  test('grouped short flags are read as gh reads them (pflag): bools, then one flag whose value is the rest', () => {
    const rules = JSON.parse(readFileSync(`${HOOKS}/rules.json`, 'utf8'));
    write('.claude/hooks/rules.json', JSON.stringify({ ...rules, prFlow: { ...rules.prFlow, reviewers: ['ann'] } }));
    const a = commit('src/a.ts', 'a');
    const pass = view(a, [`${a.slice(0, 7)} PASS`]); const none = view(a, []);
    const pr7 = { 'pr view': { ...pass['pr view'], number: 7 } };
    // AC1: a method or field in a group is the method or field gh sends.
    expect(refused(bash('gh api -X GET repos/o/r/pulls/5/merge -iXPUT -f merge_method=squash', pass))).toBe(true);
    expect(refused(bash('gh api repos/o/r/pulls/5/merge -X GET -iX PUT -f merge_method=squash', pass))).toBe(true);
    expect(refused(bash('gh api repos/o/r/pulls/5/merge -X GET -X=PUT -f merge_method=squash', pass))).toBe(true);
    expect(refused(bash('gh api -XPUT repos/o/r/pulls/5/merge -ifmerge_method=squash', pass))).toBe(true);
    expect(refused(bash('gh api -X GET repos/o/r/pulls/5/ccr/auto_merge -iXPUT -f merge_method=merge', none))).toBe(true);
    expect(refused(bash('gh api -X GET repos/o/r/pulls/5/merge -XGET -iXPUT -f merge_method=squash', pass))).toBe(true);
    expect(refused(bash('gh api -X GET repos/o/r/pulls/5/ccr/ready_for_review -iXPOST', none))).toBe(true);
    // Plan audit 1, F3: the word a value flag takes is its value, never flags.
    expect(refused(bash('gh api repos/o/r/pulls/5/merge -X PUT -f merge_method=squash --jq -iXGET', pass))).toBe(true);
    expect(refused(bash('gh api repos/o/r/pulls/5/merge -XPUT -f merge_method=squash -q -iXGET', pass))).toBe(true);
    expect(refused(bash('gh api repos/o/r/pulls/5 -X GET -q -iXPUT', none))).toBe(false);
    // AC2: a group gh would not take is refused; plain groups stay fine.
    expect(refused(bash('gh api repos/o/r/pulls/5/merge -iZXPUT -f merge_method=merge', pass))).toBe(true);
    expect(refused(bash('gh api repos/o/r/pulls/5/merge -i=true -X PUT -f merge_method=merge', pass))).toBe(true);
    expect(refused(bash('gh api -iXPUT repos/o/r/pulls/5/merge -f merge_method=merge', pass))).toBe(false);
    expect(refused(bash('gh api repos/o/r/pulls/5/merge -iXPUT -XGET -f merge_method=squash', pass))).toBe(false);
    expect(refused(bash('gh api repos/o/r/pulls/5 -iq .title', none))).toBe(false);
    expect(refused(bash('gh api -X GET search/issues -if q=x', none))).toBe(false);
    // AC3: a sibling's merge route in a group is gated there; with no copy of it next to this repo, refused.
    const missing = bash('gh api -X GET repos/o/missing/pulls/1/merge -iXPUT -f merge_method=merge', pass);
    expect([refused(missing), missing.text.includes('o/missing')]).toEqual([true, true]);
    // AC4: gh pr merge and ready: a repo or a method hidden in a group.
    for (const cmd of ['gh pr merge 7 --merge -dRo/missing', 'gh pr merge 7 -mdRo/missing', 'gh pr merge 7 --merge -dR o/missing']) {
      const r = bash(cmd, pr7);
      expect([cmd, refused(r), r.text.includes('o/missing')]).toEqual([cmd, true, true]);
    }
    for (const cmd of ['gh pr merge 5 --merge=false -s=true', 'gh pr merge 5 -ds=true', 'gh pr merge 5 --merge --squash=false', 'gh pr merge 5 -mZ'])
      expect([cmd, refused(bash(cmd, pass))]).toEqual([cmd, true]);
    for (const cmd of ['gh pr merge 5 -dm', 'gh pr merge 5 -m -tTitle', 'gh pr merge 5 --merge -Ro/r'])
      expect([cmd, refused(bash(cmd, pass))]).toEqual([cmd, false]);
    // AC4a (plan audit 1, F1, F2): flags before the subcommand, and long bools given a value.
    for (const cmd of ['gh pr -dm merge 5', 'gh pr --squash=true merge 5', 'gh pr -s=true merge 5', 'gh pr -h=false ready 5', 'gh pr merge 5 --squash --disable-auto=false', 'gh pr ready 5 --undo=false'])
      expect([cmd, refused(bash(cmd, none))]).toEqual([cmd, true]);
    expect(refused(bash('gh pr -dRo/missing merge 7 --merge', pr7))).toBe(true);
    for (const cmd of ['gh pr -R o/r merge 5 --merge', 'gh pr --repo=o/r ready 5'])
      expect([cmd, refused(bash(cmd, pass))]).toEqual([cmd, false]);
  });
  test('review 1: a flag before api or pr, and the word a gh pr flag takes, are read as gh reads them', () => {
    const rules = JSON.parse(readFileSync(`${HOOKS}/rules.json`, 'utf8'));
    write('.claude/hooks/rules.json', JSON.stringify({ ...rules, prFlow: { ...rules.prFlow, reviewers: ['ann'] } }));
    const a = commit('src/a.ts', 'a');
    const pass = view(a, [`${a.slice(0, 7)} PASS`]); const none = view(a, []);
    const pr7 = { 'pr view': { ...pass['pr view'], number: 7 } };
    // Finding 3: cobra hands a flag written before api or pr to it, so the hooks cannot read it.
    for (const cmd of ['gh -XPUT api repos/o/r/pulls/5/merge -f merge_method=squash', 'gh -X PUT api repos/o/r/pulls/5/merge -f merge_method=squash',
      'gh -sd pr merge 5', 'gh --squash=true pr merge 5'])
      expect([cmd, refused(bash(cmd, pass))]).toEqual([cmd, true]);
    expect(refused(bash('gh --version'))).toBe(false);
    // Finding 4: the word -t, --subject or another value flag takes is a title, never a flag or the repository.
    expect(refused(bash('gh pr merge 5 --squash -t --disable-auto', pass))).toBe(true);
    expect(refused(bash('gh pr merge 5 --merge --subject --disable-auto', none))).toBe(true);
    const sib = bash('gh pr merge 7 --merge -R o/missing -t --repo=o/r', pr7);
    expect([refused(sib), sib.text.includes('o/missing')]).toEqual([true, true]);
    for (const cmd of ['gh pr merge 5 --merge -t --squash', 'gh pr merge 5 --merge -b -s', 'gh pr merge 5 -mt--admin'])
      expect([cmd, refused(bash(cmd, pass))]).toEqual([cmd, false]);
  });
  test('prFlow: a PASS carries through notes-only commits and clean merges of main, not code', () => {
    const a = commit('src/a.ts', 'a');
    const notes = commit('docs/superpowers/progress.md', 'p');
    expect(refused(bash('gh pr ready 5', view(notes, [`${a.slice(0, 7)} PASS`])))).toBe(false);
    g('checkout', '-q', 'main'); commit('main.txt', 'm'); g('push', '-q', 'origin', 'main'); g('checkout', '-q', 'feature');
    g('merge', '-q', '--no-edit', 'main');
    expect(refused(bash('gh pr ready 5', view(g('rev-parse', 'HEAD'), [`${a.slice(0, 7)} PASS`])))).toBe(false);
    const code = commit('src/b.ts', 'b');
    expect(refused(bash('gh pr ready 5', view(code, [`${a.slice(0, 7)} PASS`])))).toBe(true);
  });
  test('liveState: the live file is gone before the review', () => {
    const head = commit('docs/superpowers/live/feature.md', 'Task: x\nLast commit: a\nNext step: b\nOpen decisions: none\n');
    expect(refused(bash('gh pr ready 5', view(head, [`${head.slice(0, 7)} PASS`])))).toBe(true);
  });
  test('pictures: a merge that changes pictures needs their approval in history.md on main', () => {
    const head = commit('tests/golden/home.png', 'png');
    const files = { files: [{ path: 'tests/golden/home.png' }] };
    expect(refused(bash('gh pr merge 5 --merge', view(head, [`${head.slice(0, 7)} PASS`], files)))).toBe(true);
    g('checkout', '-q', 'main');
    commit('docs/superpowers/history.md', `## Approved screens\n- Home, #5 at ${head.slice(0, 7)}\n`);
    g('push', '-q', 'origin', 'main'); g('checkout', '-q', 'feature');
    expect(refused(bash('gh pr merge 5 --merge', view(head, [`${head.slice(0, 7)} PASS`], files)))).toBe(false);
  });
  test('previewLink: ready and merge need the preview link line in the body; a mention mid-line is not the line', () => {
    const a = commit('src/a.ts', 'a');
    const pass = [`${a.slice(0, 7)} PASS`];
    for (const cmd of ['gh pr ready 5', 'gh pr merge 5 --merge']) {
      const r = bash(cmd, view(a, pass, { body: NO_LINK }));
      expect([cmd, refused(r), r.text.includes('previewLink'), r.text.includes('never write the line by hand'), r.text.includes('remove it and push again')]).toEqual([cmd, true, true, true, true]);
      expect([cmd, refused(bash(cmd, view(a, pass)))]).toEqual([cmd, false]);
      const mention = NO_LINK.replace('- works', '- the <!-- automata-preview-link --> line is kept');
      expect([cmd, refused(bash(cmd, view(a, pass, { body: mention })))]).toEqual([cmd, true]);
    }
  });
  test('previewLink: an edit may not drop the line the body on GitHub has; before the job writes it, any edit goes', () => {
    const head = commit('src/a.ts', 'a');
    const onGitHub = (body: string) => ({ 'pr view': { number: 5, headRefName: 'feature', headRefOid: head, body, reviews: [], files: [], comments: [] } });
    const edit = (body: string, gh: Record<string, unknown>) => bash(`gh pr edit 5 --body-file - <<'EOF'\n${body}\nEOF`, gh);
    const mcp = (body: string, gh: Record<string, unknown>) => hook({ hook_event_name: 'PreToolUse', tool_name: 'mcp__github__update_pull_request', tool_input: { owner: 'o', repo: 'r', pullNumber: 5, body } }, gh);
    for (const run of [edit, mcp]) {
      // 1: the line is there and the edit drops it; kept, it goes.
      const drop = run(NO_LINK, onGitHub(GOOD_BODY));
      expect([refused(drop), drop.text.includes('previewLink'), drop.text.includes('drops')]).toEqual([true, true, true]);
      expect(refused(run(GOOD_BODY, onGitHub(GOOD_BODY)))).toBe(false);
      // 2: no line on GitHub yet (just opened, the job running or failed): with or without the line, it goes.
      expect(refused(run(NO_LINK, onGitHub(NO_LINK)))).toBe(false);
      expect(refused(run(GOOD_BODY, onGitHub(NO_LINK)))).toBe(false);
      // 3: GitHub cannot be read, and the edit has no line: refused.
      const blind = run(NO_LINK, {});
      expect([refused(blind), blind.text.includes('previewLink')]).toEqual([true, true]);
    }
    // 4: create does not need the line yet.
    expect(refused(bash(`gh pr create --draft --body-file - <<'EOF'\n${NO_LINK}\nEOF`, { 'pr list': [] }))).toBe(false);
    // 8: no marker turns the check off, on edit, ready and merge.
    config({ previewLink: { marker: '' } });
    expect(refused(edit(NO_LINK, onGitHub(GOOD_BODY)))).toBe(false);
    const pass = { 'pr view': { number: 5, headRefName: 'feature', headRefOid: head, body: NO_LINK, reviews: [], files: [], comments: [{ body: `${head.slice(0, 7)} PASS`, createdAt: '2026-01-01T00:00:00Z', ...BY_ANN }] } };
    expect(refused(bash('gh pr ready 5', pass))).toBe(false);
    expect(refused(bash('gh pr merge 5 --merge', pass))).toBe(false);
  });
  test('previewLink: the marker in rules.json is the one the preview job writes; with no preview job, the check is watched', async () => {
    const rules = JSON.parse(readFileSync(`${HOOKS}/rules.json`, 'utf8'));
    const preview = join(HOOKS, '..', '..', 'scripts', 'preview.ts');
    if (existsSync(preview)) expect(rules.previewLink.marker).toBe((await import(preview)).bodyMarker);
    else {
      const watching: { check: string; mode: string }[] = JSON.parse(readFileSync(join(HOOKS, '..', 'kit', 'differences.json'), 'utf8')).watching;
      expect(watching.find((w) => w.check === 'previewLink')?.mode).toBe(rules.previewLink.mode);
    }
  });
  test('planAudit: a spec or plan needs a PASS on the head to go ready or merge, in lane 1 too', () => {
    const lane1 = GOOD_BODY.replace('## Lane\n2', '## Lane\n1');
    const head = commit('docs/superpowers/specs/x.md', 'spec');
    const specs = { body: lane1, files: [{ path: 'docs/superpowers/specs/x.md' }] };
    for (const cmd of ['gh pr ready 5', 'gh pr merge 5 --merge']) {
      const none = bash(cmd, view(head, [], specs));
      expect([cmd, refused(none), none.text.includes('planAudit')]).toEqual([cmd, true, true]);
      expect([cmd, refused(bash(cmd, view(head, [`${head.slice(0, 7)} PASS`, `${head.slice(0, 7)} FAIL: 1 important`], specs)))]).toEqual([cmd, true]);
      expect([cmd, refused(bash(cmd, view(head, [`${head.slice(0, 7)} PASS`], specs)))]).toEqual([cmd, false]);
      expect([cmd, refused(bash(cmd, view(head, [], { body: lane1, files: [{ path: 'docs/notes.md' }] })))]).toEqual([cmd, false]);
    }
  });
  test('planAudit: its PASS carries through an audit commit and a live-state delete, not code (KIT-fix, #133)', () => {
    commit('docs/superpowers/live/feature.md', 'Task: x\nLast commit: a\nNext step: b\nOpen decisions: none\n');
    const head = commit('docs/superpowers/specs/x.md', 'spec');
    const pass = [`${head.slice(0, 7)} PASS`];
    const specs = { files: [{ path: 'docs/superpowers/specs/x.md' }] };
    commit('docs/superpowers/audits/x.md', 'audit');
    g('rm', '-q', 'docs/superpowers/live/feature.md'); g('commit', '-q', '-m', 'Live state gone\n\nChecked: none (test)');
    const notes = g('rev-parse', 'HEAD');
    for (const cmd of ['gh pr ready 5', 'gh pr merge 5 --merge']) expect([cmd, refused(bash(cmd, view(notes, pass, specs)))]).toEqual([cmd, false]);
    const code = commit('src/a.ts', 'a');
    for (const cmd of ['gh pr ready 5', 'gh pr merge 5 --merge']) expect([cmd, refused(bash(cmd, view(code, pass, specs)))]).toEqual([cmd, true]);
  });
  test('bypassFlags: four plain pull request steps go over REST; every other write to pulls, merges or refs is refused (D2)', () => {
    for (const cmd of ['gh api -X POST repos/o/r/pulls/5/ccr/convert_to_draft', 'gh api -X PUT repos/o/r/pulls/5/ccr/convert_to_draft',
      'gh api -X POST repos/o/r/pulls/5/ccr/comments/123/resolve', 'gh api -X POST repos/o/r/pulls/5/requested_reviewers -f "reviewers[]=mcthaydt"',
      'gh api -X POST repos/o/r/pulls/5/comments/123/replies -f body=Fixed', 'gh api repos/o/r/pulls/5/requested_reviewers -f "reviewers[]=mcthaydt"',
      'gh api repos/o/r/pulls/5/comments/123/replies -f body=Fixed'])
      expect([cmd, refused(bash(cmd))]).toEqual([cmd, false]);
    for (const cmd of ['gh api -X DELETE repos/o/r/pulls/5/ccr/convert_to_draft', 'gh api -X DELETE repos/o/r/pulls/5/ccr/comments/123/resolve',
      'gh api -X DELETE repos/o/r/pulls/5/requested_reviewers -f "reviewers[]=mcthaydt"', 'gh api -X DELETE repos/o/r/pulls/5/comments/123/replies',
      'gh api -X PATCH repos/o/r/pulls/5/comments/123/replies -f body=x', 'gh api -X POST repos/o/r/pulls/5/reviews -f event=APPROVE',
      'gh api -X PUT repos/o/r/pulls/5/update-branch', 'gh api -X POST repos/o/r/merges -f base=main -f head=feature',
      'gh api -X POST repos/o/r/git/refs/heads/x -f sha=abc', 'gh api -X PATCH repos/o/r/pulls/5 -f state=closed',
      'gh api -X POST repos/o/r/pulls/5/comments/123/replies/x -f body=x', 'M=POST && gh api -X "$M" repos/o/r/pulls/5/requested_reviewers -f "reviewers[]=mcthaydt"']) {
      const r = bash(cmd);
      expect([cmd, refused(r)]).toEqual([cmd, true]);
    }
  });
});

describe('cloud sessions: GraphQL is closed, so the hooks read GitHub over REST', () => {
  // No 'pr view', 'pr list' or 'repo view' answer: the stand-in gh fails them, as GraphQL does in a cloud session.
  const rest = (head: string, comments: string[][], files: string[][] = [[]], extra: Record<string, unknown> = {}) => ({
    'api repos/o/r/pulls/5': { number: 5, head: { ref: 'feature', sha: head }, body: GOOD_BODY },
    'api --paginate --slurp repos/o/r/issues/5/comments': comments.map((page, p) => page.map((body, n) => ({ body, created_at: `2026-01-0${p + 1}T0${n}:00:00Z`, ...BY_ANN_REST }))),
    'api --paginate --slurp repos/o/r/pulls/5/reviews': [[]],
    'api --paginate --slurp repos/o/r/pulls/5/files': files.map((page) => page.map((filename) => ({ filename }))),
    ...extra,
  });
  const mcp = (name: string, input: object, gh: Record<string, unknown>) => hook({ hook_event_name: 'PreToolUse', tool_name: `mcp__github__${name}`, tool_input: { owner: 'o', repo: 'r', ...input } }, gh);
  test('prFlow: ready and merge read the pull request over REST, with the same rule', () => {
    const a = commit('src/a.ts', 'a');
    expect(refused(bash('gh pr ready 5', rest(a, [[`${a.slice(0, 7)} PASS`]])))).toBe(false);
    expect(refused(mcp('update_pull_request', { pullNumber: 5, draft: false }, rest(a, [[`${a.slice(0, 7)} PASS`]])))).toBe(false);
    expect(refused(mcp('merge_pull_request', { pullNumber: 5, merge_method: 'merge' }, rest(a, [[`${a.slice(0, 7)} PASS`]])))).toBe(false);
    expect(refused(mcp('update_pull_request', { pullNumber: 5, draft: false }, rest(a, [[]])))).toBe(true);
    expect(refused(bash('gh pr ready 5', rest(a, [[`${a.slice(0, 7)} PASS`, `${a.slice(0, 7)} FAIL: 1 important`]])))).toBe(true);
    expect(refused(bash('gh pr ready 5 -R o/r', rest(a, [[`${a.slice(0, 7)} PASS`]])))).toBe(false);
  });
  test('previewLink and planAudit read the body and the files over REST too', () => {
    const head = commit('docs/superpowers/specs/x.md', 'spec');
    const pass = [[`${head.slice(0, 7)} PASS`]];
    const noLink = { 'api repos/o/r/pulls/5': { number: 5, head: { ref: 'feature', sha: head }, body: NO_LINK } };
    expect(refused(bash('gh pr ready 5', rest(head, pass, [['docs/superpowers/specs/x.md']])))).toBe(false);
    expect(refused(bash('gh pr ready 5', rest(head, pass, [['docs/superpowers/specs/x.md']], noLink)))).toBe(true);
    const lane1 = { 'api repos/o/r/pulls/5': { number: 5, head: { ref: 'feature', sha: head }, body: GOOD_BODY.replace('## Lane\n2', '## Lane\n1') } };
    expect(refused(bash('gh pr merge 5 --merge', rest(head, [[]], [['docs/superpowers/specs/x.md']], lane1)))).toBe(true);
    expect(refused(bash('gh pr merge 5 --merge', rest(head, pass, [['docs/superpowers/specs/x.md']], lane1)))).toBe(false);
  });
  test('prFlow: every page counts, for verdicts and for changed pictures', () => {
    const head = commit('tests/golden/home.png', 'png');
    expect(refused(bash('gh pr ready 5', rest(head, [['first'], [`${head.slice(0, 7)} PASS`]])))).toBe(false);
    expect(refused(bash('gh pr merge 5 --merge', rest(head, [[`${head.slice(0, 7)} PASS`]], [['src/a.ts'], ['tests/golden/home.png']])))).toBe(true);
  });
  test('prFlow: with no number, the open pull request for the branch', () => {
    const a = commit('src/a.ts', 'a');
    const gh = rest(a, [[`${a.slice(0, 7)} PASS`]], [[]], { 'api repos/o/r/pulls?head=o:feature&state=open': [{ number: 5, head: { ref: 'feature' } }] });
    expect(refused(bash('gh pr ready', gh))).toBe(false);
    expect(refused(bash('gh pr ready', { ...gh, 'api repos/o/r/pulls?head=o:feature&state=open': [] }))).toBe(true);
  });
  test('prFlow: when neither route can read the pull request, it is still refused', () => {
    commit('src/a.ts', 'a');
    expect(bash('gh pr ready 5').text).toContain('Could not read the pull request');
    expect(refused(bash('gh pr ready 5'))).toBe(true);
  });
  test('the slug comes from an HTTPS, SSH or local origin remote', async () => {
    const { slugOf } = await import(join(repo, '.claude/hooks/rules.mjs'));
    for (const url of ['https://github.com/acme/app.git', 'git@github.com:acme/app.git', 'https://github.com/acme/app', '/srv/git/acme/app.git']) {
      g('remote', 'set-url', 'origin', url);
      expect(slugOf(repo)).toBe('acme/app');
    }
    expect(slugOf(repo, 'given/one')).toBe('given/one');
    expect(slugOf(repo, undefined, 'https://github.com/other/thing/pull/9')).toBe('other/thing');
  });
  test('openPrs and drafts: create counts and reads the private flag over REST', () => {
    const open = (n: number) => ({ 'api --paginate --slurp repos/o/r/pulls?state=open&per_page=100': [Array.from({ length: n }, (_, k) => ({ number: k })), []] });
    expect(refused(mcp('create_pull_request', { body: GOOD_BODY, draft: true }, open(2)))).toBe(false);
    expect(refused(mcp('create_pull_request', { body: GOOD_BODY, draft: true }, open(3)))).toBe(true);
    expect(refused(mcp('create_pull_request', { body: GOOD_BODY, draft: true }, {}))).toBe(true);
    const lane1 = GOOD_BODY.replace('## Lane\n2', '## Lane\n1');
    expect(refused(mcp('create_pull_request', { body: lane1, draft: false }, { ...open(0), 'api repos/o/r --jq': 'true' }))).toBe(false);
    expect(refused(mcp('create_pull_request', { body: lane1, draft: false }, { ...open(0), 'api repos/o/r --jq': 'false' }))).toBe(true);
  });
});

describe('verdicts from audit files: line 1 of an audit file the pull request changes', () => {
  const AUDIT = 'docs/superpowers/audits/x-implementation-audit.md';
  const s = (sha: string) => sha.slice(0, 7);
  // Commits an audit file whose line 1 is `line1` (round n below it, so each commit changes it), with the committer time
  // and author given.
  let round = 0;
  const audit = (line1: string, { path = AUDIT, date, as }: { path?: string; date?: string; as?: [string, string] } = {}) => {
    write(path, `${line1}\n\nTask: review, round ${++round}\n`); g('add', '-A');
    const env = { ...process.env, ...(date ? { GIT_COMMITTER_DATE: date } : {}), ...(as ? { GIT_AUTHOR_NAME: as[0], GIT_AUTHOR_EMAIL: as[1] } : {}) };
    execFileSync('git', ['commit', '-q', '-m', 'Audit\n\nChecked: none (test)'], { cwd: repo, env, stdio: 'ignore' });
    return g('rev-parse', 'HEAD');
  };
  type Note = [body: string, at: string];
  // gh pr view's shape, from a branch of this repo unless `extra` says otherwise.
  const view = (head: string, files: string[], comments: Note[] = [], extra: object = {}) => ({
    'pr view': { number: 5, headRefName: 'feature', headRefOid: head, body: GOOD_BODY, reviews: [], files: files.map((path) => ({ path })),
      comments: comments.map(([body, createdAt]) => ({ body, createdAt, ...BY_ANN })), isCrossRepository: false, ...extra },
  });
  // The REST shape: the head's repository is this one unless `headRepo` says otherwise (null: a deleted fork).
  const rest = (head: string, files: string[], comments: Note[] = [], headRepo: string | null = 'o/r') => ({
    'api repos/o/r/pulls/5': { number: 5, head: { ref: 'feature', sha: head, ...(headRepo ? { repo: { full_name: headRepo } } : {}) }, base: { repo: { full_name: 'o/r' } }, body: GOOD_BODY },
    'api --paginate --slurp repos/o/r/issues/5/comments': [comments.map(([body, created_at]) => ({ body, created_at, ...BY_ANN_REST }))],
    'api --paginate --slurp repos/o/r/pulls/5/reviews': [[]],
    'api --paginate --slurp repos/o/r/pulls/5/files': [files.map((filename) => ({ filename }))],
  });
  const ready = (gh: object) => refused(bash('gh pr ready 5', gh as Record<string, unknown>));
  const merge = (gh: object) => refused(bash('gh pr merge 5 --merge', gh as Record<string, unknown>));

  test('1: no comments, an audit file it adds with line 1 a PASS on the head: ready and merge go through', () => {
    const a = commit('src/a.ts', 'a');
    const c = audit(`${s(a)} PASS`);
    for (const gh of [view(c, ['src/a.ts', AUDIT]), rest(c, ['src/a.ts', AUDIT])]) expect([ready(gh), merge(gh)]).toEqual([false, false]);
    expect(refused(bash('gh api -X PUT repos/o/r/pulls/5/ccr/auto_merge -f merge_method=merge', rest(c, ['src/a.ts', AUDIT])))).toBe(false);
  });
  test('2: a code commit after the audit is refused, naming the head', () => {
    const a = commit('src/a.ts', 'a');
    audit(`${s(a)} PASS`);
    const code = commit('src/b.ts', 'b');
    const r = bash('gh pr ready 5', view(code, ['src/a.ts', 'src/b.ts', AUDIT]));
    expect([refused(r), r.text.includes(s(code)), r.text.includes('audit file')]).toEqual([true, true, true]);
  });
  test('3: an audit-only commit or a clean merge of main after the audit is let through', () => {
    const a = commit('src/a.ts', 'a');
    audit(`${s(a)} PASS`);
    const more = commit(AUDIT, `${s(a)} PASS\n\nTask: review\nMore notes\n`);
    expect(ready(view(more, ['src/a.ts', AUDIT]))).toBe(false);
    g('checkout', '-q', 'main'); commit('main.txt', 'm'); g('push', '-q', 'origin', 'main'); g('checkout', '-q', 'feature');
    g('merge', '-q', '--no-edit', 'main');
    expect(ready(view(g('rev-parse', 'HEAD'), ['src/a.ts', AUDIT]))).toBe(false);
  });
  test('4: FAIL at A, fix at B, line 1 rewritten to a PASS on B in C: refused at B, let through at C', () => {
    const a = commit('src/a.ts', 'a');
    audit(`${s(a)} FAIL: 1 important`);
    const b = commit('src/a.ts', 'fixed');
    expect(ready(view(b, ['src/a.ts', AUDIT]))).toBe(true);
    const c = audit(`${s(b)} PASS`);
    expect(ready(view(c, ['src/a.ts', AUDIT]))).toBe(false);
  });
  test('5: each source gives its newest covering verdict; a FAIL in either refuses, a PASS in either is needed', () => {
    const a = commit('src/a.ts', 'a');
    const files = ['src/a.ts', AUDIT];
    // A file FAIL with a newer comment PASS.
    const fail = audit(`${s(a)} FAIL: 1 important`, { date: '2026-01-01T00:00:00Z' });
    expect(ready(view(fail, files, [[`${s(a)} PASS`, '2026-06-01T00:00:00Z']]))).toBe(true);
    // A comment FAIL with a newer-dated file PASS, and with a file PASS dated a year ahead.
    const pass = audit(`${s(a)} PASS`, { date: '2026-06-01T00:00:00Z' });
    expect(ready(view(pass, files, [[`${s(a)} FAIL: 1 important`, '2026-01-01T00:00:00Z']]))).toBe(true);
    const ahead = audit(`${s(a)} PASS`, { date: '2027-12-15T00:00:00Z' });
    expect(ready(view(ahead, files, [[`${s(a)} FAIL: 1 important`, '2026-12-15T00:00:00Z']]))).toBe(true);
    // A file PASS with an older comment PASS, and with no comment.
    expect(ready(view(ahead, files, [[`${s(a)} PASS`, '2026-01-01T00:00:00Z']]))).toBe(false);
    expect(ready(view(ahead, files))).toBe(false);
  });
  test('5 (P8): two audit files sort on the time each names, offsets read, FAIL first on a tie', () => {
    const a = commit('src/a.ts', 'a');
    const Y = 'docs/superpowers/audits/y-implementation-audit.md';
    const files = ['src/a.ts', AUDIT, Y];
    audit(`${s(a)} FAIL: 1 important`, { date: '2026-12-15T12:00:00-06:00' });
    expect(ready(view(audit(`${s(a)} PASS`, { path: Y, date: '2026-12-15T18:30:00Z' }), files))).toBe(false);
    // 13:00-06:00 is 19:00Z, after 18:30Z, though it sorts first as text.
    audit(`${s(a)} FAIL: 1 important`, { date: '2026-12-15T13:00:00-06:00' });
    expect(ready(view(g('rev-parse', 'HEAD'), files))).toBe(true);
    // An equal time: the FAIL wins, whichever file the pull request lists first.
    audit(`${s(a)} PASS`, { date: '2026-12-15T20:00:00Z' });
    audit(`${s(a)} FAIL: 1 important`, { path: Y, date: '2026-12-15T14:00:00-06:00' });
    expect(ready(view(g('rev-parse', 'HEAD'), files))).toBe(true);
  });
  test('6: an audit file on main counts for nothing, listed or not', () => {
    g('checkout', '-q', 'main');
    const m = commit('src/a.ts', 'a');
    audit(`${s(m)} PASS`);
    g('push', '-q', 'origin', 'main'); g('checkout', '-q', 'feature'); g('merge', '-q', '--ff-only', 'main');
    const head = commit('docs/superpowers/progress.md', 'p');
    expect(ready(view(head, ['docs/superpowers/progress.md']))).toBe(true);
    expect(ready(view(head, ['docs/superpowers/progress.md', AUDIT]))).toBe(true);
  });
  test('7: a pull request from a fork, or one that cannot say, reads no audit file', () => {
    const a = commit('src/a.ts', 'a');
    const c = audit(`${s(a)} PASS`);
    const files = ['src/a.ts', AUDIT];
    expect(ready(view(c, files, [], { isCrossRepository: true }))).toBe(true);
    expect(ready(view(c, files, [], { isCrossRepository: undefined }))).toBe(true);
    expect(ready(rest(c, files, [], null))).toBe(true);
    expect(ready(rest(c, files, [], 'stranger/r'))).toBe(true);
  });
  test('8: an audit file whose last change is by another author counts for nothing', () => {
    const a = commit('src/a.ts', 'a');
    const files = ['src/a.ts', AUDIT];
    expect(ready(view(audit(`${s(a)} PASS`, { as: ['Bob', 'bob@example.com'] }), files))).toBe(true);
    expect(ready(view(audit(`${s(a)} PASS`, { as: ['Ann', 'bob@example.com'] }), files))).toBe(true);
  });
  test('9: a file outside verdictPaths, a verdict on line 2 and a deleted audit file count for nothing', () => {
    const a = commit('src/a.ts', 'a');
    expect(ready(view(audit(`# Audit\n${s(a)} PASS`), ['src/a.ts', AUDIT]))).toBe(true);
    audit(`${s(a)} PASS`); g('rm', '-q', AUDIT); g('commit', '-q', '-m', 'Remove\n\nChecked: none (test)');
    expect(ready(view(g('rev-parse', 'HEAD'), ['src/a.ts', AUDIT]))).toBe(true);
    expect(ready(view(audit(`${s(a)} PASS`, { path: 'docs/notes/x.md' }), ['src/a.ts', AUDIT, 'docs/notes/x.md']))).toBe(true);
  });
  test('I1: other audit files, a verdict riding in with code, and a merge commit as the last change count for nothing', () => {
    const a = commit('src/a.ts', 'a');
    const G = 'docs/superpowers/audits/x-gauntlet.md';
    expect(ready(view(audit(`${s(a)} PASS`, { path: G }), ['src/a.ts', G]))).toBe(true);
    // One commit that changes code and the audit file, its verdict naming its parent.
    const parent = g('rev-parse', 'HEAD');
    write('src/b.ts', 'b');
    const mixed = audit(`${s(parent)} PASS`);
    expect(ready(view(mixed, ['src/a.ts', 'src/b.ts', G, AUDIT]))).toBe(true);
    // A verdict riding in with another notes file: covers() lets it through, so only the audit-only guard refuses.
    const base = g('rev-parse', 'HEAD');
    write('docs/superpowers/progress.md', 'p');
    expect(ready(view(audit(`${s(base)} PASS`), ['src/a.ts', 'src/b.ts', G, AUDIT, 'docs/superpowers/progress.md']))).toBe(true);
    // A merge commit that itself changes the audit file.
    g('checkout', '-q', '-b', 'side'); const side = audit(`${s(mixed)} FAIL: 1 important`);
    g('checkout', '-q', 'feature'); commit('docs/superpowers/progress.md', 'p2');
    g('merge', '-q', '--no-ff', '--no-commit', side); write(AUDIT, `${s(mixed)} PASS\n`); g('add', '-A');
    g('commit', '-q', '-m', 'Merge side\n\nChecked: none (test)');
    expect(ready(view(g('rev-parse', 'HEAD'), ['src/a.ts', 'src/b.ts', G, AUDIT, 'docs/superpowers/progress.md']))).toBe(true);
  });
  test('I1: a clean merge of main that brings line 1 from main counts for nothing', () => {
    // The merge commit is the file's last change and covers() passes a clean merge, so only the merge guard refuses.
    const body = '\n\n1\n2\n3\n4\n5\n6\n7\n8\n';
    g('checkout', '-q', 'main'); commit(AUDIT, `# old${body}end\n`);
    g('push', '-q', 'origin', 'main'); g('checkout', '-q', 'feature'); g('merge', '-q', '--ff-only', 'main');
    const a = commit('src/a.ts', 'a');
    commit(AUDIT, `# old${body}end, changed on the branch\n`);
    g('checkout', '-q', 'main'); commit(AUDIT, `${s(a)} PASS${body}end\n`);
    g('push', '-q', 'origin', 'main'); g('checkout', '-q', 'feature'); g('merge', '-q', '--no-edit', 'main');
    expect(ready(view(g('rev-parse', 'HEAD'), ['src/a.ts', AUDIT]))).toBe(true);
  });
  test('10: planAudit reads the plan audit file at the head, with no comment', () => {
    const PLAN = 'docs/superpowers/audits/x-1-plan-audit.md';
    const spec = commit('docs/superpowers/specs/x.md', 'spec');
    const files = ['docs/superpowers/specs/x.md', PLAN];
    const lane1 = { body: GOOD_BODY.replace('## Lane\n2', '## Lane\n1') };
    const pass = audit(`${s(spec)} PASS`, { path: PLAN });
    for (const gh of [view(pass, files), view(pass, files, [], lane1)]) expect([ready(gh), merge(gh)]).toEqual([false, false]);
    const fail = audit(`${s(spec)} FAIL: 1 important`, { path: PLAN });
    const r = bash('gh pr ready 5', view(fail, files, [], lane1));
    expect([refused(r), r.text.includes('planAudit')]).toEqual([true, true]);
  });
});

describe('trusted reviewers: only a listed login that belongs to the repo gives a verdict', () => {
  type Note = { body: string; login: string; as?: string };
  const graphql = (head: string, notes: Note[]) => ({
    'pr view': { number: 5, headRefName: 'feature', headRefOid: head, body: GOOD_BODY, files: [],
      comments: notes.map((c, n) => ({ body: c.body, createdAt: `2026-01-0${n + 1}T00:00:00Z`, author: { login: c.login }, authorAssociation: c.as ?? 'MEMBER' })),
      reviews: [] },
  });
  const rest = (head: string, notes: Note[], reviews: Note[] = []) => ({
    'api repos/o/r/pulls/5': { number: 5, head: { ref: 'feature', sha: head }, body: GOOD_BODY },
    'api --paginate --slurp repos/o/r/issues/5/comments': [notes.map((c, n) => ({ body: c.body, created_at: `2026-01-0${n + 1}T00:00:00Z`, user: { login: c.login }, author_association: c.as ?? 'MEMBER' }))],
    'api --paginate --slurp repos/o/r/pulls/5/reviews': [reviews.map((c, n) => ({ body: c.body, submitted_at: `2026-02-0${n + 1}T00:00:00Z`, user: { login: c.login }, author_association: c.as ?? 'MEMBER' }))],
    'api --paginate --slurp repos/o/r/pulls/5/files': [[]],
  });
  const mcp = (name: string, input: object, gh: Record<string, unknown>) => hook({ hook_event_name: 'PreToolUse', tool_name: `mcp__github__${name}`, tool_input: { owner: 'o', repo: 'r', ...input } }, gh);
  const gates = (gh: Record<string, unknown>) => [bash('gh pr ready 5', gh), mcp('update_pull_request', { pullNumber: 5, draft: false }, gh), mcp('merge_pull_request', { pullNumber: 5, merge_method: 'merge' }, gh)].map(refused);
  test('a PASS from a login not on the list counts for nothing, on both routes (C1)', () => {
    const a = commit('src/a.ts', 'a'); const pass = `${a.slice(0, 7)} PASS`;
    for (const route of [graphql, rest]) {
      expect(gates(route(a, [{ body: pass, login: 'mallory', as: 'NONE' }]))).toEqual([true, true, true]);
      expect(gates(route(a, [{ body: pass, login: 'mallory', as: 'COLLABORATOR' }]))).toEqual([true, true, true]);
    }
    expect(gates(rest(a, [], [{ body: pass, login: 'mallory', as: 'NONE' }]))).toEqual([true, true, true]);
  });
  test('a PASS from a listed login that belongs to the repo counts, in any case (C2)', () => {
    const a = commit('src/a.ts', 'a'); const pass = `${a.slice(0, 7)} PASS`;
    for (const as of ['MEMBER', 'OWNER', 'COLLABORATOR']) {
      expect(gates(graphql(a, [{ body: pass, login: 'Ann', as }]))).toEqual([false, false, false]);
      expect(gates(rest(a, [{ body: pass, login: 'ANN', as }]))).toEqual([false, false, false]);
    }
    expect(gates(rest(a, [], [{ body: pass, login: 'ann' }]))).toEqual([false, false, false]);
  });
  test('a listed login that does not belong to the repo does not count (C3)', () => {
    const a = commit('src/a.ts', 'a'); const pass = `${a.slice(0, 7)} PASS`;
    for (const as of ['NONE', 'CONTRIBUTOR', 'FIRST_TIME_CONTRIBUTOR', undefined]) {
      const c = { body: pass, login: 'ann', as: as ?? '' };
      expect(refused(bash('gh pr ready 5', graphql(a, [c])))).toBe(true);
      expect(refused(bash('gh pr ready 5', rest(a, [c])))).toBe(true);
    }
  });
  test('an untrusted FAIL does not block, a trusted one does (C4)', () => {
    const a = commit('src/a.ts', 'a'); const pass = `${a.slice(0, 7)} PASS`; const fail = `${a.slice(0, 7)} FAIL: 1 important`;
    expect(refused(bash('gh pr ready 5', rest(a, [{ body: pass, login: 'ann' }, { body: fail, login: 'mallory', as: 'NONE' }])))).toBe(false);
    expect(refused(bash('gh pr ready 5', rest(a, [{ body: pass, login: 'ann' }, { body: fail, login: 'ann' }])))).toBe(true);
  });
  test('with no list, lane 2 and 3 cannot go ready or merge (C5)', () => {
    const a = commit('src/a.ts', 'a'); const pass = `${a.slice(0, 7)} PASS`;
    for (const reviewers of [[], undefined, 'ann', [3], ['']]) {
      config({ prFlow: { reviewers } }); g('add', '-A'); g('commit', '-q', '-m', 'Config\n\nChecked: none (test)');
      const r = bash('gh pr ready 5', rest(g('rev-parse', 'HEAD'), [{ body: pass, login: 'ann' }]));
      expect(refused(r)).toBe(true);
      expect(r.text).toContain('prFlow.reviewers');
    }
  });
  test('the no-number route checks the branch and escapes it (C6)', () => {
    const a = commit('src/a.ts', 'a'); const pass = `${a.slice(0, 7)} PASS`;
    expect(refused(bash('gh pr ready', { ...rest(a, [{ body: pass, login: 'ann' }]), 'api repos/o/r/pulls?head=o:feature&state=open': [{ number: 5, head: { ref: 'other' } }] }))).toBe(true);
    g('checkout', '-q', '-b', 'fix#1');
    const gh = { ...rest(a, [{ body: pass, login: 'ann' }]), 'api repos/o/r/pulls?head=o:fix%231&state=open': [{ number: 5, head: { ref: 'fix#1' } }] };
    expect(refused(bash('gh pr ready', gh))).toBe(false);
  });
  test('a -R that is not owner/repo gives no slug (C7)', async () => {
    const { slugOf } = await import(join(repo, '.claude/hooks/rules.mjs'));
    g('remote', 'set-url', 'origin', 'https://github.com/acme/app.git');
    expect(slugOf(repo, 'justname')).toBe(null);
    expect(slugOf(repo, 'o/r')).toBe('o/r');
  });
});

describe('finishing', () => {
  const check = (cmd: string[]) => spawnSync('node', [join(repo, '.claude/hooks/check.mjs'), 'unit', '--', ...cmd], { cwd: repo, encoding: 'utf8' });
  test('testsPass: Stop refuses while the last recorded check failed, and lets go when the platform says a stop hook is active', () => {
    expect(check(['false']).status).toBe(1);
    expect(refused(hook({ hook_event_name: 'Stop' }))).toBe(true);
    expect(refused(hook({ hook_event_name: 'Stop', stop_hook_active: true }))).toBe(false);
    expect(check(['true']).status).toBe(0);
    expect(refused(hook({ hook_event_name: 'Stop' }))).toBe(false);
  });
  test('check.mjs records a command that cannot start as failed', () => {
    expect(check(['no-such-command-here', 'x']).status).toBe(127);
    expect(JSON.parse(readFileSync(join(repo, '.git/rules-checks.json'), 'utf8')).at(-1)).toMatchObject({ name: 'unit', ok: false });
  });
});

describe('setup', () => {
  const script = () => join(repo, '.claude/hooks/rules.mjs');
  test('--check reports the blanks left and passes once they are filled', () => {
    write('CLAUDE.md', CLAUDE_MD.replace('Ann <', '[COMMIT AUTHOR] <'));
    const r = spawnSync('node', [script(), '--check'], { cwd: repo, encoding: 'utf8' });
    expect([r.status, r.stdout]).toEqual([1, expect.stringContaining('[COMMIT AUTHOR]')]);
    write('CLAUDE.md', CLAUDE_MD);
    const settings = JSON.parse(readFileSync(SETTINGS, 'utf8'));
    write('.claude/settings.json', JSON.stringify({ ...settings, permissions: { allow: ['Bash(gh api repos/[GITHUB OWNER]/*)', 'Bash(gh api "repos/[GITHUB OWNER]/*)'] } }));
    const s = spawnSync('node', [script(), '--check'], { cwd: repo, encoding: 'utf8' });
    expect([s.status, s.stdout]).toEqual([1, expect.stringContaining('.claude/settings.json: [GITHUB OWNER]')]);
    expect(s.stdout.split('.claude/settings.json: [GITHUB OWNER]').length).toBe(2);
    write('.claude/settings.json', JSON.stringify({ ...settings, permissions: { allow: ['Bash(gh api repos/ann/*)'] } }));
    expect(spawnSync('node', [script(), '--check'], { cwd: repo, encoding: 'utf8' }).stdout).toContain('No blank left.');
  });
  test('--install-user adds the launcher once and keeps other settings; the launcher runs the repo below', () => {
    const home = mkdtempSync(join(tmpdir(), 'kit-home-'));
    mkdirSync(join(home, '.claude')); writeFileSync(join(home, '.claude/settings.json'), JSON.stringify({ env: { A: '1' } }));
    const install = () => spawnSync('node', [script(), '--install-user'], { encoding: 'utf8', env: { ...process.env, HOME: home } }).stdout;
    expect(install()).toContain('Installed');
    expect(install()).toContain('already');
    const settings = JSON.parse(readFileSync(join(home, '.claude/settings.json'), 'utf8'));
    expect(settings.env).toEqual({ A: '1' });
    expect(settings.hooks.PreToolUse).toHaveLength(1);
    const launched = spawnSync('node', [join(home, '.claude/hooks/kit-rules-launch.mjs')], {
      input: JSON.stringify({ cwd: root, hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command: 'cd repo && git push -f origin feature' } }), encoding: 'utf8',
    });
    expect(launched.status).toBe(2);
  });
  test('an unfilled prFlow.reviewers blank is reported by --check', () => {
    // The kit ships this blank (the website's kit-build test checks that); a project replaces it with its owner.
    config({ prFlow: { reviewers: ['[OWNER GITHUB LOGIN]'] } });
    const r = spawnSync('node', [script(), '--check'], { cwd: repo, encoding: 'utf8' });
    expect([r.status, r.stdout]).toEqual([1, expect.stringContaining('[OWNER GITHUB LOGIN]')]);
  });
  describe('the launcher, for a session that starts one folder above the repo', () => {
    const FORCE = { hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command: 'git push -f origin feature' } };
    const launch = (cwd: string, projectDir: string | undefined, input: object = FORCE) => {
      const env: Record<string, string | undefined> = { ...process.env, CLAUDE_PROJECT_DIR: projectDir };
      if (projectDir === undefined) delete env.CLAUDE_PROJECT_DIR;
      return spawnSync('node', [join(HOOKS, 'launch.mjs')], { cwd: root, input: JSON.stringify({ cwd, ...input }), encoding: 'utf8', env }).status;
    };
    test('after cd into the repo, or a folder in it, the repo hooks still run', () => {
      mkdirSync(join(repo, 'src/deep'), { recursive: true });
      expect(launch(repo, root)).toBe(2);
      expect(launch(join(repo, 'src/deep'), root)).toBe(2);
      expect(launch(repo, undefined)).toBe(2);
      expect(launch(repo, root, { ...FORCE, tool_input: { command: 'git status' } })).toBe(0);
    });
    test('a session started in the repo is left to the repo settings, so nothing runs twice', () => {
      expect(launch(repo, repo)).toBe(0);
      expect(launch(join(repo, '.claude'), repo)).toBe(0);
      expect(launch(root, repo)).toBe(0);
    });
    test('a hooks folder that is not a git repo (a kit template folder) is not run', () => {
      const tpl = join(root, 'kit', 'apps');
      mkdirSync(join(tpl, '.claude/hooks'), { recursive: true });
      sh(join(root, 'kit'), 'git', 'init', '-q', '-b', 'main');
      sh(join(root, 'kit'), 'git', 'remote', 'add', 'origin', 'https://github.com/o/kit.git');
      copyFileSync(join(repo, '.claude/hooks/rules.mjs'), join(tpl, '.claude/hooks/rules.mjs'));
      writeFileSync(join(tpl, '.claude/hooks/rules.json'), readFileSync(join(repo, '.claude/hooks/rules.json')));
      const create = { hook_event_name: 'PreToolUse', tool_name: 'mcp__github__create_pull_request', tool_input: { owner: 'o', repo: 'kit', body: GOOD_BODY, draft: true } };
      writeFileSync(join(tpl, 'CLAUDE.md'), CLAUDE_MD.replace('Requested by **Ann**', 'Requested by **[OWNER NAME]**'));
      expect(launch(join(root, 'kit'), root, create)).toBe(0);
      expect(launch(tpl, root, create)).toBe(0);
      expect(launch(repo, root)).toBe(2);
    });
    test('a repo hook that cannot run refuses the call: fail closed, never open', () => {
      const run = (hookBody: string, input: object = FORCE, timeout = '') => {
        writeFileSync(join(repo, '.claude/hooks/rules.mjs'), hookBody);
        const env = { ...process.env, CLAUDE_PROJECT_DIR: root, KIT_RULES_TIMEOUT_MS: timeout };
        const r = spawnSync('node', [join(HOOKS, 'launch.mjs')], { cwd: root, input: JSON.stringify({ cwd: repo, ...input }), encoding: 'utf8', env });
        return { status: r.status, stdout: r.stdout, stderr: r.stderr };
      };
      const clean = { ...FORCE, tool_input: { command: 'git status' } };
      const crashed = run('process.exit(1)', clean);
      expect(crashed.status).toBe(2);
      expect(crashed.stderr).toContain(repo);
      expect(crashed.stderr).toContain('could not run');
      expect(crashed.stderr).toContain('refused');
      // After the tool ran nothing can be refused, so the message does not claim it.
      const after = run('process.exit(1)', { ...clean, hook_event_name: 'PostToolUse' });
      expect(after.status).toBe(2);
      expect(after.stderr).not.toContain('refused');
      // A throw in the launcher itself (here a cwd that is not a path) ends in 2 too, never 1.
      expect(run('process.exit(0)', { ...clean, cwd: 5 }).status).toBe(2);
      expect(run('throw new Error("broken")', clean).status).toBe(2);
      expect(run('process.kill(process.pid, "SIGKILL")', clean).status).toBe(2);
      expect(run('setInterval(() => {}, 1000)', clean, '500').status).toBe(2);
      // A broken hook must not trap the session in a stop loop: once Claude Code says a Stop hook is already active,
      // the launcher warns instead of refusing.
      const stop = { hook_event_name: 'Stop' };
      expect(run('process.exit(1)', stop).status).toBe(2);
      const looping = run('process.exit(1)', { ...stop, stop_hook_active: true });
      expect(looping.status).toBe(0);
      expect(JSON.parse(looping.stdout).systemMessage).toContain('could not run');
    });
    test('it listens to every tool the repo settings check, and an older install is brought up to date', () => {
      const home = mkdtempSync(join(tmpdir(), 'kit-home-'));
      const old = { hooks: { PreToolUse: [{ matcher: 'Bash|mcp__.*', hooks: [{ type: 'command', command: 'node "$HOME/.claude/hooks/kit-rules-launch.mjs"' }] }], Stop: [{ hooks: [{ type: 'command', command: 'echo mine' }, { type: 'command', command: 'node "$HOME/.claude/hooks/kit-rules-launch.mjs"' }] }] } };
      mkdirSync(join(home, '.claude')); writeFileSync(join(home, '.claude/settings.json'), JSON.stringify(old));
      const install = () => spawnSync('node', [script(), '--install-user'], { encoding: 'utf8', env: { ...process.env, HOME: home } }).stdout;
      expect(install()).toContain('Installed');
      expect(install()).toContain('already');
      const user = JSON.parse(readFileSync(join(home, '.claude/settings.json'), 'utf8')).hooks;
      const project = JSON.parse(readFileSync(SETTINGS, 'utf8')).hooks;
      for (const event of ['SessionStart', 'PreToolUse', 'PostToolUse', 'Stop']) {
        const mine = user[event].filter((e: { hooks: { command: string }[] }) => JSON.stringify(e).includes('kit-rules-launch.mjs'));
        expect(user[event].flatMap((e: { hooks: { command: string }[] }) => e.hooks).filter((h: { command: string }) => h.command.includes('kit-rules-launch.mjs'))).toHaveLength(1);
        expect(mine).toHaveLength(1);
        const theirs = project[event].find((e: { matcher?: string }) => e.matcher !== 'compact' && JSON.stringify(e).includes('rules.mjs'));
        expect([event, mine[0].matcher]).toEqual([event, theirs.matcher]);
      }
      expect(JSON.stringify(user.Stop)).toContain('echo mine');
    });
  });
  test('--print-setup prints a script that installs the launcher with no repo below', () => {
    const home = mkdtempSync(join(tmpdir(), 'kit-home-'));
    const setup = spawnSync('node', [script(), '--print-setup'], { encoding: 'utf8' }).stdout;
    expect(spawnSync('bash', ['-c', setup], { cwd: mkdtempSync(join(tmpdir(), 'kit-empty-')), env: { ...process.env, HOME: home } }).status).toBe(0);
    expect(JSON.stringify(JSON.parse(readFileSync(join(home, '.claude/settings.json'), 'utf8')).hooks.Stop)).toContain('kit-rules-launch.mjs');
  });
});

describe('sibling repos: a command for another repo is judged by that repo\'s own hooks', () => {
  // Each case runs a hook per repo, so these take longer than bun's 5 s default.
  // A sibling next to the test repo, with the same hooks and its own trusted reviewer, so a test can tell whose rules
  // judged: the test repo trusts ann, each sibling the login given here.
  const sibling = (name: string, reviewer: string) => {
    const dir = join(root, name);
    sh(root, 'git', 'init', '-q', '--bare', '-b', 'main', join(root, 'o', `${name}.git`));
    mkdirSync(join(dir, '.claude/hooks'), { recursive: true });
    const sg = (...args: string[]) => sh(dir, 'git', ...args);
    sg('init', '-q', '-b', 'main'); sg('config', 'user.name', 'Ann'); sg('config', 'user.email', 'ann@example.com');
    sg('remote', 'add', 'origin', join(root, 'o', `${name}.git`));
    for (const f of ['rules.mjs', 'launch.mjs', 'check.mjs']) copyFileSync(`${HOOKS}/${f}`, join(dir, '.claude/hooks', f));
    copyFileSync(SETTINGS, join(dir, '.claude/settings.json'));
    writeFileSync(join(dir, 'CLAUDE.md'), CLAUDE_MD);
    const rules = JSON.parse(readFileSync(`${HOOKS}/rules.json`, 'utf8'));
    for (const key of Object.keys(rules)) if (rules[key].mode) rules[key].mode = 'enforce';
    rules.prFlow = { ...rules.prFlow, reviewers: [reviewer] };
    writeFileSync(join(dir, '.claude/hooks/rules.json'), JSON.stringify(rules));
    writeFileSync(join(dir, 'README.md'), 'hi\n');
    sg('add', '-A'); sg('commit', '-q', '-m', 'Start\n\nChecked: none (test)'); sg('push', '-q', 'origin', 'main');
    sg('checkout', '-q', '-b', 'feature');
    writeFileSync(join(dir, 'a.ts'), 'a'); sg('add', '-A'); sg('commit', '-q', '-m', 'Change\n\nChecked: none (test)');
    return { dir, head: sg('rev-parse', 'HEAD') };
  };
  // A pull request over REST (GraphQL closed, as in the cloud), its comments as [login, body] pairs.
  const pr = (slug: string, n: number, head: string, notes: [string, string][]) => ({
    [`api repos/${slug}/pulls/${n}`]: { number: n, head: { ref: 'feature', sha: head }, body: GOOD_BODY },
    [`api --paginate --slurp repos/${slug}/issues/${n}/comments`]: [notes.map(([login, body], k) => ({ body, created_at: `2026-01-01T0${k}:00:00Z`, user: { login }, author_association: 'MEMBER' }))],
    [`api --paginate --slurp repos/${slug}/pulls/${n}/reviews`]: [[]],
    [`api --paginate --slurp repos/${slug}/pulls/${n}/files`]: [[]],
  });
  const at = (cwd: string, command: string, gh: Record<string, unknown> = {}, env: Record<string, string> = {}, args: string[] = []) =>
    hook({ hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command } }, gh, cwd, env, args);
  const MERGE = '-X PUT -f merge_method=merge';
  let sib: { dir: string; head: string };
  let none: Record<string, unknown>; let byAnn: Record<string, unknown>; let bySam: Record<string, unknown>;
  beforeEach(() => {
    sib = sibling('sib', 'sam');
    none = pr('o/sib', 7, sib.head, []);
    byAnn = pr('o/sib', 7, sib.head, [['ann', `${sib.head.slice(0, 7)} PASS`]]);
    bySam = pr('o/sib', 7, sib.head, [['sam', `${sib.head.slice(0, 7)} PASS`]]);
  });

  test('gh api merge, auto-merge and mark-ready routes on a sibling need the sibling\'s own PASS', () => {
    for (const route of ['merge', 'ccr/auto_merge']) for (const path of [`repos/o/sib/pulls/7/${route}`, `repos/O/SIB/pulls/7/${route}`, `/repos/o/sib/pulls/7/${route}`]) {
      expect([path, refused(bash(`gh api ${path} ${MERGE}`, none))]).toEqual([path, true]);
      expect([path, refused(bash(`gh api ${path} ${MERGE}`, byAnn))]).toEqual([path, true]);
      expect([path, refused(bash(`gh api ${path} ${MERGE}`, bySam))]).toEqual([path, false]);
    }
    expect(refused(bash('gh api -X POST repos/o/sib/pulls/7/ccr/ready_for_review', none))).toBe(true);
    expect(refused(bash('gh api -X POST repos/o/sib/pulls/7/ccr/ready_for_review', bySam))).toBe(false);
    expect(refused(bash('gh api repos/o/sib/pulls/7/merge -X PUT -f merge_method=squash', bySam))).toBe(true);
  }, 30000);
  test('gh pr with -R, GH_REPO, a URL or a hookless folder whose origin is the sibling', () => {
    const outside = mkdtempSync(join(tmpdir(), 'kit-out-'));
    const plain = join(root, 'plain'); mkdirSync(plain);
    sh(plain, 'git', 'init', '-q'); sh(plain, 'git', 'remote', 'add', 'origin', join(root, 'o', 'sib.git'));
    const forms: [string, string][] = [[repo, 'gh pr merge 7 --merge -R o/sib'], [repo, 'GH_REPO=o/sib gh pr merge 7 --merge'],
      [repo, 'gh pr ready 7 -R o/sib'], [repo, 'gh pr merge https://github.com/o/sib/pull/7 --merge'],
      [outside, 'gh pr merge https://github.com/o/sib/pull/7 --merge'], [plain, 'gh pr merge 7 --merge'],
      [repo, 'gh pr -R o/sib merge 7 --merge'], [repo, 'gh pr --repo o/sib merge 7 --merge']];
    for (const [cwd, command] of forms) {
      expect([command, cwd, refused(at(cwd, command, none))]).toEqual([command, cwd, true]);
      expect([command, cwd, refused(at(cwd, command, byAnn))]).toEqual([command, cwd, true]);
      expect([command, cwd, refused(at(cwd, command, bySam))]).toEqual([command, cwd, false]);
    }
    // This repo's own slug is still judged here, by ann.
    const a = commit('src/a.ts', 'a');
    expect(refused(bash('gh pr merge 5 --merge -R o/r', pr('o/r', 5, a, [['ann', `${a.slice(0, 7)} PASS`]])))).toBe(false);
    expect(refused(bash('gh pr merge 5 --merge -R o/r', pr('o/r', 5, a, [['sam', `${a.slice(0, 7)} PASS`]])))).toBe(true);
    expect(refused(bash('gh pr -R o/r merge 5 --merge', pr('o/r', 5, a, [['sam', `${a.slice(0, 7)} PASS`]])))).toBe(true);
    // With no number, a folder that is not this repo would be read on the sibling checkout's own branch: refused.
    expect(refused(at(plain, 'gh pr merge --merge', bySam))).toBe(true);
  }, 30000);
  test('git -C and cd into a sibling meet the sibling\'s checks', () => {
    expect(refused(bash('git -C ../sib push origin main'))).toBe(true);
    expect(refused(bash('cd ../sib && git push -f origin x'))).toBe(true);
    expect(refused(bash('git -C ../sib commit -m "x"'))).toBe(true);
    expect(refused(bash('git -C ../sib push origin feature'))).toBe(false);
  }, 30000);
  test('the GitHub tools: exact slugs, so o/rs is not o/r', () => {
    const rs = sibling('rs', 'rex');
    const mcp = (cwdRepo: string, slug: string, n: number, gh: Record<string, unknown>) => {
      const [owner, name] = slug.split('/');
      const r = spawnSync('node', [join(cwdRepo, '.claude/hooks/rules.mjs')], {
        input: JSON.stringify({ cwd: cwdRepo, hook_event_name: 'PreToolUse', tool_name: 'mcp__github__merge_pull_request', tool_input: { owner, repo: name, pullNumber: n, merge_method: 'merge' } }),
        encoding: 'utf8', env: { ...process.env, CLAUDE_PROJECT_DIR: cwdRepo, PATH: `${bin}:${process.env.PATH}`, FAKE_GH: JSON.stringify(Object.fromEntries(Object.entries(gh).map(([k, v]) => [k, JSON.stringify(v)]))) },
      });
      return r.status === 2;
    };
    expect(mcp(repo, 'o/sib', 7, none)).toBe(true);
    expect(mcp(repo, 'o/sib', 7, bySam)).toBe(false);
    expect(mcp(repo, 'o/rs', 7, pr('o/rs', 7, rs.head, [['ann', `${rs.head.slice(0, 7)} PASS`]]))).toBe(true);
    expect(mcp(repo, 'o/rs', 7, pr('o/rs', 7, rs.head, [['rex', `${rs.head.slice(0, 7)} PASS`]]))).toBe(false);
    const a = commit('src/a.ts', 'a');
    expect(mcp(rs.dir, 'o/r', 5, pr('o/r', 5, a, [['ann', `${a.slice(0, 7)} PASS`]]))).toBe(false);
    expect(mcp(rs.dir, 'o/r', 5, pr('o/r', 5, a, [['rex', `${a.slice(0, 7)} PASS`]]))).toBe(true);
  }, 30000);
  test('a gated call on a same-owner repo with no copy next to this one is refused; others go through', () => {
    const missing = bash(`gh api repos/o/missing/pulls/1/merge ${MERGE}`);
    expect(missing.status).toBe(2);
    expect(missing.text).toContain('o/missing');
    expect(refused(bash('gh pr merge 1 --merge -R o/missing'))).toBe(true);
    expect(refused(bash('gh pr merge https://github.com/o/missing/pull/1 --merge'))).toBe(true);
    expect(refused(bash('gh api repos/o/missing/issues/1/comments -f body=x'))).toBe(false);
    expect(refused(bash(`gh api repos/x/y/pulls/1/merge ${MERGE}`))).toBe(false);
  }, 30000);
  test('a sibling hook that cannot run, or runs out of time, refuses the call', async () => {
    writeFileSync(join(sib.dir, '.claude/hooks/rules.mjs'), 'process.exit(1)');
    const crashed = bash(`gh api repos/o/sib/pulls/7/merge ${MERGE}`, bySam);
    expect(crashed.status).toBe(2);
    expect(crashed.text).toContain(sib.dir);
    // A refusal with no reason is still a refusal.
    writeFileSync(join(sib.dir, '.claude/hooks/rules.mjs'), 'process.exit(2)');
    expect(refused(bash(`gh api repos/o/sib/pulls/7/merge ${MERGE}`, bySam))).toBe(true);
    writeFileSync(join(sib.dir, '.claude/hooks/rules.mjs'), 'setInterval(() => {}, 1000)');
    expect(refused(hook({ hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command: `gh api repos/o/sib/pulls/7/merge ${MERGE}` } }, bySam, repo, { KIT_RULES_TIMEOUT_MS: '500' }))).toBe(true);
    const { handoffDeadline } = await import(join(repo, '.claude/hooks/rules.mjs'));
    for (const value of [undefined, '999999', 'abc', '']) expect(handoffDeadline(1000, value)).toBe(21000);
    expect(handoffDeadline(1000, '500')).toBe(1500);
  }, 30000);
  test('the judged list is an argument, never the environment, and every matching copy runs', () => {
    const merge = `gh api repos/o/sib/pulls/7/merge ${MERGE}`;
    expect(refused(at(repo, merge, none, { KIT_RULES_HANDOFF: '1', KIT_RULES_JUDGED: sib.dir }))).toBe(true);
    expect(refused(at(repo, merge, none, {}, ['--judged', repo, sib.dir]))).toBe(false);
    // Found, but not on the list: not run, so refused.
    expect(refused(at(repo, merge, none, {}, ['--judged', repo]))).toBe(true);
    // A second copy of o/sib whose hooks refuse everything: any refusal stands.
    const copy = join(root, 'sib-old'); sh(root, 'git', 'clone', '-q', join(root, 'o', 'sib.git'), copy);
    mkdirSync(join(copy, '.claude/hooks'), { recursive: true });
    writeFileSync(join(copy, '.claude/hooks/rules.mjs'), 'process.stderr.write("old copy says no"); process.exit(2)');
    const both = bash(merge, bySam);
    expect(both.status).toBe(2);
    expect(both.text).toContain('old copy says no');
  }, 30000);
  test('the launcher from the parent folder judges each repo once and still refuses a missing one', () => {
    const launch = (cwd: string, projectDir: string, command: string, gh: Record<string, unknown>) => spawnSync('node', [join(HOOKS, 'launch.mjs')], {
      cwd: root, encoding: 'utf8', input: JSON.stringify({ cwd, hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command } }),
      env: { ...process.env, CLAUDE_PROJECT_DIR: projectDir, PATH: `${bin}:${process.env.PATH}`, FAKE_GH: JSON.stringify(Object.fromEntries(Object.entries(gh).map(([k, v]) => [k, JSON.stringify(v)]))) },
    });
    const once = launch(root, root, `gh api repos/o/sib/pulls/7/merge ${MERGE}`, none);
    expect(once.status).toBe(2);
    expect(once.stderr.split('Refused by the rule hooks').length - 1).toBe(1);
    const missing = launch(root, root, `gh api repos/o/missing/pulls/1/merge ${MERGE}`, {});
    expect([missing.status, missing.stderr]).toEqual([2, expect.stringContaining('o/missing')]);
    // The repo the session started in is judged by its own settings: the launcher's runs do not hand off to it.
    const a = commit('src/a.ts', 'a');
    expect(launch(root, repo, `gh api repos/o/r/pulls/5/merge ${MERGE}`, pr('o/r', 5, a, [])).status).toBe(0);
    // From inside one repo the launcher runs only that repo, which hands off.
    expect(launch(repo, root, `gh api repos/o/sib/pulls/7/merge ${MERGE}`, none).status).toBe(2);
    expect(launch(repo, root, `gh api repos/o/sib/pulls/7/merge ${MERGE}`, bySam).status).toBe(0);
  }, 30000);
  test('wrappers: env, sudo, nice, timeout and their options reach the checks', () => {
    for (const command of ['env X=1 git push -f origin feature', 'X=1 env Y=2 git push origin main', 'env -u FOO git push --force',
      'env -P /usr/bin git push -f origin x', 'env -L 0 git push -f origin x', "env -S 'X=1 git push -f origin x'",
      "env -S 'gh pr merge 5 --squash'", 'env -C ../sib git push origin main', 'env -i gh pr merge 5 --squash',
      'sudo -u root git push -f origin x', 'sudo -E -- git push -f origin x', 'nice -n 5 git push -f origin feature',
      'timeout 60 git push -f origin x', 'timeout -s KILL 60 git push -f origin x', 'env --bogus git push origin feature',
      'env GIT_AUTHOR_NAME=Bob git commit -m "x\n\nChecked: lint"', 'sudo -C 3 git push -f origin main', 'sudo -C 3 gh pr merge 7 --squash'])
      expect([command, refused(bash(command))]).toEqual([command, true]);
    expect(refused(bash('env GH_REPO=o/sib gh pr merge 7 --merge', none))).toBe(true);
    expect(refused(bash('env GH_REPO=o/sib gh pr merge 7 --merge', bySam))).toBe(false);
    expect(refused(bash('env X=1 git push origin feature'))).toBe(false);
    expect(refused(bash('timeout 60 git push origin feature'))).toBe(false);
    // command -v runs nothing, and an unknown option of command or time is not refused.
    for (const command of ['command -v git', 'command -v gh >/dev/null && echo ok', 'command -V gh', 'time -v git status', 'constructor gh pr merge 5 --merge'])
      expect([command, refused(bash(command))]).toEqual([command, false]);
  }, 30000);
});
