import { atom, read, update } from 'claude-code'
import type { Register } from 'claude-code'

import type { Limit, Peer } from '../types'

const limits = atom({ plugin: 'usage-band', key: 'limits' } as const, [] as Limit[])
const peers = atom({ plugin: 'usage-band', key: 'peers' } as const, [] as Peer[])

// shortcut: reads Claude Code's own session registry (~/.claude/sessions/<pid>.json), an internal format that
// can change; a session that crashed leaves its file behind until Claude Code cleans it up. Upgrade if the mod
// API ever lists the machine's sessions. The .key files beside them hold tokens and are never read.
const POLL_MS = 5000
// A waiting session leaves the band after an hour without use; a working one always shows.
const IDLE_MS = 60 * 60 * 1000
const MAX_ROWS = 2

// Rows this band replaces (the user asked for the old band to be gone).
const HIDDEN = new Set(['ponytail', 'session-band'])

const BLUE = '#3b82f6'
const WHITE = '#ffffff'
const TRACK = '#6b7280'
const DAY_MS = 24 * 60 * 60 * 1000

const WINDOWS = [
  { kind: 'five_hour', label: 'Current session' },
  { kind: 'seven_day', label: 'This week' },
] as const

const keep = (xs: readonly Limit[]): Limit[] =>
  xs.map(({ kind, percentUsed, resetsAt }) => (resetsAt ? { kind, percentUsed, resetsAt } : { kind, percentUsed }))

export function resetText(resetsAt: string | undefined, now: number): string {
  if (!resetsAt) return ''
  const at = new Date(resetsAt)
  if (Number.isNaN(at.getTime())) return ''
  const time = at.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
  if (at.getTime() - now < DAY_MS) return `Resets at ${time}`
  return `Resets ${at.toLocaleDateString('en-US', { weekday: 'long' })} ${time}`
}

const bar = (pct: number, w: number) => {
  const fill = Math.max(0, Math.min(w, Math.round((pct / 100) * w)))
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} 6" width="${w}" height="6">
    <rect width="${w}" height="6" rx="3" fill="${TRACK}" fill-opacity="0.35"/>
    <rect width="${fill}" height="6" rx="3" fill="${BLUE}"/></svg>`
}

const num = (v: unknown) => (typeof v === 'number' ? v : undefined)

export function parsePeers(texts: readonly string[], now: number): Peer[] {
  const out: Peer[] = []
  for (const text of texts) {
    try {
      const d = JSON.parse(text) as Record<string, unknown>
      const folder = typeof d.cwd === 'string' ? (d.cwd.split('/').filter(Boolean).pop() ?? '') : ''
      const name = typeof d.name === 'string' && d.name.trim() ? d.name.trim() : folder || 'Session'
      // The desktop app opens a Code session from claude://code/continue?session=<its local_ id>.
      const id = typeof d.hostSessionId === 'string' && /^local_[A-Za-z0-9-]{1,64}$/.test(d.hostSessionId) ? d.hostSessionId : ''
      const startedAt = num(d.startedAt) ?? 0
      const activeAt = num(d.statusUpdatedAt) ?? num(d.updatedAt) ?? startedAt
      const isBusy = d.status === 'busy'
      if (!isBusy && now - activeAt > IDLE_MS) continue
      const peer: Peer = { name, isBusy, startedAt, activeAt }
      out.push(id ? { ...peer, link: `claude://code/continue?session=${id}` } : peer)
    } catch {
      // a file caught mid-write is read again on the next poll
    }
  }
  return out.sort((a, b) => a.startedAt - b.startedAt)
}

export const peerLabel = (p: Peer) => `${p.isBusy ? '●' : '○'} ${p.name}`

// shortcut: estimates each button as its label plus 4 columns of chrome, as the surface wraps them; a desktop's
// proportional font can make the real rows differ a little. Upgrade if the surface ever reports wrapped rows.
const rowsNeeded = (widths: readonly number[], columns: number) => {
  let rows = 1
  let x = 0
  for (const raw of widths) {
    const w = Math.min(raw, columns)
    if (x > 0 && x + 1 + w > columns) {
      rows++
      x = w
    } else x = x > 0 ? x + 1 + w : w
  }
  return rows
}

// The sessions that fit in MAX_ROWS rows, kept in their own order, with room for a "+N" for the rest.
// When not all fit, working sessions win, then the most recently used.
export function fitRows(all: readonly Peer[], columns: number): { shown: Peer[]; hidden: number } {
  const width = (p: Peer) => peerLabel(p).length + 4
  const rank = [...all].sort((a, b) => Number(b.isBusy) - Number(a.isBusy) || b.activeAt - a.activeAt)
  const fits = (kept: ReadonlySet<Peer>) => {
    const ws = all.filter(p => kept.has(p)).map(width)
    const rest = all.length - kept.size
    return rowsNeeded(rest ? [...ws, `+${rest}`.length] : ws, columns) <= MAX_ROWS
  }
  const kept = new Set<Peer>()
  for (const p of rank) {
    kept.add(p)
    if (!fits(kept)) kept.delete(p)
  }
  return { shown: all.filter(p => kept.has(p)), hidden: all.length - kept.size }
}

