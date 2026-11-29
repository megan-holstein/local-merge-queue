// Draws `local-merge-queue status --json` as SwiftBar plugin output.
//
// It only shows. No line it prints approves, lands, reorders or dequeues anything: the only actions
// are opening a pull request in the browser and refreshing the item.
//
// The dropdown lists every repository in the configuration: a section for each one that has entries
// or a run, then one gray line for each of the others (a link to its pull requests where it has a
// githubRepo).
//
//   node render.mjs --run <command...>   (runs `<command...> status --json`, ends it after ten seconds, draws the answer)
//   node render.mjs < status.json        (draws an answer read from stdin)
//   node render.mjs --missing            (the tool could not be started)
//
// Nothing here prints a path under the home folder, a token, or an environment variable's value:
// every piece of text that comes from the queue (branch, note, stall reason, error) passes `clean`.

import { spawnSync } from 'node:child_process'
import os from 'node:os'
import { fileURLToPath } from 'node:url'

const SYMBOL = {
  empty: 'tray',
  waiting: 'tray.full',
  stalled: 'exclamationmark.triangle.fill',
  landing: 'arrow.triangle.merge',
  error: 'exclamationmark.circle'
}

const STATE_WORDS = {
  enqueued: 'waiting for approval',
  approved: 'approved',
  stalled: 'stalled',
  landing: 'landing'
}

// Text from the queue, made safe to put in a menu line: one line, no `|` (it would start a
// SwiftBar parameter), no home-folder path, no environment variable's value, no token.
export function clean (text, home = os.homedir()) {
  let t = String(text ?? '')
  if (home && home.length > 1) t = t.split(home).join('…')
  return t
    .replace(/(?:~|\/Users\/[^/\s]+|\/home\/[^/\s]+)(?:\/[^\s'"`)]*)?/g, '…')
    .replace(/\b([A-Z][A-Z0-9_]{2,})=\S+/g, '$1=…')
    .replace(/\b(?:gh[pousr]_|github_pat_|sk-|xox[bap]-)[A-Za-z0-9_-]{10,}/g, '…')
    .replace(/\s+/g, ' ')
    .replace(/\|/g, '/')
    .trim()
}

export function age (seconds) {
  if (!Number.isFinite(seconds)) return ''
  if (seconds < 60) return 'under 1 min'
  const min = Math.round(seconds / 60)
  if (min < 90) return `${min} min`
  const h = Math.floor(min / 60)
  return `${h} h ${min % 60} min`
}

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`

// A line with parameters. Branch names and notes are text, never SF Symbol or emoji codes.
const line = (title, params = '') => `${title} | symbolize=false emojize=false${params ? ' ' + params : ''}`

function problem (message) {
  return [`| sfimage=${SYMBOL.error}`, '---', line(message), line('Refresh', 'refresh=true')].join('\n') + '\n'
}

export function render (data, { home = os.homedir() } = {}) {
  const c = t => clean(t, home)
  if (!data || typeof data !== 'object') return problem('The merge queue answered with something unreadable')
  if (data.error) {
    const first = c(String(data.error).split('\n')[0])
    return problem(`The merge queue could not be read: ${first.length > 100 ? first.slice(0, 99) + '…' : first}`)
  }
  if (!Array.isArray(data.repos)) return problem('The merge queue answered with something unreadable')

  // Repositories with entries or a run get a section each. The rest are listed after them, one line each.
  const repos = data.repos.filter(r => (r.entries && r.entries.length) || r.run)
  const idle = data.repos.filter(r => !((r.entries && r.entries.length) || r.run))
  const all = repos.flatMap(r => r.entries || [])
  const runs = repos.filter(r => r.run)
  const landingNow = runs.length > 0
  const stalled = all.filter(e => e.state === 'stalled').length
  const waiting = all.filter(e => e.state !== 'landing').length

  const symbol = stalled ? SYMBOL.stalled : landingNow ? SYMBOL.landing : waiting ? SYMBOL.waiting : SYMBOL.empty
  const color = stalled ? ' sfcolor=#E5484D' : landingNow ? ' sfcolor=#3E8EF7' : ''
  const out = [`${waiting ? waiting : ''} | sfimage=${symbol}${color}`.trimStart(), '---']

  if (!repos.length && idle.length) out.push(line('The merge queue is empty'), '---')
  else if (!repos.length) out.push(line('The merge queue is empty'))

  repos.forEach((r, i) => {
    if (i) out.push('---')
    const entries = r.entries || []
    const heading = entries.length ? `${c(r.repo)}: ${plural(entries.length, 'branch', 'branches')}` : c(r.repo)
    out.push(line(heading, 'size=11 color=gray'))
    if (r.run) {
      const names = (r.run.branches || []).map(c)
      const took = age(r.run.ageSeconds)
      const what = r.run.state === 'gate-outliving'
        ? 'The landing run stopped, but its gate still runs'
        : names.length ? `Landing ${names.join(' and ')}` : 'A landing run is in progress'
      out.push(line(took ? `${what}, ${took}` : what, `sfimage=${SYMBOL.landing} sfcolor=#3E8EF7`))
    }
    for (const e of entries) {
      const lanes = (e.lanes || []).length ? `  ·  ${(e.lanes).map(c).join(', ')}` : ''
      const word = STATE_WORDS[e.state] || c(e.state)
      const tip = []
      if (e.note) tip.push(c(e.note))
      if (Number.isInteger(e.ahead) && Number.isInteger(e.behind)) tip.push(`${plural(e.ahead, 'commit', 'commits')} ahead, ${e.behind} behind ${c(r.mainBranch || 'main')}`)
      if (e.after) tip.push(`lands after ${c(e.after)}`)
      const href = typeof e.pr?.url === 'string' && /^https:\/\//.test(e.pr.url) ? ` href=${e.pr.url.replace(/\s/g, '%20')}` : ''
      const params = [href.trim(), tip.length ? `tooltip="${tip.join('. ').replace(/"/g, "'")}"` : ''].filter(Boolean).join(' ')
      const color = e.state === 'stalled' ? 'color=#E5484D' : ''
      out.push(line(`${e.position}. ${c(e.branch)}  ·  ${word}${lanes}`, [params, color].filter(Boolean).join(' ')))
      if (e.state === 'stalled') {
        const why = c(e.stallReason || 'stalled')
        out.push(line(`Stalled: ${why}${e.ownerCall ? ' (the owner decides this one)' : ''}`, 'size=12 color=#E5484D'))
      }
    }
  })

  if (idle.length) {
    if (repos.length) out.push('---')
    for (const r of idle) {
      const slug = typeof r.githubRepo === 'string' && /^[\w.-]+\/[\w.-]+$/.test(r.githubRepo) ? r.githubRepo : ''
      out.push(line(`${c(r.repo)}  ·  empty`, [slug ? `href=https://github.com/${slug}/pulls` : '', 'color=gray'].filter(Boolean).join(' ')))
    }
  }

  out.push('---', line('Refresh', 'refresh=true'))
  return out.join('\n') + '\n'
}

