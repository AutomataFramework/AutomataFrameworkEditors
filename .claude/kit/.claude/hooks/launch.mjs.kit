#!/usr/bin/env node
// Runs the rule hooks for a session that starts one folder above its repos: the hooks of the repo the tool call's cwd
// is in (after a cd into it), else of each repo one folder below the cwd. A repo the session started in is skipped,
// since that repo's own settings run its hooks. rules.mjs --install-user copies this file to
// ~/.claude/hooks/kit-rules-launch.mjs and runs it with --install-settings once.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { homedir } from 'node:os';

const COMMAND = 'node "$HOME/.claude/hooks/kit-rules-launch.mjs"';
// The same matchers as the repo's .claude/settings.json, so every tool the repo checks is checked from above too.
const EVENTS = { SessionStart: null, PreToolUse: 'Bash|Write|Edit|MultiEdit|Agent|Workflow|mcp__.*', PostToolUse: 'Bash|Write|Edit|MultiEdit|mcp__.*', Stop: null };

if (process.argv[2] === '--install-settings') {
  const file = join(homedir(), '.claude/settings.json');
  let settings = {};
  try { settings = JSON.parse(readFileSync(file, 'utf8')); } catch {}
  settings.hooks ??= {};
  const before = JSON.stringify(settings.hooks);
  for (const [event, matcher] of Object.entries(EVENTS)) {
    // An older launcher hook is replaced, so a new install also brings its matchers up to date; other hooks in the
    // same entry stay, and only an entry left empty goes.
    const ours = (h) => String(h?.command ?? '').includes('kit-rules-launch.mjs');
    const list = (settings.hooks[event] ?? []).flatMap((e) => {
      if (!Array.isArray(e?.hooks) || !e.hooks.some(ours)) return [e];
      const rest = e.hooks.filter((h) => !ours(h));
      return rest.length ? [{ ...e, hooks: rest }] : [];
    });
    list.push({ ...(matcher ? { matcher } : {}), hooks: [{ type: 'command', command: COMMAND, timeout: 30 }] });
    settings.hooks[event] = list;
  }
  const changed = JSON.stringify(settings.hooks) !== before;
  mkdirSync(join(homedir(), '.claude'), { recursive: true });
  writeFileSync(file, JSON.stringify(settings, null, 2) + '\n');
  console.log(changed ? 'Installed the rule-hook launcher in ~/.claude/settings.json.' : 'The rule-hook launcher was already installed.');
  process.exit(0);
}

// The repo hooks this call reaches, run one by one. Fail closed: a repo hook that does not finish with 0 or 2 (it
// crashed, was killed or ran out of time) goes on the failed list, since a check that did not run is not a pass. The
// time limit sits under the 30 s the settings give this file.
function runRepoHooks(input, data) {
  const cwd = resolve(data.cwd || process.cwd());
  const started = process.env.CLAUDE_PROJECT_DIR ? resolve(process.env.CLAUDE_PROJECT_DIR) : null;
  // A repo is a git top folder with the hooks; a hooks folder inside another repo (a kit's template folder) is not one.
  const hasHooks = (dir) => existsSync(join(dir, '.claude/hooks/rules.mjs')) && existsSync(join(dir, '.git'));
  // The repo the cwd is in, found by walking up; else each repo one folder below the cwd.
  let inside = null;
  for (let dir = cwd; ; dir = dirname(dir)) {
    if (hasHooks(dir)) { inside = dir; break; }
    if (dirname(dir) === dir) break;
  }
  let repos = inside ? [inside] : [];
  if (!inside) {
    try { repos = readdirSync(cwd, { withFileTypes: true }).filter((d) => d.isDirectory() && hasHooks(join(cwd, d.name))).map((d) => join(cwd, d.name)); } catch {}
  }
  const deadline = Date.now() + (Number(process.env.KIT_RULES_TIMEOUT_MS) || 25000);
  let code = 0;
  const failed = [];
  // From above, every repo here is judged by its own run (and the one the session started in by its own settings), so
  // each run is told so and hands off to none of them; from inside one repo, that repo hands off.
  const judged = inside ? [] : ['--judged', ...repos, ...(started && hasHooks(started) ? [started] : [])];
  for (const dir of repos) {
    if (dir === started) continue; // the repo's own settings run its hooks
    const r = spawnSync(process.execPath, [join(dir, '.claude/hooks/rules.mjs'), ...judged], { input, encoding: 'utf8', env: { ...process.env, CLAUDE_PROJECT_DIR: dir }, timeout: Math.max(1, deadline - Date.now()), killSignal: 'SIGKILL' });
    process.stdout.write(r.stdout ?? '');
    process.stderr.write(r.stderr ?? '');
    if (r.status === 2) code = 2;
    else if (r.status !== 0) failed.push(`${dir} (${r.error?.message ?? (r.signal ? `stopped by ${r.signal}` : `exit ${r.status}`)})`);
  }
  return { code, failed };
}

const input = readFileSync(0, 'utf8');
let data = {};
try { data = JSON.parse(input) ?? {}; } catch {}
let result;
try { result = runRepoHooks(input, data); } catch (e) { result = { code: 0, failed: [`the launcher (${e.message})`] }; }
let { code } = result;
if (result.failed.length) {
  const why = `The rule hooks of ${result.failed.join(', ')} could not run`;
  // Refusing a Stop that Claude Code already held once would hold the session forever: warn instead.
  if (data.hook_event_name === 'Stop' && data.stop_hook_active) console.log(JSON.stringify({ systemMessage: `${why}. Report it.` }));
  else {
    // Only a PreToolUse refusal stops a call; after the tool ran, the message just has to reach the session.
    const refused = data.hook_event_name === 'PreToolUse' ? ' So this call is refused.' : '';
    process.stderr.write(`${why}.${refused} Report it; do not work around it.\n`);
    code = 2;
  }
}
process.exit(code);