export const register: Register = on => {
  let poll: { cancel: () => void } | undefined

  on('session.start', async ($, e, next) => {
    const result = await next(e)
    const { rateLimits } = await $.session.usage()
    if (rateLimits.length) await update($, limits, () => keep(rateLimits))

    const dir = `${await $.env.get('HOME')}/.claude/sessions`
    const refresh = async () => {
      const entries = await $.fs.list(dir).catch(() => [])
      const files = entries.filter(f => f.kind === 'file' && f.name.endsWith('.json'))
      const texts = await Promise.all(files.map(f => $.fs.read(`${dir}/${f.name}`).then(String).catch(() => '')))
      const found = parsePeers(texts, await $.clock.now())
      await update($, peers, old => (JSON.stringify(old) === JSON.stringify(found) ? old : found))
    }
    await refresh()
    poll?.cancel()
    poll = $.clock.every(POLL_MS, () => void refresh().catch(() => {}))
    return result
  })

  on('session.measure', async ($, e, next) => {
    if (e.changed.includes('rateLimits')) await update($, limits, () => keep(e.rateLimits))
    return next(e)
  })

  on('ui.render', { component: 'AbovePromptList' }, ($, e, next) =>
    next({ ...e, props: { ...e.props, rows: e.props.rows.filter(r => !HIDDEN.has(r.plugin)) } }),
  )

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) return next(e)

    const all = await read($, limits)
    const { shown, hidden } = fitRows(await read($, peers), e.props.bodyColumns - 2)
    const now = await $.clock.now()
    const ui = $.ui.resolve(e)
    const { Box, Button, Text } = ui
    const Svg = 'Svg' in ui ? ui.Svg : null
    const half = Math.floor(e.props.bodyColumns / 2)
    const isNarrow = half < 34
    const barW = isNarrow ? 60 : 120
    const textBarW = isNarrow ? 6 : 12

    return (
      <Box flexDirection="column" rowGap={1} paddingX={1}>
      <Box flexDirection="row" alignItems="center" columnGap={4} flexWrap="nowrap" overflow="hidden">
        {WINDOWS.map(w => {
          const lim = all.find(l => l.kind === w.kind)
          // A window whose reset has passed shows a dash until the next measurement brings the new figure.
          const isStale = lim?.resetsAt !== undefined && Date.parse(lim.resetsAt) <= now
          const pct = isStale ? undefined : lim?.percentUsed
          const reset = isStale ? '' : resetText(lim?.resetsAt, now)
          const filled = pct === undefined ? 0 : Math.round((pct / 100) * textBarW)
          return (
            <Box key={w.kind} flexDirection="row" alignItems="center" columnGap={2} flexGrow={1} flexShrink={1} width="50%">
              <Box flexDirection="column" flexShrink={1}>
                <Text bold wrap="truncate-end">{w.label}</Text>
                {reset && !isNarrow ? <Text dimColor wrap="truncate-end">{reset}</Text> : null}
              </Box>
              <Box flexGrow={1} />
              {Svg ? (
                <Svg source={bar(pct ?? 0, barW)} alt={`${w.label} ${pct ?? 0}% used`} width={barW} height={6} />
              ) : (
                <Text>
                  <Text color={BLUE}>{'━'.repeat(Math.min(textBarW, filled))}</Text>
                  <Text dimColor>{'━'.repeat(Math.max(0, textBarW - filled))}</Text>
                </Text>
              )}
              <Text dimColor wrap="truncate-end">{pct === undefined ? '—' : `${pct}% used`}</Text>
            </Box>
          )
        })}
      </Box>
      {shown.length ? (
        <Box flexDirection="row" flexWrap="wrap" columnGap={1} rowGap={1}>
          {shown.map((p, i) =>
            p.link ? (
              // The app's own filled button: its exact size and rounding (a Box can have neither); the app picks its colour.
              // The desktop app only follows https links, so the press hands claude:// to macOS, which opens the session.
              // The keyed Box is what a hover is tracked on: the label turns blue under the pointer.
              <Box key={`s${i}`} flexShrink={1}>
                <Button key={`open-${p.link}`} variant="primary" hover={{ color: BLUE }} onPress={() => $.process.run(['/usr/bin/open', p.link as string]).catch(() => $.ui.toast(`Could not open ${p.name}`))}>
                  {peerLabel(p)}
                </Button>
              </Box>
            ) : (
              <Box key={`s${i}`} backgroundColor={BLUE} paddingX={1} flexShrink={1}>
                <Text color={WHITE} wrap="truncate-end">{peerLabel(p)}</Text>
              </Box>
            ),
          )}
          {hidden ? <Text dimColor>{`+${hidden}`}</Text> : null}
        </Box>
      ) : null}
      </Box>
    )
  })
}
