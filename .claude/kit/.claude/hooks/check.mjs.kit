#!/usr/bin/env node
// Runs one check and records it for the rule hooks: node .claude/hooks/check.mjs <name> -- <command...>
// The record ({ name, ok, head, at }, newest 50) is in the git folder; the Stop hook refuses while the last one failed.
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { join } from 'node:path';

const [name, dash, ...command] = process.argv.slice(2);
if (!name || dash !== '--' || !command.length) {
  console.error('Usage: node .claude/hooks/check.mjs <name> -- <command...>');
  process.exit(64);
}
const gitText = (...args) => { try { return execFileSync('git', args, { encoding: 'utf8' }).trim(); } catch { return null; } };
const r = command.length === 1 ? spawnSync(command[0], { stdio: 'inherit', shell: true }) : spawnSync(command[0], command.slice(1), { stdio: 'inherit' });
const status = r.error ? 127 : (r.status ?? 1);
const gitDir = gitText('rev-parse', '--absolute-git-dir');
if (gitDir) {
  const file = join(gitDir, 'rules-checks.json');
  let records = [];
  try { records = JSON.parse(readFileSync(file, 'utf8')); } catch {}
  records.push({ name, ok: status === 0, head: gitText('rev-parse', '--short', 'HEAD'), at: new Date().toISOString() });
  writeFileSync(file, JSON.stringify(records.slice(-50), null, 2) + '\n');
}
if (r.error) console.error(`check.mjs: ${name} could not start (${r.error.message}); it counts as failed.`);
process.exit(status);