export const missing = () => problem('local-merge-queue is not installed, or not on the PATH')

// Runs the tool and draws what it answers. The tool bounds its own work (about seven seconds at
// most); this ends it anyway after ten, so a hung checkout cannot hang the menu bar.
export function runAndRender (command, { timeoutMs = 10000, home = os.homedir() } = {}) {
  const r = spawnSync(command[0], [...command.slice(1), 'status', '--json'], {
    encoding: 'utf8', timeout: timeoutMs, killSignal: 'SIGKILL', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 16 * 1024 * 1024
  })
  if (r.error?.code === 'ENOENT') return missing()
  if (r.error) return problem('The merge queue did not answer in time')
  let data = null
  try { data = JSON.parse(r.stdout) } catch { /* drawn as unreadable */ }
  // A tool from before `status --json` prints its plain listing and ignores the flag.
  if (!data && r.status === 0 && String(r.stdout).trim()) return problem('This local-merge-queue is too old for the menu bar item: it has no status --json')
  return render(data, { home })
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const args = process.argv.slice(2)
  if (args[0] === '--missing') process.stdout.write(missing())
  else if (args[0] === '--run') process.stdout.write(runAndRender(args.slice(1)))
  else {
    let input = ''
    process.stdin.setEncoding('utf8')
    process.stdin.on('data', d => { input += d })
    process.stdin.on('end', () => {
      let data = null
      try { data = JSON.parse(input) } catch { /* drawn as unreadable */ }
      process.stdout.write(render(data))
    })
  }
}
