import { expect, mock, test } from 'claude-code/testing'
import { parsePeers } from './register'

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

test('the session registry is read into names and busy flags, oldest first', () => {
  const peers = parsePeers([
    JSON.stringify({ name: 'Songs', status: 'idle', startedAt: 2, cwd: '/a/songs', hostSessionId: 'local_abc-123' }),
    JSON.stringify({ status: 'busy', startedAt: 1, cwd: '/Users/x/project' }),
    '{ half written',
  ])
  expect(peers).toEqual([
    { name: 'project', isBusy: true, startedAt: 1 },
    { name: 'Songs', isBusy: false, startedAt: 2, link: 'claude://code/continue?session=local_abc-123' },
  ])
})

test('each active session is a blue button that opens that session', async ($, on) => {
  mock.clock(on, { now: NOW })
  let opened: readonly string[] = []
  on('process.run', (_, e) => ((opened = (e as { argv: readonly string[] }).argv), { value: { exitCode: 0, stdout: '', stderr: '' } }) as never)
  const PEERS = [
    { name: 'Songs', isBusy: false, startedAt: 1, link: 'claude://code/continue?session=local_abc' },
    { name: 'Band', isBusy: true, startedAt: 2 },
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
