// PreToolUse checks for direct Git and GitHub commands. CI and branch protection remain authoritative.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { basename, resolve } from 'node:path'
import { OWNER, checkLastLine, findProblems } from '../../scripts/check-commit-authors.ts'
import { parseShell, unwrap, values, expandShort, expandLong, GIT_FLAGS } from './shell.mjs'

function requireSafe(ok, reason) {
  if (!ok) throw new Error(reason)
}

function checkText(title = '', body) {
  requireSafe(
    !findProblems([], title, body ?? '').length &&
      !/^[\s>*_]*(🤖\s*)?Generated (by|with)\b/im.test(title + '\n' + (body ?? '')),
    'Remove private names and tool credits.',
  )
  if (body !== undefined)
    requireSafe(!checkLastLine(body, OWNER.login), 'End the description with Requested by **McThayDT**.')
}

function gitCommand(words, cwd, env, read, dynamic) {
  const config = []
  while (words[0]?.startsWith('-')) {
    requireSafe(!dynamic[dynamic.length - words.length], 'Use literal Git options.')
    const flag = words.shift()
    if (flag === '-C') cwd = resolve(cwd, words.shift())
    else if (flag.startsWith('-C')) cwd = resolve(cwd, flag.slice(2))
    else if (flag === '-c') config.push(words.shift())
    else if (flag.startsWith('-c')) config.push(flag.slice(2))
    else if (flag.startsWith('--config-env')) requireSafe(false, 'Use literal Git configuration.')
    else if (flag === '--git-dir' || flag === '--work-tree') words.shift()
  }
  const sub = words.shift()
  const position = dynamic.length - words.length - 1
  requireSafe(!dynamic[position] && !dynamic.slice(1, position).includes('split'), 'Use a literal Git command.')
  if (!Object.hasOwn(GIT_FLAGS, sub)) return
  requireSafe(!dynamic.some(Boolean), 'Use literal arguments for protected commands.')
  requireSafe(
    !config.some((item) => /^(core\.hooksPath|remote\..*\.(push|mirror)|push\.default)=/i.test(item)) &&
      !env.GIT_CONFIG_COUNT,
    'Do not override hooks or push targets.',
  )
  const { words: args, options } = expandLong(words, GIT_FLAGS[sub])
  requireSafe(!options.includes('--no-verify'), 'Run the required hooks.')
  if (sub === 'merge' || sub === 'pull') return requireSafe(!options.includes('--squash'), 'Use merge commits.')
  const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: 'pipe' }).trim()
  if (sub === 'push') {
    requireSafe(
      !options.some((a) => /^--(force|mirror|all|branches|delete|repo)|^-[^-]*[fd]/.test(a)),
      'Use a normal single-branch push.',
    )
    const refs = options
      .filter((a) => !a.startsWith('-'))
      .concat(args.slice(args.includes('--') ? args.indexOf('--') + 1 : args.length))
      .slice(1)
    if (!refs.length) refs.push('HEAD')
    for (const ref of refs) {
      const target = ref
        .split(':')
        .at(-1)
        .replace(/^(?:refs\/)?heads\//, '')
      const branch = target === 'HEAD' ? git('branch', '--show-current') : target
      requireSafe(
        branch && branch !== 'main' && !ref.startsWith('+') && !ref.startsWith(':') && !ref.includes('*'),
        'Never push main or force a ref.',
      )
    }
    return
  }
  requireSafe(!options.some((a) => /^-[^-mFcCtSu]*n/.test(a)), 'Do not skip commit hooks.')
  const overrides = config
    .filter((item) => /^(user|author|committer)\.(name|email)=/i.test(item))
    .flatMap((item) => ['-c', item])
  for (const role of ['AUTHOR', 'COMMITTER']) {
    const key = 'GIT_' + role
    const vars = Object.fromEntries(
      ['NAME', 'EMAIL']
        .map((s) => key + '_' + s)
        .filter((k) => k in env)
        .map((k) => [k, env[k]]),
    )
    const actual = execFileSync('git', [...overrides, 'var', key + '_IDENT'], {
      cwd,
      env: { ...process.env, ...vars },
      encoding: 'utf8',
      stdio: 'pipe',
    })
    const identity = OWNER.name + ' <' + OWNER.email + '>'
    requireSafe(
      actual.startsWith(identity + ' ') && values(args, null, '--author').every((a) => a === identity),
      'Check owner author and committer identity.',
    )
  }
  const message = [
    ...values(args, '-m', '--message'),
    ...values(args, '-F', '--file').map((file) => read(cwd, file)),
    ...values(args, null, '--trailer'),
  ].join('\n')
  checkText(message)
  requireSafe(/^Checked: \S/m.test(message), 'Supply the commit message with a Checked: trailer.')
}

