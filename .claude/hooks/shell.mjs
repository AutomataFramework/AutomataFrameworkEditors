import { resolve } from 'node:path'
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
      // Even in double quotes, positional and array expansions can produce zero or many arguments.
      if (dyn && /\$(?:@|\{[^}]*@)/.test(word)) dyn = 'split';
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
      if (!longTakes.includes(name) && (!longBools.includes(name) || value.length)) return null;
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
export const GIT_FLAGS = {
  commit: { names: ['--no-verify', '--author', '--message', '--file', '--amend', '--all'], letters: 'mFcCt', optional: 'Su',
    takes: ['-m', '-F', '-c', '-C', '-t', '--message', '--file', '--author', '--template', '--reuse-message', '--reedit-message', '--date', '--fixup', '--squash', '--cleanup', '--trailer', '--pathspec-from-file'] },
  push: { names: ['--force', '--force-with-lease', '--force-if-includes', '--mirror', '--all', '--branches', '--delete', '--repo', '--no-verify'], letters: 'o',
    takes: ['-o', '--repo', '--receive-pack', '--exec', '--push-option'] },
  merge: { names: ['--squash','--no-verify'], letters: 'mFsX', optional: 'S', takes: ['-m', '-F', '-s', '-X', '--message', '--file', '--strategy', '--strategy-option', '--into-name', '--cleanup'] },
  pull: { names: ['--squash','--no-verify'], letters: 'sXo', optional: 'Srj', takes: ['-s', '-X', '--strategy', '--strategy-option', '--server-option', '--upload-pack', '--depth', '--shallow-since', '--shallow-exclude'] },
};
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
