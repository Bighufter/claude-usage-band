import { atom, read, update } from 'claude-code'
import type { Register } from 'claude-code'

import type { Limit } from '../types'

const limits = atom({ plugin: 'usage-band', key: 'limits' } as const, [] as Limit[])

// Rows this band replaces (the user asked for the old band to be gone).
const HIDDEN = new Set(['ponytail', 'session-band'])

const BLUE = '#3b82f6'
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

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const result = await next(e)
    const { rateLimits } = await $.session.usage()
    if (rateLimits.length) await update($, limits, () => keep(rateLimits))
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
    const now = await $.clock.now()
    const ui = $.ui.resolve(e)
    const { Box, Text } = ui
    const Svg = 'Svg' in ui ? ui.Svg : null
    const half = Math.floor(e.props.bodyColumns / 2)
    const isNarrow = half < 34
    const barW = isNarrow ? 60 : 120
    const textBarW = isNarrow ? 6 : 12

    return (
      <Box flexDirection="row" alignItems="center" columnGap={4} flexWrap="nowrap" overflow="hidden" paddingX={1}>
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
    )
  })
}
