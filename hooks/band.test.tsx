import { expect, mock, test } from 'claude-code/testing'
import { fitRows, parsePeers } from './register'

const NOW = Date.parse('2026-12-03T18:00:00Z')
const LIMITS = [
  { kind: 'five_hour', percentUsed: 4, resetsAt: '2026-12-03T21:50:00Z' },
  { kind: 'seven_day', percentUsed: 11, resetsAt: '2026-12-07T03:00:00Z' },
]
const BAND = {
  plugin: 'usage-band',
  component: 'AbovePrompt',
  props: { hasSurvey: false, isWorking: false, maxRows: 10, bodyColumns: 120 } as never,
} as const

test('both windows draw side by side with their live figures', async ($, on) => {
  mock.clock(on, { now: NOW })
  on('state.get', (_, e) => ({ value: { value: (e as { key: string }).key === 'limits' ? LIMITS : undefined, version: 1 } }) as never)

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...BAND, surface })
    expect((await ui.findAll({ type: 'Text', text: /^Current session$/ })).length).toBe(1)
    expect((await ui.findAll({ type: 'Text', text: /^This week$/ })).length).toBe(1)
    expect((await ui.findAll({ type: 'Text', text: /^4% used$/ })).length).toBe(1)
    expect((await ui.findAll({ type: 'Text', text: /^11% used$/ })).length).toBe(1)
    expect((await ui.findAll({ type: 'Text', text: /^Resets at \d/ })).length).toBe(1)
    expect((await ui.findAll({ type: 'Text', text: /^Resets (Sunday|Monday) \d/ })).length).toBe(1)
    expect((await ui.findAll({ type: 'Svg' })).length).toBe(surface === 'desktop' ? 2 : 0)
    await ui.unmount()
  }
})

test('before the first reading the labels still draw, with a dash', async ($, on) => {
  mock.clock(on, { now: NOW })
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect((await ui.findAll({ type: 'Text', text: /^—$/ })).length).toBe(2)
  await ui.unmount()
})

test('a window whose reset has passed shows a dash, not the old figure', async ($, on) => {
  mock.clock(on, { now: Date.parse('2026-12-03T22:00:00Z') })
  on('state.get', () => ({ value: { value: LIMITS, version: 1 } }) as never)
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect((await ui.findAll({ type: 'Text', text: /^4% used$/ })).length).toBe(0)
  expect((await ui.findAll({ type: 'Text', text: /^Resets at/ })).length).toBe(0)
  expect((await ui.findAll({ type: 'Text', text: /^11% used$/ })).length).toBe(1)
  await ui.unmount()
})

const MIN = 60 * 1000

test('the session registry is read into names and busy flags, oldest first; an hour unused drops a session', () => {
  const peers = parsePeers(
    [
      JSON.stringify({ name: 'Songs', status: 'idle', startedAt: 2, statusUpdatedAt: NOW - 59 * MIN, cwd: '/a/songs', hostSessionId: 'local_abc-123' }),
      JSON.stringify({ status: 'busy', startedAt: 1, statusUpdatedAt: NOW - 300 * MIN, cwd: '/Users/x/project' }),
      JSON.stringify({ name: 'Old', status: 'idle', startedAt: 3, statusUpdatedAt: NOW - 61 * MIN }),
      '{ half written',
    ],
    NOW,
  )
  expect(peers).toEqual([
    { name: 'project', isBusy: true, startedAt: 1, activeAt: NOW - 300 * MIN },
    { name: 'Songs', isBusy: false, startedAt: 2, activeAt: NOW - 59 * MIN, link: 'claude://code/continue?session=local_abc-123' },
  ])
})

test('at most two rows of sessions: the working and most recently used stay, in order, with +N for the rest', () => {
  // Each label is 8 columns ("○ abcdef"), so 12 wide with its chrome: two fit a 30-column row with room left for "+N".
  const p = (name: string, activeAt: number, isBusy = false) => ({ name, isBusy, startedAt: activeAt, activeAt })
  const all = [p('aaaaaa', 1, true), p('bbbbbb', 2), p('cccccc', 3), p('dddddd', 4), p('eeeeee', 5), p('ffffff', 6)]
  expect(fitRows(all.slice(0, 4), 30)).toEqual({ shown: all.slice(0, 4), hidden: 0 })
  const { shown, hidden } = fitRows(all, 30)
  expect(shown.map(s => s.name)).toEqual(['aaaaaa', 'dddddd', 'eeeeee', 'ffffff'])
  expect(hidden).toBe(2)
})

test('each active session is a blue button that opens that session', async ($, on) => {
  mock.clock(on, { now: NOW })
  let opened: readonly string[] = []
  on('process.run', (_, e) => ((opened = (e as { argv: readonly string[] }).argv), { value: { exitCode: 0, stdout: '', stderr: '' } }) as never)
  const PEERS = [
    { name: 'Songs', isBusy: false, startedAt: 1, activeAt: 1, link: 'claude://code/continue?session=local_abc' },
    { name: 'Band', isBusy: true, startedAt: 2, activeAt: 2 },
  ]
  on('state.get', (_, e) => ({ value: { value: (e as { key: string }).key === 'peers' ? PEERS : LIMITS, version: 1 } }) as never)
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect((await ui.findAll({ type: 'Text', text: /Band$/ })).length).toBe(1)
  const buttons = await ui.findAll({ type: 'Button' })
  expect(buttons.length).toBe(1)
  expect(buttons[0]?.text).toBe('○ Songs')
  await ui.press(buttons[0])
  expect(opened).toEqual(['/usr/bin/open', 'claude://code/continue?session=local_abc'])
  await ui.unmount()
})
