// Kit match: every kit-owned file in this repo must equal the kit's text pinned in .claude/kit/ (<path>.kit), except
// for blank fills and the project lines listed in .claude/kit/differences.json, each with its owner rule or reason.
// kit-match.test.ts runs it; no network is read. On a kit update, replace .claude/kit/ in the same pull request.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

// A blank is the kit's placeholder: `[PROJECT]`-style (capitals) or `<the product in one line>`-style.
export const BLANKS = { square: /\[[A-Z][A-Z0-9 _-]{2,}\]/g, angle: /<[a-z][^<>\n]*>/g, none: null };

// Which blank style each kit-owned file uses; every other file (code, the other skills) has none.
const SQUARE = ['CLAUDE.md', 'REVIEW.md', '.claude/settings.json', '.claude/skills/release/SKILL.md', '.claude/skills/gauntlet/SKILL.md'];
export const blankStyle = (file) => (SQUARE.includes(file) ? 'square' : file === '.claude/skills/verify/SKILL.md' ? 'angle' : 'none');

// The kit-owned files, read from the pinned copy: each `<path>.kit` under .claude/kit/ is the kit's `<path>`.
export function kitFiles(root) {
  const base = join(root, '.claude/kit');
  const out = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const full = join(dir, name);
      if (statSync(full).isDirectory()) walk(full);
      else if (name.endsWith('.kit')) out.push(relative(base, full).slice(0, -'.kit'.length));
    }
  };
  walk(base);
  return out.sort();
}

const splitLines = (text) => text.replace(/\n$/, '').split('\n');
const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Longest common subsequence by line: a list of ['=', kitIndex, repoIndex], ['-', kitIndex] and ['+', repoIndex].
function diffLines(kit, repo) {
  const n = kit.length, m = repo.length, w = m + 1;
  const len = new Int32Array((n + 1) * w);
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      len[i * w + j] = kit[i] === repo[j] ? len[(i + 1) * w + j + 1] + 1 : Math.max(len[(i + 1) * w + j], len[i * w + j + 1]);
  const ops = [];
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (kit[i] === repo[j]) ops.push(['=', i++, j++]);
    else if (len[(i + 1) * w + j] >= len[i * w + j + 1]) ops.push(['-', i++]);
    else ops.push(['+', j++]);
  }
  while (i < n) ops.push(['-', i++]);
  while (j < m) ops.push(['+', j++]);
  return ops;
}

// A run of left-over kit lines is a blank fill when each holds a blank and, joined, with each blank read as any text
// on its line, they match the left-over repo lines joined. Kit words changed beside a fill do not match.
function isFill(kitLines, repoLines, style) {
  const blank = BLANKS[style];
  if (!blank || !kitLines.length || !repoLines.length) return false;
  if (!kitLines.every((line) => line.match(blank))) return false;
  // A blank written in backticks takes its backticks with it: the fill may be several quoted paths and plain words.
  const quoted = new RegExp('`?(?:' + blank.source + ')`?', 'g');
  // A fill may run over several lines (a `verify` blank is often a list); the kit's own words around it stay exact.
  const pattern = kitLines.map((line) => line.split(quoted).map(escape).join('[\\s\\S]+?')).join('\n');
  return new RegExp(`^${pattern}$`).test(repoLines.join('\n'));
}

// Compares one file. Returns its problems (`<file>:<repo line>: <line>`) and which listed lines were used.
export function compare(file, kitText, repoText, { blanks = blankStyle(file), adds = [], drops = [] } = {}) {
  const kit = splitLines(kitText), repo = splitLines(repoText);
  const usedAdds = new Set(), usedDrops = new Set(), problems = [];
  const hunks = [];
  let hunk = null, next = 0;
  for (const op of diffLines(kit, repo)) {
    if (op[0] === '=') { hunk = null; next = op[2] + 1; continue; }
    if (!hunk) hunks.push((hunk = { kit: [], repo: [], at: next }));
    if (op[0] === '-') hunk.kit.push(op[1]); else hunk.repo.push(op[1]);
  }
  for (const h of hunks) {
    const kitLeft = h.kit.filter((i) => !(drops.includes(kit[i]) && usedDrops.add(kit[i])));
    const repoLeft = h.repo.filter((j) => !(adds.includes(repo[j]) && usedAdds.add(repo[j])));
    if (!kitLeft.length && !repoLeft.length) continue;
    if (isFill(kitLeft.map((i) => kit[i]), repoLeft.map((j) => repo[j]), blanks)) continue;
    if (repoLeft.length) for (const j of repoLeft) problems.push(`${file}:${j + 1}: ${repo[j]}`);
    else for (const i of kitLeft) problems.push(`${file}:${h.at + 1}: missing kit line: ${kit[i]}`);
  }
  // `--check` does not read the `<...>` blanks, so a blank still in the file is reported here.
  if (blanks === 'angle')
    for (const m of new Set(kitText.match(BLANKS.angle) ?? [])) if (repoText.includes(m)) problems.push(`${file}: blank left: ${m}`);
  return { problems, usedAdds, usedDrops };
}

