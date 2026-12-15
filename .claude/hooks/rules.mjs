#!/usr/bin/env node
// The rule hooks. Each check refuses one thing that CLAUDE.md or the `release` skill ("The hooks") says a program can
// judge. Names and numbers come from CLAUDE.md; each check's mode (off, observe, enforce) and paths from rules.json.
// A refusal exits 2 with the reason. In observe a check lets the call through and the next PostToolUse shows it.
import { appendFileSync, copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const STARTED = Date.now();
const ATTRIBUTION = [/^\s*Co-Authored-By:.*(Claude|anthropic\.com)/im, /^\s*Claude-Session:/im, /^[\s>*_]*(🤖\s*)?Generated (by|with)\b/im];
const VERDICT = /^[\s*_`>]*([0-9a-f]{7,40})\s+(PASS|FAIL)\b/;
const PR_REF = /^(\d+|https?:\/\/\S+\/pull\/\d+)$/;

export function sh(cmd, args, cwd) {
  try { return execFileSync(cmd, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return null; }
}
const git = (cwd, ...args) => sh('git', args, cwd);
const readText = (path) => { try { return readFileSync(path, 'utf8'); } catch { return null; } };
const lines = (text) => (text ?? '').split('\n').filter(Boolean);

export function globToRegExp(glob) {
  const body = glob.split(/(\*\*\/|\*\*|\*|\?)/).map((p) => ({ '**/': '(?:.*/)?', '**': '.*', '*': '[^/]*', '?': '[^/]' })[p]
    ?? p.replace(/[.+^${}()|[\]\\]/g, '\\$&')).join('');
  return new RegExp(`^${body}$`);
}
export const matchesAny = (file, globs = []) => globs.some((g) => globToRegExp(g).test(file));

// Splits a shell command into simple commands, each { words, heredoc, dynamic, heredocDynamic, stdinOther }. It
// understands quotes, separators, redirections, heredocs and the "$(cat <<'EOF' ... EOF)" message form. It is not a
// full shell, so it marks what the shell would expand instead: dynamic[i] is 'split' when words[i] holds a $, a
// backtick or a brace list outside quotes (the shell may make several words of it), true when it holds a $ or a
// backtick inside double quotes, else false. heredocDynamic is true when an unquoted heredoc holds a $ or a backtick,
// and stdinOther when stdin may come from somewhere other than the heredoc (a < redirect, a here-string, a heredoc on
// another descriptor).
const EXPANDS = /[$`]/;
export function parseShell(src) {
  const cmds = []; const waiting = [];
  const blank = () => ({ words: [], heredoc: '', dynamic: [], heredocDynamic: false, stdinOther: false });
  let cur = blank(); let word = null; let drop = false; let dyn = false; let bare = '';
  const endWord = () => {
    if (word !== null) {
      if (EXPANDS.test(bare) || /\{[^}]*(,|\.\.)[^}]*\}/.test(bare)) dyn = 'split';
      if (!drop) { cur.words.push(word); cur.dynamic.push(dyn); }
      drop = false;
    }
    word = null; dyn = false; bare = '';
  };
  const endCmd = () => { endWord(); drop = false; if (cur.words.length) cmds.push(cur); cur = blank(); };
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (c === '\\') { if (src[i + 1] !== '\n') word = (word ?? '') + (src[i + 1] ?? ''); i++; continue; }
    if (c === "'") { const j = src.indexOf("'", i + 1); word = (word ?? '') + src.slice(i + 1, j < 0 ? undefined : j); i = j < 0 ? src.length : j; continue; }
    if (c === '"') {
      let s = ''; let j = i + 1;
      for (; j < src.length && src[j] !== '"'; j++) {
        const m = src[j] === '$' && /^\$\(cat <<-?\s*(['"]?)(\w+)\1\n([\s\S]*?)\n\s*\2\s*\n?\s*\)/.exec(src.slice(j));
        if (m) { s += m[3]; if (!m[1] && EXPANDS.test(m[3])) dyn = true; j += m[0].length - 1; continue; }
        if (src[j] === '\\' && '"\\$`\n'.includes(src[j + 1])) j++;
        else if (EXPANDS.test(src[j])) dyn = true;
        s += src[j];
      }
      word = (word ?? '') + s; i = j; continue;
    }
    if (c === '#' && word === null) { while (i + 1 < src.length && src[i + 1] !== '\n') i++; continue; }
    if (c === '<' && src[i + 1] === '<') {
      const m = /^<<-?\s*(['"]?)(\w+)\1/.exec(src.slice(i));
      if (m) {
        if (word !== null && /^\d+$/.test(word)) { if (word !== '0') cur.stdinOther = true; word = null; }
        endWord(); waiting.push({ cmd: cur, delim: m[2], quoted: !!m[1] }); i += m[0].length - 1; continue;
      }
    }
    if (c === '>' || c === '<') {
      const fd = word !== null && /^\d+$/.test(word) ? word : null;
      if (c === '<' && (fd ?? '0') === '0') cur.stdinOther = true;
      if (fd !== null) word = null;
      endWord(); while ('>&'.includes(src[i + 1] ?? 'x')) i++; drop = true; continue; }
    if (c === ' ' || c === '\t') { endWord(); continue; }
    if (';&|()\n'.includes(c)) {
      endCmd();
      if (c === '\n') for (const h of waiting.splice(0)) {
        const body = []; let k = i + 1;
        while (k <= src.length) {
          const e = src.indexOf('\n', k); const line = src.slice(k, e < 0 ? undefined : e);
          k = e < 0 ? src.length + 1 : e + 1;
          if (line.trim() === h.delim) break;
          body.push(line);
        }
        h.cmd.heredoc = body.join('\n'); h.cmd.heredocDynamic = !h.quoted && EXPANDS.test(h.cmd.heredoc); i = k - 1;
      }
      continue;
    }
    if (EXPANDS.test(c)) dyn = true;
    bare += c; word = (word ?? '') + c;
  }
  endCmd();
  return cmds;
}

// The values of an option: `-m v`, `-am v`, `-mv`, `--message v`, `--message=v`.
export function values(args, short, long) {
  const out = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === long || (short && new RegExp(`^-[a-zA-Z]*${short[1]}$`).test(a))) out.push(args[++i] ?? '');
    else if (a.startsWith(`${long}=`)) out.push(a.slice(long.length + 1));
    else if (short && a.startsWith(short) && a.length > 2) out.push(a.slice(2));
  }
  return out;
}
// gh reads flags with pflag: -abc is bools a and b, then c; a letter that takes a value takes the rest of the word
// (after one = when more follows) or, when the word ends, the next word. This spells the words out plainly (-iXPUT is
// -i -X PUT), so every check reads one spelling. The word a value flag takes is copied as it is, whatever it looks like
// (--jq -iXGET is a query). Null when a letter is not in the table or a bool is given =value (--undo=false is off to
// pflag): the hooks cannot read it as gh does. Nothing after a bare -- is touched. `values` holds where each value word
// is in `words`; its flag is the word just before it.
export function expandShort(words, dynamic, { bools, takes, longBools = [], longTakes = [] }) {
  const w = []; const d = []; const vals = [];
  const copy = (i, word = words[i]) => { w.push(word); d.push(dynamic[i]); };
  const valueAt = (i, word) => { vals.push(w.length); copy(i, word); };
  for (let i = 0; i < words.length; i++) {
    const a = words[i];
    if (a === '--') { words.slice(i).forEach((_, k) => copy(i + k)); break; }
    if (a.startsWith('--')) {
      const [name, ...value] = a.split('=');
      if (value.length && longBools.includes(name)) return null;
      copy(i);
      if (!value.length && longTakes.includes(name) && i + 1 < words.length) valueAt(++i);
      continue;
    }
    if (!/^-./.test(a)) { copy(i); continue; }
    for (let k = 1; k < a.length; k++) {
      const c = a[k]; const rest = a.slice(k + 1);
      if (takes.includes(c)) {
        copy(i, `-${c}`);
        if (rest) valueAt(i, rest.length > 1 && rest[0] === '=' ? rest.slice(1) : rest);
        else if (i + 1 < words.length) valueAt(++i);
        break;
      }
      if (!bools.includes(c) || (rest.length > 1 && rest[0] === '=')) return null;
      copy(i, `-${c}`);
    }
  }
  return { words: w, dynamic: d, values: vals };
}

// git takes any unique prefix of a long option (--mirr is --mirror); gh does not. This writes a prefix of a name the
// checks read as that name. Every name is a real option of the command, so a prefix the table cannot settle to one
// name is one git refuses as ambiguous, and taking the first refuses nothing git would run. The word a value option
// takes (after -m, --message, or a group ending in a value letter like -am, not -Sm) is copied as it is. `options` is
// the words that are options, without those values or anything after a bare --.
export function expandLong(words, { names, takes, letters, optional = '' }) {
  const out = []; const options = [];
  const ends = new RegExp(`^-[^-${letters}${optional}]*[${letters}]$`);
  for (let i = 0; i < words.length; i++) {
    const a = words[i];
    if (a === '--') { out.push(...words.slice(i)); break; }
    const m = /^--([a-z][a-z-]*)(=[\s\S]*)?$/.exec(a);
    const full = m && !names.includes(`--${m[1]}`) ? names.find((n) => n.startsWith(`--${m[1]}`)) : undefined;
    const word = full ? full + (m[2] ?? '') : a;
    out.push(word); options.push(word);
    if ((takes.includes(word) || ends.test(word)) && i + 1 < words.length) out.push(words[++i]);
  }
  return { words: out, options };
}
// letters: a short option whose value is the rest of the word or the next word; optional: one whose value can only be
// attached (-Sm signs with key m), so a group with it before a value letter takes no next word.
const GIT_FLAGS = {
  commit: { names: ['--no-verify', '--author', '--message', '--file', '--amend', '--all'], letters: 'mFcCt', optional: 'Su',
    takes: ['-m', '-F', '-c', '-C', '-t', '--message', '--file', '--author', '--template', '--reuse-message', '--reedit-message', '--date', '--fixup', '--squash', '--cleanup', '--trailer', '--pathspec-from-file'] },
  push: { names: ['--force', '--force-with-lease', '--force-if-includes', '--mirror', '--all', '--no-verify'], letters: 'o',
    takes: ['-o', '--repo', '--receive-pack', '--exec', '--push-option'] },
  merge: { names: ['--squash'], letters: 'mFsX', optional: 'S', takes: ['-m', '-F', '-s', '-X', '--message', '--file', '--strategy', '--strategy-option', '--into-name', '--cleanup'] },
  pull: { names: ['--squash'], letters: 'sXo', optional: 'Srj', takes: ['-s', '-X', '--strategy', '--strategy-option', '--server-option', '--upload-pack', '--depth', '--shallow-since', '--shallow-exclude'] },
};
// gh's flags per command, from gh <cmd> --help (gh 2.89.0); -h and --help print help and send nothing.
const GH_API_FLAGS = { bools: 'ih', takes: 'fFXHqtp', longBools: ['--include', '--paginate', '--silent', '--slurp', '--verbose', '--help'],
  longTakes: ['--method', '--field', '--raw-field', '--header', '--input', '--jq', '--template', '--cache', '--preview', '--hostname'] };
const GH_PR_FLAGS = {
  merge: { bools: 'dmrsh', takes: 'AbFtR', longBools: ['--admin', '--auto', '--delete-branch', '--disable-auto', '--merge', '--rebase', '--squash', '--help'],
    longTakes: ['--author-email', '--body', '--body-file', '--match-head-commit', '--subject', '--repo'] },
  ready: { bools: 'h', takes: 'R', longBools: ['--undo', '--help'], longTakes: ['--repo'] },
};
const REPO_WORD = /^(-R.+|--repo=[\s\S]*)$/;

const has = (args, ...flags) => args.some((a) => flags.some((f) => a === f || a.startsWith(`${f}=`)));
const withoutRepo = (args) => args.filter((a, i) => !/^(-R|--repo)$/.test(a) && !/^(-R.|--repo=)/.test(a) && !/^(-R|--repo)$/.test(args[i - 1] ?? ''));
const shortFlag = (args, letter) => args.some((a) => new RegExp(`^-[a-zA-Z]*${letter}[a-zA-Z]*$`).test(a));

export function section(body, heading) {
  const m = new RegExp(`^##\\s+${heading}\\b[^\\n]*\\n?([\\s\\S]*?)(?=^##\\s|(?![\\s\\S]))`, 'im').exec(body ?? '');
  return m ? m[1] : null;
}
export function laneOf(body) {
  const m = /\b([123])\b/.exec(section(body, 'Lane') ?? '');
  return m ? Number(m[1]) : 3;
}

// What CLAUDE.md fills in: the commit author, the owner's name on the last line and two Settings numbers.
export function ownerRules(claudeMd) {
  const text = claudeMd ?? '';
  const author = /authored by ([^<\n]+?)\s*<([^>\s]+)>/.exec(text);
  const owner = /Requested by \*\*([^*\n]+)\*\*/.exec(text);
  const num = (re) => { const m = re.exec(text); return m ? Number(m[1]) : null; };
  return {
    author: author && !author[1].includes('[') ? { name: author[1].trim(), email: author[2] } : null,
    owner: owner && !owner[1].includes('[') ? owner[1].trim() : null,
    openPrs: num(/Pull requests open: (\d+)/),
    flakyCap: num(/Flaky cap: (\d+)/),
  };
}

// A verdict on `sha` still counts for `head` when every commit between them on the first-parent line is notes-only
// or a clean merge of the default branch (its tree is the tree git's own merge of its parents gives).
export function covers(cwd, sha, head, notesPaths, mainRef) {
  if (head.startsWith(sha)) return true;
  const from = git(cwd, 'rev-parse', '--verify', '-q', `${sha}^{commit}`);
  const list = from && git(cwd, 'rev-list', '--first-parent', '--parents', `${from}..${head}`);
  if (!list) return false;
  const rows = list.split('\n').map((l) => l.split(' '));
  if (rows.at(-1)[1] !== from) return false;
  return rows.every(([c, p1, p2]) => {
    if (p2) {
      const tree = git(cwd, 'merge-tree', '--write-tree', p1, p2);
      return git(cwd, 'merge-base', '--is-ancestor', p2, mainRef) !== null && tree?.split('\n')[0] === git(cwd, 'rev-parse', `${c}^{tree}`);
    }
    const files = git(cwd, 'diff-tree', '--no-commit-id', '--name-only', '-r', c);
    return files !== null && lines(files).every((f) => matchesAny(f, notesPaths));
  });
}

// GitHub over REST, for when GraphQL (gh pr view, gh pr list, gh repo view) is closed, as it is in a cloud session.
// The slug is the one given (null when it is not owner/repo), else the pull request URL's, else the origin remote's
// last two path parts.
export function slugOf(cwd, repo, pr) {
  const from = (s) => /([^/:\s]+)\/([^/\s]+?)(?:\.git)?\/?$/.exec(s ?? '');
  if (repo) { const m = from(repo); return m ? `${m[1]}/${m[2]}` : null; }
  const m = (/^https?:/.test(String(pr ?? '')) ? from(String(pr).replace(/\/pull\/\d+.*$/, '')) : null) ?? from(git(cwd, 'remote', 'get-url', 'origin'));
  return m ? `${m[1]}/${m[2]}` : null;
}
export const sameSlug = (a, b) => !!a && !!b && a.toLowerCase() === b.toLowerCase();
const hasHooks = (dir) => existsSync(join(dir, '.claude/hooks/rules.mjs')) && existsSync(join(dir, '.git'));
const real = (dir) => { try { return realpathSync(dir); } catch { return resolve(dir); } };
const restJson = (cwd, ...args) => { const out = sh('gh', ['api', ...args], cwd); try { return out === null ? null : JSON.parse(out); } catch { return null; } };
const allPages = (cwd, path) => restJson(cwd, '--paginate', '--slurp', path)?.flat() ?? null;
const byRest = (c) => ({ body: c.body, author: { login: c.user?.login }, authorAssociation: c.author_association });

// The fields gateChecks reads, from gh pr view or else over REST, in gh pr view's shape; null when neither can read it.
export function readPr(cwd, pr, repo) {
  const out = sh('gh', ['pr', 'view', ...(pr ? [String(pr)] : []), ...(repo ? ['-R', repo] : []), '--json', 'number,headRefName,headRefOid,body,comments,reviews,files,isCrossRepository'], cwd);
  if (out !== null) return JSON.parse(out);
  const slug = slugOf(cwd, repo, pr);
  if (!slug) return null;
  let n = pr ? /(\d+)$/.exec(String(pr))?.[1] : null;
  if (!n) {
    const branch = git(cwd, 'branch', '--show-current');
    const open = branch && restJson(cwd, `repos/${slug}/pulls?head=${slug.split('/')[0]}:${encodeURIComponent(branch)}&state=open`);
    n = Array.isArray(open) ? open.find((o) => o.head?.ref === branch)?.number : null;
  }
  const p = n && restJson(cwd, `repos/${slug}/pulls/${n}`);
  if (!p?.head?.sha) return null;
  const comments = allPages(cwd, `repos/${slug}/issues/${n}/comments`);
  const reviews = allPages(cwd, `repos/${slug}/pulls/${n}/reviews`);
  const files = allPages(cwd, `repos/${slug}/pulls/${n}/files`);
  if (!comments || !reviews || !files) return null;
  return {
    number: p.number, headRefName: p.head.ref, headRefOid: p.head.sha, body: p.body ?? '',
    comments: comments.map((c) => ({ ...byRest(c), createdAt: c.created_at })),
    reviews: reviews.map((r) => ({ ...byRest(r), submittedAt: r.submitted_at })),
    files: files.map((f) => ({ path: f.filename })),
    // A fork, or a head repository that is gone, is cross-repository; only this repo's own branch is not.
    isCrossRepository: !sameSlug(p.head.repo?.full_name, p.base?.repo?.full_name),
  };
}

export const liveFile = (branch) => `docs/superpowers/live/${branch.replaceAll('/', '-')}.md`;
const LIVE_LINES = [/task/i, /last commit/i, /next step/i, /open decisions?/i];

// ---- The checks. Each calls refuse(check, reason) for what its rule forbids. ----

function commitChecks(ctx, args, options, env, gitOpts, heredoc, refuse) {
  const { cwd, rules, cfg } = ctx;
  // -n in a group counts until a letter that takes the rest of the word as its value (-anm yes, -mn and -Sn no). A
  // value word (-m "- one") is not an option.
  if (has(options, '--no-verify') || options.some((a) => /^-[^-mFcCtSu]*n/.test(a))) refuse('bypassFlags', 'Commit without --no-verify: the checks it skips are the rules.');
  const want = rules.author;
  if (!want) refuse('identity', 'CLAUDE.md names no commit author (Identity): fill it in as Name <email> first.');
  else {
    const opt = (k) => gitOpts.map((o) => o.split('=')).find(([key]) => key === k)?.slice(1).join('=');
    const given = /^(.*?)\s*<([^>]+)>/.exec(values(args, null, '--author').at(-1) ?? '');
    const name = opt('user.name') ?? git(cwd, 'config', 'user.name');
    const email = opt('user.email') ?? git(cwd, 'config', 'user.email');
    const people = [['author', given?.[1] ?? env.GIT_AUTHOR_NAME ?? name, given?.[2] ?? env.GIT_AUTHOR_EMAIL ?? email],
      ['committer', env.GIT_COMMITTER_NAME ?? name, env.GIT_COMMITTER_EMAIL ?? email]];
    for (const [role, n, e] of people)
      if (n !== want.name || e?.toLowerCase() !== want.email.toLowerCase())
        refuse('identity', `The commit's ${role} is ${n} <${e}>; CLAUDE.md says ${want.name} <${want.email}>. Use git -c user.name=... -c user.email=... commit.`);
  }
  const parts = [...values(args, '-m', '--message'), ...values(args, '-F', '--file').map((f) => (f === '-' ? heredoc : readText(resolve(cwd, f)) ?? ''))];
  const message = parts.length ? parts.join('\n\n') : has(args, '--amend') ? git(cwd, 'log', '-1', '--format=%B') : null;
  if (message === null) refuse('checked', 'Give the commit message with -m or -F, so the hooks can read its Checked: line.');
  else {
    if (ATTRIBUTION.some((re) => re.test(message))) refuse('attribution', 'Take the Claude co-author, Claude-Session or "Generated with" line out of the commit message.');
    if (!/^Checked: \S/m.test(message)) refuse('checked', 'Every commit carries a Checked: line naming what ran, or "Checked: none (<reason>)".');
  }
  const branch = git(cwd, 'branch', '--show-current');
  const live = branch ? readText(join(cwd, liveFile(branch))) : null;
  if (live !== null && LIVE_LINES.some((re) => !re.test(live)))
    refuse('liveState', `${liveFile(branch)} needs its four lines: current task, last commit, next step, open decisions.`);
  const dir = join(cwd, 'docs/superpowers/flaky');
  if (rules.flakyCap !== null && existsSync(dir)) {
    const open = readdirSync(dir).filter((f) => f.endsWith('.md') && !/^[ \t]*(?:[-*+][ \t]+)?Closed:/m.test(readText(join(dir, f)) ?? '')).length;
    const staged = lines(git(cwd, 'diff', '--cached', '--name-only'));
    if (has(args, '--all') || shortFlag(args, 'a')) staged.push(...lines(git(cwd, 'diff', '--name-only')));
    const feature = staged.some((f) => matchesAny(f, cfg.flakyCap?.featurePaths)) && !staged.some((f) => f.startsWith('docs/superpowers/flaky/'));
    if (open > rules.flakyCap && feature) refuse('flakyCap', `${open} open flakes is over the flaky cap of ${rules.flakyCap}: new feature work waits until the flakes are under it.`);
  }
}

function pushChecks(ctx, args, refuse) {
  const { cwd, main } = ctx;
  const refs = args.filter((a) => !a.startsWith('-')).slice(1);
  if (has(args, '--force', '--force-with-lease', '--force-if-includes', '--mirror') || (shortFlag(args, 'f')) || refs.some((r) => r.startsWith('+')))
    refuse('forcePush', 'Never force-push. Merge the remote branch in instead.');
  if (has(args, '--no-verify')) refuse('bypassFlags', 'Push without --no-verify.');
  const current = git(cwd, 'branch', '--show-current');
  const targets = refs.length ? refs.map((r) => { const d = r.replace(/^\+/, '').split(':').at(-1); return d === 'HEAD' ? current : d; }) : [current];
  if (has(args, '--all') || targets.some((t) => t?.replace(/^refs\/heads\//, '') === main))
    refuse('defaultBranchPush', `Never push to ${main}: open a pull request.`);
}

function bodyChecks(ctx, body, refuse) {
  if (body === null) return refuse('prBody', 'Give the pull request body with --body or --body-file, so the hooks can read it.');
  const missing = ['Lane', 'Acceptance criteria', 'Reaches'].filter((h) => section(body, h) === null);
  if (missing.length) refuse('prBody', `The pull request body needs ${missing.map((h) => `## ${h}`).join(', ')}.`);
  const want = ctx.rules.owner && `Requested by **${ctx.rules.owner}**`;
  if (!want) refuse('prBody', 'CLAUDE.md names no owner for the "Requested by" line (Identity): fill it in first.');
  else if (body.trimEnd().split('\n').at(-1).trim() !== want) refuse('prBody', `The pull request body's last line must be "${want}".`);
  if (ATTRIBUTION.some((re) => re.test(body))) refuse('attribution', 'Take the Claude co-author, Claude-Session or "Generated with" line out of the body.');
}

// The playable preview link line the preview job writes atop every body (KIT-p). Only a line that ends with the marker
// counts, as the job itself reads it. Not on create: the job adds the line once the pull request is open.
const hasLinkLine = (body, marker) => (body ?? '').split(/\r?\n/).some((line) => line.trimEnd().endsWith(marker));

// Ready and merge: the body on GitHub has the line.
function previewLinkCheck(ctx, body, refuse) {
  const marker = ctx.cfg.previewLink?.marker;
  if (marker && !hasLinkLine(body, marker))
    refuse('previewLink', 'The pull request body has no playable preview link line yet. The preview job writes it: wait for its run. If the run failed, fix the preview and report it; never write the line by hand. If you pasted the preview link into the body yourself, remove it and push again, so the job can add its line.');
}

// A body edit: refused only when it drops a line the body on GitHub has now. An edit that keeps a line cannot drop one,
// so GitHub is read only when the new body has none; when it cannot be read, the edit is refused.
function previewLinkEdit(ctx, pr, repo, body, refuse) {
  const marker = ctx.cfg.previewLink?.marker;
  if (!marker || body === null || hasLinkLine(body, marker)) return;
  const p = readPr(ctx.cwd, pr, repo);
  if (p === null) return refuse('previewLink', 'Could not read the pull request (gh pr view and the REST API both failed), so the hooks cannot tell whether this edit drops its preview link line.');
  if (hasLinkLine(p.body, marker))
    refuse('previewLink', `This edit drops the playable preview link line (the line ending with ${marker}). Start from the body on GitHub now and leave that line as it is.`);
}

function createChecks(ctx, body, draft, repo, refuse) {
  bodyChecks(ctx, body, refuse);
  // "Private repos use no draft rule for lane 1" (release, Fast CI).
  const privateRepo = () => (sh('gh', ['repo', 'view', ...(repo ? [repo] : []), '--json', 'isPrivate', '--jq', '.isPrivate'], ctx.cwd)
    ?? sh('gh', ['api', `repos/${slugOf(ctx.cwd, repo)}`, '--jq', '.private'], ctx.cwd)) === 'true';
  if (!draft && !(laneOf(body) === 1 && privateRepo())) refuse('drafts', 'Open every pull request as a draft (--draft).');
  const limit = ctx.rules.openPrs;
  if (limit === null) return;
  const out = sh('gh', ['pr', 'list', '--state', 'open', '--json', 'number', '--limit', '200', ...(repo ? ['-R', repo] : [])], ctx.cwd);
  const open = out !== null ? JSON.parse(out).length : allPages(ctx.cwd, `repos/${slugOf(ctx.cwd, repo)}/pulls?state=open&per_page=100`)?.length ?? null;
  if (open === null) refuse('openPrs', 'Could not count the open pull requests (gh pr list and the REST API both failed).');
  else if (open >= limit) refuse('openPrs', `${open} pull requests are open and the limit is ${limit}: merge or close one first.`);
}

// A verdict counts only from a login on prFlow.reviewers whose account also belongs to the repo, so a stranger's
// comment on a public repo (or a renamed login taken by someone else) is just a comment.
const MEMBERS = ['OWNER', 'MEMBER', 'COLLABORATOR'];
const trusted = (c, reviewers) => reviewers.includes((c.author?.login ?? '').toLowerCase()) && MEMBERS.includes(c.authorAssociation);

// Line 1 of each audit file the pull request changes, read at the head. It counts only on a branch of this repo, when
// the file's last commit on the branch is by the CLAUDE.md author and changes nothing but audit files; its time is that
// commit's, which its writer picks, so it is never compared with a comment's.
function fileVerdicts(ctx, p, head, mainRef) {
  const { cwd, cfg, rules } = ctx;
  const paths = cfg.prFlow?.verdictPaths;
  if (p.isCrossRepository !== false || !rules.author) return [];
  return (p.files ?? []).map((f) => f.path).filter((f) => matchesAny(f, paths)).flatMap((path) => {
    const [sha, name, email, at] = git(cwd, 'log', '-1', '--format=%H%n%an%n%ae%n%cI', `${mainRef}..${head}`, '--', path)?.split('\n') ?? [];
    const changed = sha ? lines(git(cwd, 'diff-tree', '--no-commit-id', '--name-only', '-r', sha)) : [];
    const text = git(cwd, 'show', `${head}:${path}`);
    const counts = name === rules.author.name && email?.toLowerCase() === rules.author.email.toLowerCase() && at && text !== null
      && changed.length > 0 && changed.every((f) => matchesAny(f, paths));
    return counts ? [{ at: Date.parse(at), line: text.split('\n')[0] }] : [];
  });
}

// Marking ready, merging and auto-merge: the review on the head, the live file gone, and every changed picture approved.
function gateChecks(ctx, pr, repo, merging, refuse) {
  const { cwd, cfg, main } = ctx;
  const p = readPr(cwd, pr, repo);
  if (p === null) return refuse('prFlow', 'Could not read the pull request (gh pr view and the REST API both failed), so it cannot go ready or merge.');
  const head = p.headRefOid; const short = head.slice(0, 7);
  git(cwd, 'fetch', '-q', 'origin', head, main);
  const mainRef = git(cwd, 'rev-parse', '--verify', '-q', `origin/${main}`) ? `origin/${main}` : main;
  const listed = cfg.prFlow?.reviewers;
  const reviewers = (Array.isArray(listed) ? listed : []).filter((r) => typeof r === 'string' && r).map((r) => r.toLowerCase());
  // Each source gives its own newest verdict that covers the head: the comments on GitHub's clock, the audit files on
  // their commits' (FAIL first on a tie). The verdict is a FAIL when either is, else a PASS when either is, else null;
  // prFlow and planAudit read the same one.
  const covering = (list) => list.find((v) => covers(cwd, v.m[1], head, cfg.prFlow?.notesPaths, mainRef));
  const newestVerdict = () => {
    const fromComments = covering([...(p.comments ?? []), ...(p.reviews ?? [])].filter((c) => trusted(c, reviewers))
      .map((c) => ({ at: c.createdAt ?? c.submittedAt ?? '', m: VERDICT.exec((c.body ?? '').split('\n')[0]) }))
      .filter((v) => v.m).sort((a, b) => (a.at < b.at ? 1 : -1)));
    const fromFiles = covering(fileVerdicts(ctx, p, head, mainRef).map((v) => ({ at: v.at, m: VERDICT.exec(v.line) }))
      .filter((v) => v.m).sort((a, b) => b.at - a.at || Number(b.m[2] === 'FAIL') - Number(a.m[2] === 'FAIL')));
    const found = [fromComments, fromFiles].filter(Boolean);
    return (found.find((v) => v.m[2] !== 'PASS') ?? found[0])?.m ?? null;
  };
  if (laneOf(p.body) >= 2 && !reviewers.length) refuse('prFlow', 'rules.json names no trusted reviewer (prFlow.reviewers), so no verdict can count.');
  else if (laneOf(p.body) >= 2) {
    const newest = newestVerdict();
    if (!newest) refuse('prFlow', `Lane ${laneOf(p.body)} needs a PASS naming ${short} in an audit file this pull request changes, or a comment: have the same reviewer re-read ${short}.`);
    else if (newest[2] !== 'PASS') refuse('prFlow', `The newest verdict on ${short}, in an audit file or a comment, is FAIL: fix the findings and have the same reviewer re-read the new head.`);
  }
  // A spec or plan goes ready or merges only on its plan audit's PASS, in every lane (KIT-a).
  const plans = (p.files ?? []).map((f) => f.path).filter((f) => matchesAny(f, cfg.planAudit?.paths));
  if (plans.length && newestVerdict()?.[2] !== 'PASS')
    refuse('planAudit', `This pull request changes a spec or plan (${plans.slice(0, 3).join(', ')}): it needs its plan audit's PASS naming ${short} before it goes ready or merges.`);
  previewLinkCheck(ctx, p.body ?? '', refuse);
  if (git(cwd, 'cat-file', '-e', `${head}:${liveFile(p.headRefName)}`) !== null)
    refuse('liveState', `Delete ${liveFile(p.headRefName)} in the last commit before the review or the merge.`);
  const pictures = (p.files ?? []).map((f) => f.path).filter((f) => matchesAny(f, cfg.pictures?.paths));
  if (merging && pictures.length) {
    const approved = section(git(cwd, 'show', `${mainRef}:docs/superpowers/history.md`), 'Approved screens') ?? '';
    if (!approved.includes(`#${p.number}`) || !approved.includes(short))
      refuse('pictures', `This pull request changes pictures (${pictures.slice(0, 3).join(', ')}), and "Approved screens" in history.md on ${main} names no approval of #${p.number} at ${short}.`);
  }
}

// The commands that run the command after them, and their options: those that stand alone, and those that take a
// value (GNU and BSD spellings). `env -S` splits its value into words again; `timeout` takes a duration first.
const WRAPPERS = {
  env: { flags: ['-i', '-', '-0', '-v', '--ignore-environment', '--null', '--debug'], values: ['-u', '--unset', '-C', '--chdir', '-P', '-L', '-U'], split: ['-S', '--split-string'] },
  sudo: { flags: ['-E', '-H', '-n', '-S', '--preserve-env', '--set-home', '--non-interactive', '--stdin'], values: ['-u', '-g', '-C', '-h', '-p', '-D', '--user', '--group'] },
  command: { flags: ['-p'], query: ['-v', '-V'] }, exec: { flags: ['-c', '-l'], values: ['-a'] }, nohup: {}, time: { flags: ['-p'] },
  nice: { values: ['-n', '--adjustment'] },
  timeout: { flags: ['--foreground', '--preserve-status', '-v', '--verbose'], values: ['-s', '-k', '--signal', '--kill-after'], operands: 1 },
};

// Strips NAME=value words and wrappers from the front of a simple command. Null when an option of a wrapper that can
// take values cannot be read and a gh or git word follows, since the hooks cannot tell where the real command starts.
const STRICT = ['env', 'sudo', 'exec', 'nice', 'timeout'];
export function unwrap(words, dynamic, cwd) {
  let w = [...words]; let d = [...dynamic]; const env = {};
  const shift = () => { d.shift(); return w.shift(); };
  for (;;) {
    if (/^\w+=/.test(w[0] ?? '')) { const [k, ...v] = shift().split('='); env[k] = v.join('='); continue; }
    const wrapper = w[0];
    if (!Object.hasOwn(WRAPPERS, wrapper)) return { words: w, dynamic: d, env, cwd };
    const spec = WRAPPERS[wrapper];
    shift();
    while (w.length && w[0].startsWith('-')) {
      const a = shift();
      if (a === '--') break;
      if (spec.flags?.includes(a)) continue;
      if (spec.query?.includes(a)) return { words: [], dynamic: [], env, cwd }; // command -v runs nothing
      const long = /^(--[\w-]+)=([\s\S]*)$/.exec(a);
      const name = long ? long[1] : a.startsWith('--') ? a : a.slice(0, 2);
      const inline = long ? long[2] : !a.startsWith('--') && a.length > 2 ? a.slice(2) : undefined;
      if (spec.values?.includes(name)) {
        const value = inline ?? shift() ?? '';
        if (wrapper === 'env' && ['-C', '--chdir'].includes(name)) cwd = resolve(cwd, value);
      } else if (spec.split?.includes(name)) {
        const dyn = inline === undefined ? d[0] : false; const value = inline ?? shift() ?? '';
        const parts = parseShell(value).flatMap((c) => c.words.map((word, i) => [word, dyn || c.dynamic[i]]));
        w = [...parts.map((p) => p[0]), ...w]; d = [...parts.map((p) => p[1]), ...d];
      } else if (STRICT.includes(wrapper)) return w.some((x) => x === 'gh' || x === 'git') ? null : { words: [], dynamic: [], env, cwd };
    }
    for (let k = 0; k < (spec.operands ?? 0); k++) shift();
  }
}

function bashChecks(ctx, command, refuse) {
  let cwd = ctx.cwd;
  for (const cmd of parseShell(command)) {
    const { heredoc, heredocDynamic, stdinOther } = cmd;
    const plain = unwrap(cmd.words, cmd.dynamic, cwd);
    if (plain === null) { refuse('prFlow', `The hooks cannot read where this command starts (an option of env, sudo, nice or timeout they do not know), ${UNSEEN}`); continue; }
    const { words: w, dynamic: d, env } = plain; const at = plain.cwd;
    if (w[0] === 'cd') { cwd = resolve(at, w[1] ?? homedir()); continue; }
    if (w[0] === 'git') {
      const gitOpts = []; let i = 1; let dir = at;
      for (; i < w.length && w[i].startsWith('-'); i++) {
        if (w[i] === '-C') dir = resolve(dir, w[++i]); else if (w[i] === '-c') gitOpts.push(w[++i]);
      }
      const top = git(dir, 'rev-parse', '--show-toplevel');
      if (top !== ctx.root) { if (top) ctx.handoff({ dir: top }); continue; } // that repo's own hooks judge it
      const here = { ...ctx, cwd: dir };
      const { words: args, options } = Object.hasOwn(GIT_FLAGS, w[i]) ? expandLong(w.slice(i + 1), GIT_FLAGS[w[i]]) : { words: w.slice(i + 1) };
      if (w[i] === 'commit') commitChecks(here, args, options, env, gitOpts, heredoc, refuse);
      if (w[i] === 'push') pushChecks(here, args, refuse);
      if (['merge', 'pull'].includes(w[i]) && has(args, '--squash')) refuse('mergeMethod', 'Merge with a merge commit, never a squash.');
    }
    if (w[0] !== 'gh') continue;
    // cobra hands a flag written before api or pr to it (gh -XPUT api … is a PUT, gh -sd pr merge 5 a squash).
    if (w[1]?.startsWith('-') && w.slice(2).some((a) => !a.startsWith('-'))) {
      refuse('prFlow', `The hooks cannot read a flag written before the gh command: write it after the command, ${UNSEEN}`); continue;
    }
    // cobra gives flags written before the subcommand to the subcommand (gh pr -dm merge 5 is a merge), so before a
    // gated one only -R may stand. After it, the words are spelled out, so -dRo/sib names o/sib.
    if (w[1] === 'pr' && w.slice(2).some((a) => a === 'merge' || a === 'ready')) {
      const subAt = w.findIndex((a, k) => k > 1 && !a.startsWith('-') && !/^(-R|--repo)$/.test(w[k - 1]));
      if (w.slice(2, subAt < 0 ? w.length : subAt).some((a) => a.startsWith('-') && !/^(-R|--repo)$/.test(a) && !REPO_WORD.test(a))) {
        refuse('prFlow', `The hooks cannot read a flag written before the gh pr subcommand: write it after the subcommand, ${UNSEEN}`); continue;
      }
      const table = Object.hasOwn(GH_PR_FLAGS, w[subAt]) ? GH_PR_FLAGS[w[subAt]] : null;
      const spelled = table && expandShort(w.slice(subAt + 1), d.slice(subAt + 1), table);
      if (table && !spelled) { refuse('prFlow', `The hooks cannot read the flags of this gh pr ${w[subAt]} (a letter gh does not have, or a flag given =value), ${UNSEEN}`); continue; }
      // The word a flag takes is its value (-t --disable-auto is a title): only -R's is read, so the rest go, flag and all.
      if (spelled) {
        const drop = new Set(spelled.values.filter((k) => !/^(-R|--repo)$/.test(spelled.words[k - 1])).flatMap((k) => [k - 1, k]));
        const keep = (_, k) => !drop.has(k);
        w.splice(subAt + 1, Infinity, ...spelled.words.filter(keep)); d.splice(subAt + 1, Infinity, ...spelled.dynamic.filter(keep));
      }
    }
    // gh takes -R before the subcommand too (gh pr -R o/r merge 7), so the subcommand is the first other word.
    const args = w[1] === 'api' ? w.slice(2) : withoutRepo(w.slice(2));
    const top = git(at, 'rev-parse', '--show-toplevel'); const inRepo = top === ctx.root;
    const here = { ...ctx, cwd: inRepo ? at : ctx.root };
    // gh api names its repository in the endpoint, not in -R or the folder, so it is judged from any folder.
    if (w[1] === 'api') { apiChecks(here, at, inRepo, env.GH_REPO, args, d.slice(2), heredoc && !heredocDynamic && !stdinOther ? heredoc : null, refuse); continue; }
    // The repo gh acts on: -R, else GH_REPO, else a pull request URL, else the folder's.
    const url = args.find((a) => /^https?:/.test(a) && PR_REF.test(a));
    const named = values(w.slice(2), '-R', '--repo').at(-1) ?? env.GH_REPO;
    let slug = named ? slugOf(at, named) : url ? slugOf(at, null, url) : null;
    if (!slug && !inRepo) {
      if (top && hasHooks(top)) { ctx.handoff({ dir: top }); continue; }
      slug = top ? slugOf(top) : null; // a folder with no hooks is judged by the hooks of the repo its origin names
      if (!slug) continue;
      // With no number, the hooks would read the pull request of another checkout's branch, not this folder's.
      if (w[1] === 'pr' && ['ready', 'merge'].includes(args[0]) && !args.some((a) => PR_REF.test(a)))
        { refuse('prFlow', 'Name the pull request (gh pr merge <number>) when the folder is not one of the repos with hooks.'); continue; }
    }
    if (slug && !sameSlug(slug, slugOf(ctx.root))) { ctx.handoff({ slug, gated: w[1] === 'pr' && ['ready', 'merge'].includes(args[0]) }); continue; }
    const repo = slug ? slugOf(ctx.root) : undefined;
    if (w[1] === 'pr') {
      const sub = args.shift(); const pr = args.find((a) => PR_REF.test(a));
      const file = values(args, '-F', '--body-file').at(-1);
      const body = values(args, '-b', '--body').at(-1) ?? (file === undefined ? null : file === '-' ? heredoc : readText(resolve(at, file)));
      if (sub === 'create') createChecks(here, body, has(args, '--draft') || shortFlag(args, 'd'), repo, refuse);
      if (sub === 'edit' && body !== null) { bodyChecks(here, body, refuse); previewLinkEdit(here, pr, repo, body, refuse); }
      if (sub === 'ready' && !has(args, '--undo')) gateChecks(here, pr, repo, false, refuse);
      if (sub === 'merge' && !has(args, '--disable-auto')) {
        if (!(has(args, '--merge') || shortFlag(args, 'm')) || has(args, '--squash', '--rebase') || shortFlag(args, 's') || shortFlag(args, 'r'))
          refuse('mergeMethod', 'Merge with a merge commit: gh pr merge --merge.');
        if (has(args, '--admin')) refuse('bypassFlags', 'Never merge with --admin: it skips the required checks.');
        gateChecks(here, pr, repo, true, refuse);
      }
    }
  }
}

// gh api around gh pr and git push. Fail closed: only a call the hooks can read plainly goes on. A query, a field key,
// an endpoint or a word they cannot read (a shell variable, a command, stdin that is not the heredoc, a missing file)
// is refused. Merges and mark-ready meet the same enforced checks as gh pr, since bypassFlags may only observe.
const API_VALUE_FLAGS = /^(-[XfFHqtp]|--method|--field|--raw-field|--header|--input|--jq|--template|--cache|--preview|--hostname)$/;
const GATED_MUTATIONS = /\b(mergePullRequest|enablePullRequestAutoMerge|markPullRequestReadyForReview)\b/;
const PR_MUTATIONS = /\b(createPullRequest|updatePullRequest|createRef|updateRef|deleteRef)\b/;
const GATED_REST = /^(?:repos\/)?([^/]+)\/([^/]+)\/pulls\/(\d+)\/(merge|ccr\/auto_merge|ccr\/ready_for_review)$/;
// Four plain pull request steps that hosts refusing GraphQL can take only over REST: back to draft, mark a review note
// done, ask for a review, answer a review note. POST or PUT only (owner card D2, 2026-12-08 15:35 UTC).
const PLAIN_PR_WRITES = /^repos\/[^/]+\/[^/]+\/pulls\/\d+\/(ccr\/convert_to_draft|ccr\/comments\/\d+\/resolve|requested_reviewers|comments\/\d+\/replies)$/;
const CREATE_FIELDS = ['title', 'head', 'head_repo', 'base', 'body', 'draft', 'maintainer_can_modify'];
// The only fields a session may change on its own open pull request over REST (the owner's card, 2026-12-04 15:39 UTC).
const EDIT_FIELDS = ['title', 'body'];
const AROUND = 'Use gh pr and git push for pull requests, merges and branches, so the hooks can check them.';
const UNSEEN = 'so they cannot check the review a merge needs. Write it out in the command (a variable in double quotes), or use gh pr merge --merge.';

// The route GitHub serves for an endpoint: no scheme or host, query or fragment, %xx decoded, single slashes, no
// leading api/v3. Null when it cannot be decoded.
export function apiPath(endpoint) {
  let p = endpoint.replace(/^https?:\/\/[^/]*/i, '').replace(/[?#][\s\S]*$/, '');
  try { p = decodeURIComponent(p); } catch { return null; }
  return p.replace(/\/{2,}/g, '/').replace(/^\/|\/$/g, '').replace(/^api\/v3\//, '');
}

function apiChecks(ctx, cwd, inRepo, ghRepo, given, givenDynamic, stdin, refuse) {
  const spelled = expandShort(given, givenDynamic, GH_API_FLAGS);
  if (!spelled) return refuse('prFlow', `The hooks cannot read the flags of this gh api call (a letter gh does not have, or a flag given =value), ${UNSEEN}`);
  const { words: args, dynamic } = spelled;
  let endpoint = null; let endpointDyn = false; let method = null; let methodDyn = false;
  let unreadable = dynamic.includes('split');
  const fields = []; const inputs = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i]; let flag = a; let value; const long = /^(--[\w-]+)=([\s\S]*)$/.exec(a);
    if (long && API_VALUE_FLAGS.test(long[1])) [, flag, value] = long;
    else if (API_VALUE_FLAGS.test(a)) value = args[++i] ?? '';
    else if (a.startsWith('-')) { unreadable ||= !!dynamic[i]; continue; }
    else if (endpoint === null) { endpoint = a; endpointDyn = !!dynamic[i]; continue; }
    else { unreadable ||= !!dynamic[i]; continue; }
    const dyn = !!dynamic[i];
    if (/^(-f|-F|--field|--raw-field)$/.test(flag)) {
      const [key, ...rest] = value.split('=');
      // A key is a plain name, maybe with [] parts; anything else may be a shell trick the hooks do not follow.
      if (!/^[\w-]+(\[[\w-]*\])*$/.test(key)) unreadable = true;
      fields.push({ key, value: rest.join('='), raw: flag === '-f' || flag === '--raw-field', dyn });
    }
    if (flag === '-X' || flag === '--method') { method = value.toUpperCase(); methodDyn = dyn; }
    if (flag === '--input') inputs.push({ value, dyn });
  }
  if (unreadable) return refuse('prFlow', `The hooks cannot read this gh api call (a shell variable outside double quotes, a command or a shell list), ${UNSEEN}`);
  const writes = methodDyn || (method ? method !== 'GET' : fields.length + inputs.length > 0);
  const path = endpoint === null || endpointDyn ? null : apiPath(endpoint);
  const read = (file, dyn) => (dyn ? null : file === '-' ? stdin : readText(resolve(cwd, file)));
  if (path === 'graphql' || path?.endsWith('/graphql')) {
    const texts = fields.filter((f) => f.key === 'query').map((f) => (f.dyn ? null : !f.raw && f.value.startsWith('@') ? read(f.value.slice(1), false) : f.value));
    // --input is a JSON body, and GitHub reads its \u escapes as letters, so the hooks read the decoded query.
    for (const input of inputs) { try { const q = JSON.parse(read(input.value, input.dyn)).query; texts.push(typeof q === 'string' ? q : null); } catch { texts.push(null); } }
    const text = texts.join('\n');
    if (texts.includes(null)) refuse('prFlow', `The hooks cannot read this GraphQL query (a shell variable, a command, a pipe or a missing file), ${UNSEEN}`);
    else if (GATED_MUTATIONS.test(text)) refuse('prFlow', 'A GraphQL merge or mark-ready names no pull request number, so the hooks cannot check its review. Use gh pr merge --merge or gh pr ready.');
    else if (PR_MUTATIONS.test(text)) refuse('bypassFlags', AROUND);
    return;
  }
  if (!writes) return;
  if (path === null) return refuse('prFlow', `The hooks cannot read where this gh api call writes (a shell variable or a command), ${UNSEEN}`);
  const gated = GATED_REST.exec(path);
  // A route that names a pull request merge or mark-ready in a shape the gate does not know is refused, not guessed.
  if (!gated && /(^|\/)pulls\//.test(path) && /merge|ready_for_review/.test(path))
    return refuse('prFlow', `The hooks do not know the route ${path}, ${UNSEEN}`);
  const [, owner, name, number, action] = gated ?? /^repos\/([^/]+)\/([^/]+)(?:\/|$)/.exec(path) ?? [];
  const off = action === 'ccr/auto_merge' && method === 'DELETE'; // turning auto-merge off, like gh pr merge --disable-auto
  // gh fills {owner}/{repo} and :owner/:repo from GH_REPO, else the folder's repository; a placeholder that cannot be
  // filled is refused. A route on another repository is handed to that repository's own hooks.
  if (owner) {
    const here = (ghRepo ? slugOf(cwd, ghRepo) : slugOf(cwd))?.split('/') ?? [];
    const fill = (part, key) => (part === `{${key}}` || part === `:${key}` ? here[key === 'owner' ? 0 : 1] : part);
    const slug = [fill(owner, 'owner'), fill(name, 'repo')];
    // Opening a pull request is checked too (below), so a route whose repository cannot be told is refused.
    const opens = /^repos\/[^/]+\/[^/]+\/pulls$/.test(path) && (methodDyn || (method ?? 'POST') === 'POST');
    if (slug.includes(undefined)) return gated || opens ? refuse('prFlow', `The hooks cannot tell which repository ${path} names, ${UNSEEN}`) : undefined;
    if (!sameSlug(slug.join('/'), slugOf(ctx.root))) return ctx.handoff({ slug: slug.join('/'), gated: !!gated && !off });
  }
  // Opening a pull request (POST repos/<owner>/<repo>/pulls) meets the same checks as gh pr create, from any folder,
  // since gh pr create needs GraphQL, which some hosts refuse. Every other write to pulls, merges or refs still goes
  // through gh pr and git push.
  if (!gated && owner && /^repos\/[^/]+\/[^/]+\/pulls$/.test(path) && methodDyn)
    return refuse('prFlow', `The hooks cannot read the method of this gh api call to ${path}, ${UNSEEN}`);
  if (!gated && owner && /^repos\/[^/]+\/[^/]+\/pulls$/.test(path) && (method ?? 'POST') === 'POST') {
    if (inputs.length || endpoint.includes('?'))
      return refuse('prBody', 'Open the pull request with -f and -F fields (-F body=@<file>), with no --input and no ? in the route, so the hooks can read the body.');
    // Only the fields that keep the body the one checked: issue would take the title and body from an issue.
    const other = fields.find((f) => !CREATE_FIELDS.includes(f.key));
    if (other) return refuse('prBody', `Open the pull request without the ${other.key} field, so the body the hooks check is the one used.`);
    if (['body', 'draft'].some((key) => fields.filter((f) => f.key === key).length > 1))
      return refuse('prBody', 'Give body and draft once each, so the hooks read the values gh sends.');
    const last = (key) => fields.filter((f) => f.key === key).at(-1);
    const b = last('body'); const d = last('draft');
    const body = !b || b.dyn ? null : !b.raw && b.value.startsWith('@') ? read(b.value.slice(1), false) : b.value;
    createChecks(ctx, body, !!d && !d.raw && !d.dyn && d.value === 'true', slugOf(ctx.root), refuse);
    return;
  }
  // Editing a pull request's title or body (PATCH repos/<owner>/<repo>/pulls/<n>), since gh pr edit needs GraphQL,
  // which some hosts refuse (the owner's card, 2026-12-04 15:39 UTC: sessions edit the text of pull requests they
  // opened). Only title and body, only on the pull request whose head is this folder's branch, and the new body meets
  // the same checks as one given at create. Closing, reopening or retargeting still goes through gh pr.
  const edit = /^repos\/[^/]+\/[^/]+\/pulls\/(\d+)$/.exec(path);
  if (!gated && owner && edit && method === 'PATCH' && !methodDyn) {
    if (inputs.length || endpoint.includes('?'))
      return refuse('prBody', 'Edit the pull request with -f and -F fields (-F body=@<file>), with no --input and no ? in the route, so the hooks can read it.');
    const other = fields.find((f) => !EDIT_FIELDS.includes(f.key));
    if (other) return refuse('bypassFlags', `Only the title and body of a pull request are edited over gh api, not ${other.key}. ${AROUND}`);
    if (!fields.length) return refuse('prBody', 'Give the title or body to change.');
    if (EDIT_FIELDS.some((key) => fields.filter((f) => f.key === key).length > 1))
      return refuse('prBody', 'Give title and body once each, so the hooks read the values gh sends.');
    const branch = git(ctx.cwd, 'branch', '--show-current');
    const slug = slugOf(ctx.root);
    const pr = restJson(cwd, `repos/${slug}/pulls/${edit[1]}`);
    const head = pr?.head?.ref;
    // The branch must be this repository's own (a fork can use the same name) and the pull request still open (a
    // closed one's branch name can be reused).
    if (!branch || head !== branch || !sameSlug(pr?.head?.repo?.full_name, slug) || pr?.state !== 'open')
      return refuse('prFlow', `Edit only the open pull request this session opened: #${edit[1]} is ${pr?.state ?? 'unreadable'}, from ${pr?.head?.repo?.full_name ?? '?'}:${head ?? '?'}; this folder is ${slug}:${branch || 'no branch'}.`);
    const b = fields.find((f) => f.key === 'body');
    if (b) bodyChecks(ctx, b.dyn ? null : !b.raw && b.value.startsWith('@') ? read(b.value.slice(1), false) : b.value, refuse);
    return;
  }
  if (!gated) {
    if (!inRepo) return;
    // With fields and no -X, gh sends a POST; a method the hooks cannot read stays refused.
    if (PLAIN_PR_WRITES.test(path) && !methodDyn && ['POST', 'PUT'].includes(method ?? 'POST')) return;
    if (/(^|\/)(pulls|merges|git\/refs)(\/|$)/.test(path)) refuse('bypassFlags', AROUND);
    return;
  }
  if (off) return;
  const merging = action !== 'ccr/ready_for_review';
  if (merging) {
    const way = fields.filter((f) => f.key === 'merge_method').at(-1);
    // With --input, gh sends the fields as the query string and the body carries the real merge method.
    if (inputs.length || endpoint.includes('?') || !way || way.dyn || way.value !== 'merge') refuse('mergeMethod', 'Merge with a merge commit: give -f merge_method=merge, with no --input and no ? in the route.');
  }
  gateChecks(ctx, number, slugOf(ctx.root), merging, refuse);
}

function mcpChecks(ctx, tool, input, refuse) {
  const name = tool.split('__').at(-1);
  const repo = input.owner && input.repo ? `${input.owner}/${input.repo}` : null;
  if (!repo) return;
  if (!sameSlug(repo, slugOf(ctx.root))) {
    const gated = ['merge_pull_request', 'enable_pr_auto_merge'].includes(name) || (name === 'update_pull_request' && input.draft === false);
    return ctx.handoff({ slug: repo, gated });
  }
  if (name === 'create_pull_request') createChecks(ctx, input.body ?? null, input.draft === true, repo, refuse);
  if (name === 'update_pull_request') {
    if (input.body !== undefined) { bodyChecks(ctx, input.body, refuse); previewLinkEdit(ctx, input.pullNumber, repo, input.body, refuse); }
    if (input.draft === false) gateChecks(ctx, input.pullNumber, repo, false, refuse);
  }
  if (name === 'merge_pull_request' || name === 'enable_pr_auto_merge') {
    if ((input.merge_method ?? input.mergeMethod ?? '').toLowerCase() !== 'merge') refuse('mergeMethod', 'Merge with a merge commit: merge_method "merge".');
    gateChecks(ctx, input.pullNumber, repo, true, refuse);
  }
  if (['push_files', 'create_or_update_file', 'delete_file'].includes(name)) {
    if (input.branch === ctx.main) refuse('defaultBranchPush', `Never push to ${ctx.main}: open a pull request.`);
    if (ATTRIBUTION.some((re) => re.test(input.message ?? ''))) refuse('attribution', 'Take the Claude co-author, Claude-Session or "Generated with" line out of the commit message.');
    if (!/^Checked: \S/m.test(input.message ?? '')) refuse('checked', 'Every commit carries a Checked: line naming what ran, or "Checked: none (<reason>)".');
  }
}

// ---- Running a hook event. ----

export function context(projectDir) {
  const root = git(projectDir, 'rev-parse', '--show-toplevel');
  if (!root) return null;
  const cfg = JSON.parse(readText(join(root, '.claude/hooks/rules.json')) ?? readText(join(HERE, 'rules.json')) ?? '{}');
  return { root, cwd: root, cfg, gitDir: git(root, 'rev-parse', '--absolute-git-dir'), main: cfg.defaultBranch ?? 'main', rules: ownerRules(readText(join(root, 'CLAUDE.md'))) };
}

// Handing a command to another repo's hooks (Chain of Responsibility). All of one call's handoffs end by the hook's
// start + 20 s whatever the environment says, under the 30 s the settings give the hook.
export const handoffDeadline = (start, value) => start + Math.min(Number(value) > 0 ? Number(value) : 20000, 20000);

// The repos a call's targets name: a folder's top folder with hooks, or every folder next to this repo whose origin
// is the slug. A gated call on a repo of this repo's owner that no folder holds is refused.
function findTargets(ctx, targets, refuse) {
  const own = slugOf(ctx.root);
  let next = null;
  const nextDoor = () => next ??= (() => {
    const parent = dirname(ctx.root);
    try { return readdirSync(parent, { withFileTypes: true }).filter((e) => e.isDirectory() && hasHooks(join(parent, e.name))).map((e) => ({ dir: join(parent, e.name), slug: slugOf(join(parent, e.name)) })); } catch { return []; }
  })();
  const dirs = new Set();
  for (const t of targets) {
    const found = t.dir ? (hasHooks(t.dir) ? [t.dir] : []) : nextDoor().filter((s) => sameSlug(s.slug, t.slug)).map((s) => s.dir);
    if (!found.length && t.slug && t.gated && own && sameSlug(t.slug.split('/')[0], own.split('/')[0]))
      refuse('prFlow', `No copy of ${t.slug} with its hooks sits next to this repo, so its rules cannot check this merge. Clone it next to this one.`);
    for (const dir of found) if (real(dir) !== real(ctx.root)) dirs.add(real(dir));
  }
  return [...dirs];
}

// Runs each repo's hooks on the same input. A run started with --judged hands off nothing: the folders on its list
// are judged by their own runs, and one that is not was not judged, so it is refused rather than run.
function handOff(ctx, dirs, judged, input, refuse) {
  const refusals = [];
  if (judged) {
    for (const dir of dirs) if (!judged.includes(dir)) refuse('hookError', `The rule hooks of ${dir} were not run for this call. Report it; do not work around it.`);
    return refusals;
  }
  const list = [real(ctx.root), ...dirs];
  const deadline = handoffDeadline(STARTED, process.env.KIT_RULES_TIMEOUT_MS);
  for (const dir of dirs) {
    const r = spawnSync(process.execPath, [join(dir, '.claude/hooks/rules.mjs'), '--judged', ...list], { input: JSON.stringify(input), encoding: 'utf8', env: { ...process.env, CLAUDE_PROJECT_DIR: dir }, timeout: Math.max(1, deadline - Date.now()), killSignal: 'SIGKILL' });
    if (r.status === 2) {
      const said = lines((r.stderr ?? '').replace(/^Refused by the rule hooks:\n/, '')).map((l) => `${dir}: ${l.replace(/^- /, '')}`);
      refusals.push(...(said.length ? said : [`${dir}: the rule hooks of ${dir} refused this call.`]));
    }
    else if (r.status !== 0) refuse('hookError', `The rule hooks of ${dir} could not run (${r.error?.message ?? (r.signal ? `stopped by ${r.signal}` : `exit ${r.status}`)}). Report it; do not work around it.`);
  }
  return refusals;
}

export function judge(input, judged = null) {
  const ctx = context(process.env.CLAUDE_PROJECT_DIR || input.cwd || process.cwd());
  if (!ctx) return { code: 0 };
  const refusals = []; const observed = []; const targets = [];
  const refuse = (check, reason) => {
    const mode = ctx.cfg[check]?.mode ?? 'enforce';
    if (mode === 'enforce') refusals.push(`${check}: ${reason}`); else if (mode === 'observe') observed.push(`${check}: ${reason}`);
  };
  const event = input.hook_event_name;
  const observeFile = join(ctx.gitDir, 'rules-observe.jsonl');
  try {
    const at = { ...ctx, handoff: (t) => { targets.push(t); } };
    if (event === 'PreToolUse' && input.tool_name === 'Bash') bashChecks({ ...at, cwd: input.cwd || ctx.root }, input.tool_input?.command ?? '', refuse);
    if (event === 'PreToolUse' && /^mcp__.*github/i.test(input.tool_name ?? '')) mcpChecks(at, input.tool_name, input.tool_input ?? {}, refuse);
    if (targets.length) refusals.push(...handOff(ctx, findTargets(ctx, targets, refuse), judged, input, refuse));
    if (event === 'Stop' && !input.stop_hook_active) {
      const last = JSON.parse(readText(join(ctx.gitDir, 'rules-checks.json')) ?? '[]').at(-1);
      if (last && !last.ok) refuse('testsPass', `Your last check, ${last.name} at ${last.head}, failed. Fix it and run it again through check.mjs before you finish.`);
    }
  } catch (e) { refuse('hookError', `The rule hook failed (${e.message}). Report it; do not work around it.`); }
  if (observed.length) appendFileSync(observeFile, observed.map((o) => JSON.stringify(o)).join('\n') + '\n');
  if (refusals.length) return { code: 2, stderr: `Refused by the rule hooks:\n- ${refusals.join('\n- ')}\n` };
  if (event === 'PostToolUse' && existsSync(observeFile)) {
    const notes = lines(readFileSync(observeFile, 'utf8')).map((l) => JSON.parse(l));
    writeFileSync(observeFile, '');
    if (notes.length) return { code: 0, stdout: JSON.stringify({ hookSpecificOutput: { hookEventName: 'PostToolUse', additionalContext: `Observe (not blocking yet). The hooks would have refused:\n- ${notes.join('\n- ')}` } }) };
  }
  return { code: 0 };
}

// ---- Setup: --check, --install-user, --print-setup. ----

function checkSetup(root) {
  const blanks = [];
  for (const file of ['CLAUDE.md', '.claude/hooks/rules.json', '.claude/settings.json'])
    for (const m of (readText(join(root, file)) ?? '').matchAll(/\[[A-Z][A-Z0-9 _-]{2,}\]/g)) blanks.push(`${file}: ${m[0]}`);
  const hooks = JSON.parse(readText(join(root, '.claude/settings.json')) ?? '{}').hooks ?? {};
  for (const event of ['SessionStart', 'PreToolUse', 'PostToolUse', 'Stop'])
    if (!JSON.stringify(hooks[event] ?? []).includes('.claude/hooks/rules.mjs')) blanks.push(`.claude/settings.json: no ${event} hook runs rules.mjs`);
  console.log(blanks.length ? `Left to fill:\n- ${[...new Set(blanks)].join('\n- ')}` : 'No blank left.');
  return blanks.length ? 1 : 0;
}

const LAUNCH = '$HOME/.claude/hooks/kit-rules-launch.mjs';
const printSetup = () => `mkdir -p "$HOME/.claude/hooks"\ncat > "${LAUNCH}" <<'KIT_RULES_EOF'\n${readFileSync(join(HERE, 'launch.mjs'), 'utf8').trimEnd()}\nKIT_RULES_EOF\nnode "${LAUNCH}" --install-settings\n`;
function installUser() {
  const dest = join(homedir(), '.claude/hooks/kit-rules-launch.mjs');
  mkdirSync(dirname(dest), { recursive: true });
  copyFileSync(join(HERE, 'launch.mjs'), dest);
  return spawnSync(process.execPath, [dest, '--install-settings'], { stdio: 'inherit' }).status ?? 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const flag = process.argv[2];
  if (flag === '--check') process.exit(checkSetup(git(process.cwd(), 'rev-parse', '--show-toplevel') ?? process.cwd()));
  if (flag === '--install-user') process.exit(installUser());
  if (flag === '--print-setup') { process.stdout.write(printSetup()); process.exit(0); }
  let input;
  try { input = JSON.parse(readFileSync(0, 'utf8') || '{}'); } catch {
    console.log(JSON.stringify({ systemMessage: 'The rule hook could not read its input, so it checked nothing. Report it.' }));
    process.exit(0);
  }
  const r = judge(input, flag === '--judged' ? process.argv.slice(3).map(real) : null);
  if (r.stdout) process.stdout.write(r.stdout);
  if (r.stderr) process.stderr.write(r.stderr);
  process.exit(r.code);
}