function github(words, cwd, read, dynamic) {
  const group = words.shift()
  requireSafe(!group?.startsWith('-'), 'Place gh flags after the subcommand.')
  if (group === 'api') {
    // Keep reads and routine comments available. Route ref, PR and merge writes through checked commands.
    const api = expandShort(words, dynamic.slice(2), {
      bools: 'ih',
      longBools: ['--include', '--help', '--paginate', '--silent', '--slurp', '--verbose'],
      takes: 'fFXHqtp',
      longTakes: [
        '--method',
        '--field',
        '--raw-field',
        '--header',
        '--input',
        '--jq',
        '--template',
        '--cache',
        '--preview',
        '--hostname',
      ],
    })
    requireSafe(api, 'Use explicit gh api flags.')
    const flags = api.words.filter((_, i) => !api.values.includes(i))
    const endpoint = flags.find((w) => !w.startsWith('-'))
    const path = decodeURIComponent(endpoint.split(/[?#]/)[0]).replace(/\/+/g, '/').replace(/\/$/, '').toLowerCase()
    const methods = api.values.filter((i) => ['-X', '--method'].includes(api.words[i - 1])).map((i) => api.words[i])
    methods.push(...flags.filter((f) => f.startsWith('--method=')).map((f) => f.slice('--method='.length)))
    requireSafe(methods.length <= 1, 'Use one API method.')
    const writes = methods.length
      ? methods.some((m) => m !== 'GET')
      : flags.some((f) => /^(-[Ff]|--(field|raw-field|input))(=|$)/.test(f))
    requireSafe(
      !flags.some((f) => /^-H$|^--header(=|$)/.test(f)) || !api.words.some((w) => /method-override/i.test(w)),
      'Do not override API methods.',
    )
    // Quoted REST path components and GET field values cannot introduce another option.
    requireSafe(
      api.dynamic.every((kind, index) => {
        if (!kind) return true
        if (writes || kind !== true || path === 'graphql') return false
        if (index === api.words.indexOf(endpoint)) return /^\/?repos\//.test(endpoint)
        if (/^--(?:raw-)?field=[\w.-]+=/.test(api.words[index])) return true
        return api.values.includes(index) && ['-f', '-F', '--field', '--raw-field'].includes(api.words[index - 1])
      }),
      'Use literal API flags and writes.',
    )
    if (path === 'graphql') {
      const fields = api.values.filter((i) => ['-f', '-F', '--field', '--raw-field'].includes(api.words[i - 1])).map((i) => api.words[i])
      fields.push(...flags.filter((f) => /^--(raw-)?field=/.test(f)).map((f) => f.slice(f.indexOf('=') + 1)))
      const queries = fields.filter((field) => field.split('=')[0]?.trim() === 'query')
      requireSafe(!flags.some((f) => /^--input(=|$)/.test(f)) && endpoint === path &&
        methods.every((m) => ['GET', 'POST'].includes(m)) && queries.length === 1 &&
        /^query=\s*(query\b|\{)/.test(queries[0]) && !/\bmutation\b/i.test(queries[0]),
        'Use a single literal GraphQL read query.')
      return
    }
    if (!writes) return
    const routine =
      /\/pulls\/\d+\/(ccr\/convert_to_draft|ccr\/comments\/\d+\/resolve|requested_reviewers|comments\/\d+\/replies)$/.test(
        path,
      )
    requireSafe(
      !/(^|\/)(pulls|merges|git\/refs|graphql|contents)(\/|$)/.test(path) ||
        (routine && methods.every((m) => ['POST', 'PUT'].includes(m))),
      'Use gh pr or git push for protected operations.',
    )
  }
  if (group !== 'pr') return
  while (/^(-R|--repo)$/.test(words[0])) words.splice(0, 2)
  const sub = words.shift()
  requireSafe(!sub?.startsWith('-'), 'Place options after the PR command.')
  if (sub === 'merge') {
    const flags = expandShort(words, [], {
      bools: 'dmrsh',
      takes: 'AbFtR',
      longBools: ['--help', '--delete-branch', '--admin', '--auto', '--disable-auto', '--merge', '--squash', '--rebase'],
      longTakes: ['--subject', '--body', '--body-file', '--repo', '--match-head-commit', '--author-email'],
    })
    const options = flags?.words.filter((_, i) => !flags.values.includes(i))
    requireSafe(
      options &&
        !options.some((a) => ['--admin', '--squash', '--rebase', '-s', '-r'].includes(a)) &&
        options.some((a) => ['--merge', '-m', '--disable-auto'].includes(a)),
      'Queue a merge commit without admin privileges.',
    )
  }
  if (sub === 'create' || sub === 'edit') {
    const file = values(words, '-F', '--body-file').at(-1)
    const body = file === undefined ? values(words, '-b', '--body').at(-1) : read(cwd, file)
    requireSafe(sub !== 'create' || body !== undefined, 'Supply the PR description.')
    checkText(values(words, '-t', '--title').at(-1), body)
  }
}

function check({ tool_name, tool_input: input, cwd = process.cwd() }) {
  if (tool_name !== 'Bash') {
    const name = tool_name.split('__').at(-1)
    if (['merge_pull_request', 'enable_pr_auto_merge'].includes(name))
      requireSafe(
        (input.merge_method ?? input.mergeMethod)?.toLowerCase() === 'merge' && !input.admin,
        'Queue a merge commit without admin privileges.',
      )
    if (['create_pull_request', 'update_pull_request'].includes(name)) {
      requireSafe(name !== 'create_pull_request' || typeof input.body === 'string', 'Supply the PR description.')
      checkText(input.title, input.body)
    }
    requireSafe(
      !['push_files', 'create_or_update_file', 'delete_file', 'update_ref', 'create_ref', 'delete_ref'].includes(name),
      'Use git so identity and refs can be checked.',
    )
    return
  }
  for (const cmd of parseShell(input.command)) {
    const plain = unwrap(cmd.words, cmd.dynamic, cwd)
    requireSafe(plain, 'Use explicit command arguments.')
    const { words, dynamic, env } = plain
    const tool = basename(words.shift() ?? '')
    if (tool === 'cd') cwd = resolve(plain.cwd, words[0] ?? process.env.HOME)
    if (!['git', 'gh'].includes(tool)) continue
    if (tool === 'gh') {
      const readOnly = !dynamic[2] && ['view', 'list', 'diff', 'checks', 'status'].includes(words[1])
      if (dynamic[1] || (words[0] === 'pr' && !readOnly))
        requireSafe(!dynamic.some(Boolean), 'Use literal arguments for protected commands.')
    }
    const read = (dir, file) => {
      if (file !== '-') return readFileSync(resolve(dir, file), 'utf8')
      requireSafe(cmd.heredoc && !cmd.heredocDynamic && !cmd.stdinOther, 'Use a literal heredoc or file.')
      return cmd.heredoc
    }
    if (tool === 'git') gitCommand(words, plain.cwd, env, read, dynamic)
    else github(words, plain.cwd, read, dynamic)
  }
}

try {
  check(JSON.parse(readFileSync(0, 'utf8')))
} catch (error) {
  console.error(
    error.constructor === Error && !error.code && !error.cmd
      ? error.message
      : 'Cannot verify this command. Check arguments and identity.',
  )
  process.exitCode = 2
}