export const problems = (file, kitText, repoText, options) => compare(file, kitText, repoText, options).problems;

// rules.json is compared as parsed JSON, never by line: the formatter spreads a check the kit writes on one line.
// Every kit key is there at every depth; every value other than a `mode` equals the kit's except the listed fills,
// which hold no square blank; every key the kit lacks is a listed extra key; every `mode` is `enforce` except the
// checks listed under `watching`, which hold the mode written there. A listed fill, extra key or watch that matches
// nothing is a problem too.
export function rulesProblems(kit, repo, { fills = [], extraKeys = [], watching = [] } = {}) {
  const out = [];
  const file = '.claude/hooks/rules.json';
  const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  const modeOf = (check) => watching.find((w) => w.check === check)?.mode ?? 'enforce';
  const usedFills = new Set();
  const walk = (k, r, path) => {
    for (const key of Object.keys(k)) {
      const at = path ? `${path}.${key}` : key;
      if (!(key in r)) { out.push(`${file}: ${at} is missing`); continue; }
      if (fills.includes(at)) {
        usedFills.add(at);
        const blank = JSON.stringify(r[key]).match(BLANKS.square);
        if (blank) out.push(`${file}: ${at} still holds the blank ${blank[0]}`);
      } else if (key === 'mode') {
        const check = at.split('.')[0];
        if (r[key] !== modeOf(check)) out.push(`${file}: ${check} is on ${r[key]}, not ${modeOf(check)}`);
      } else if (isObject(k[key]) && isObject(r[key])) walk(k[key], r[key], at);
      else if (JSON.stringify(k[key]) !== JSON.stringify(r[key])) out.push(`${file}: ${at} differs from the kit`);
    }
    for (const key of Object.keys(r)) {
      if (key in k) continue;
      const at = path ? `${path}.${key}` : key;
      if (!extraKeys.includes(at)) { out.push(`${file}: ${at} is not in the kit and not listed`); continue; }
      if (isObject(r[key]) && 'mode' in r[key] && r[key].mode !== modeOf(key)) out.push(`${file}: ${key} is on ${r[key].mode}, not ${modeOf(key)}`);
    }
  };
  walk(kit, repo, '');
  for (const f of fills) if (!usedFills.has(f)) out.push(`${file}: listed fill ${f} matches nothing`);
  // An extra key may be a dotted path (prFlow.verdictPaths): it must be in the repo and not in the kit.
  const has = (object, at) => at.split('.').reduce((o, k) => (isObject(o) && k in o ? o[k] : undefined), object) !== undefined;
  for (const key of extraKeys) if (has(kit, key) || !has(repo, key)) out.push(`${file}: listed extra key ${key} matches nothing`);
  for (const w of watching) if (!(w.check in repo)) out.push(`${file}: watched check ${w.check} is not there`);
  return out;
}

// Reads the pinned kit, the repo and differences.json, and returns every problem.
export function checkRepo(root) {
  const read = (path) => readFileSync(join(root, path), 'utf8');
  const listed = JSON.parse(read('.claude/kit/differences.json'));
  const entries = (file) => listed.differences.filter((d) => d.file === file);
  const out = [];
  for (const file of kitFiles(root)) {
    const kitText = read(`.claude/kit/${file}.kit`);
    if (file === '.claude/hooks/rules.json') {
      const fills = entries(file).flatMap((d) => d.fills ?? []);
      const extraKeys = entries(file).flatMap((d) => d.extraKeys ?? []);
      out.push(...rulesProblems(JSON.parse(kitText), JSON.parse(read(file)), { fills, extraKeys, watching: listed.watching ?? [] }));
      continue;
    }
    const adds = entries(file).flatMap((d) => d.adds ?? []);
    const drops = entries(file).flatMap((d) => d.drops ?? []);
    const r = compare(file, kitText, read(file), { adds, drops });
    out.push(...r.problems);
    for (const line of adds) if (!r.usedAdds.has(line)) out.push(`${file}: listed added line matches nothing: ${line}`);
    for (const line of drops) if (!r.usedDrops.has(line)) out.push(`${file}: listed dropped line matches nothing: ${line}`);
  }
  for (const d of listed.differences) if (!kitFiles(root).includes(d.file)) out.push(`differences.json: ${d.file} is not a kit-owned file`);
  return out;
}
