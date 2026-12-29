import type { On } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'

import type { Doing } from '../types'
import { stretchFrom } from './band'
import { isGreeting, press } from './clicks'
import { draw } from './drawing'
import { MOST } from './film'
import { withLedge, withoutLedge } from './ledge'
import { begin, hear } from './motion'
import type { Live } from './motion'

const base: Doing = { act: 'idle', task: null, computer: 0, helpers: [], born: 0 }
const at = (live: Live, room = 0): string => JSON.stringify(draw(live, { room }, false))
const DOINGS: Record<string, [Doing, number]> = {
  idle: [base, 0], ponder: [{ ...base, act: 'ponder' }, 0], think: [{ ...base, act: 'think', task: 'code' }, 0],
  command: [{ ...base, act: 'command', task: 'command' }, 0], code: [{ ...base, act: 'code', task: 'code' }, 0], reply: [{ ...base, act: 'reply', task: 'reply' }, 0],
  tiny: [{ ...base, act: 'command', task: 'command', helpers: [1, 2], born: 2, tiny: [{ id: 3, of: 2 }, { id: 4, of: 2 }] }, 5],
  crowd: [{ ...base, act: 'code', task: 'code', helpers: [1, 2, 3, 4, 5], born: 5 }, 5],
}
for (const [name, [doing, room]] of Object.entries(DOINGS))
  test(`a stretch of him goes on where the last one ended: ${name}`, () => {
    const first = stretchFrom(begin(doing), room, 1)
    const last = first.lives.at(-1)
    if (last === undefined) throw new Error('no end')
    const next = stretchFrom(last, room, 2)
    expect(first.film.always.length <= MOST || first.lives.length === 21).toBe(true)
    expect(at(next.lives[0] as Live, room)).toBe(at(last, room))
    // Another name each time, plays once and stays as it ends.
    expect(first.film.always.includes('@keyframes a1{') && first.film.always.includes('step-end both') && first.film.always.includes('100%{')).toBe(true)
    expect(next.film.always.includes('@keyframes a2{')).toBe(true)
  })
test('left alone he does one thing after another, and then falls asleep', () => {
  let live = begin(base)
  const did = new Set<number>()
  let tenths = 0
  for (let take = 1; tenths < 3600 && live.scene !== 'sleep'; take++) {
    const { lives } = stretchFrom(live, 0, take)
    for (const one of lives) if (one.idle !== undefined) did.add(one.idle.which)
    tenths += lives.length - 1
    live = lives.at(-1) as Live
  }
  expect([did.size >= 3, live.scene]).toEqual([true, 'sleep'])
})
test('a click has him smile, and a copy of him goes on with that', () => {
  const live = begin(base)
  press(live, 0, { type: 'down', button: 'left', x: 0, y: 0, fine: { x: (12 + 14) / (16 / 3), y: 3 } } as never, () => draw(live, { room: 0 }, false))
  expect(isGreeting(live)).toBe(true)
  expect(stretchFrom(live, 0, 1).lives.some(isGreeting)).toBe(true)
  hear(live, { ...base, act: 'ponder' })
  expect(isGreeting(live)).toBe(true)
})

// ---- In the band ----

const EXTENSIONS = 'C:/e'
const engine = (on: On, files: Record<string, string> = {}, program = 'C:/bin/claude.exe', picked: 'on' | null = 'on') => {
  const kept = new Map<string, unknown>(picked === null ? [] : [['editor', picked]])
  const clock = mock.clock(on, { now: 1_000_000 })
  on('process.hookEnv', () => ({ value: { CLAUDE_PID: '12' } }) as never)
  on('process.run', (_, e) => ({ value: { exitCode: 0, stdout: e.argv.join(' ').includes('12') ? `${program}\r\n` : '', stderr: '' } }) as never)
  on('agent.list', () => ({ value: [] }))
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('turn.complete', (_, e) => ({ text: e.answer }))
  on('store.get', (_, e) => ({ value: kept.get(e.key) }))
  on('store.set', (_, e) => {
    kept.set(e.key, e.value)
    return { value: undefined }
  })
  const plain = (path: string): string => path.replace(/\\/g, '/')
  on('fs.exists', (_, e) => ({ value: plain(e.path) in files }) as never)
  on('fs.stat', (_, e) => ({ value: { size: files[plain(e.path)]?.length ?? 0, kind: 'file' } }) as never)
  on('fs.list', () => ({ value: [...new Set(Object.keys(files).map(path => path.split('/')[2]))].map(name => ({ name, kind: 'dir', size: 0, mtimeMs: 0, isLink: false })) }) as never)
  on('fs.read', (_, e) => {
    const all = files[plain(e.path)] ?? ''
    const { offset = 0, length = all.length } = e as { offset?: number; length?: number }
    return { value: all.slice(offset, offset + length) } as never
  })
  on('fs.write', (_, e) => {
    files[plain(e.path)] = e.text
    return { value: undefined } as never
  })
  on('fs.copy' as never, ((_: unknown, e: { from: string; to: string }) => {
    files[plain(e.to)] = files[plain(e.from)] ?? ''
    return { value: undefined }
  }) as never)
  on('fs.rename' as never, ((_: unknown, e: { from: string; to: string }) => {
    files[plain(e.to)] = files[plain(e.from)] ?? ''
    delete files[plain(e.from)]
    return { value: undefined }
  }) as never)

  return clock
}
const row = { plugin: 'busy-clawd', component: 'AbovePrompt', requestId: 'site:above-prompt', surface: 'vscode', props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 20, bodyColumns: 120, scroll: { offset: 0, bodyRows: 20 }, view: {} } } as const
type Mounted = { find: (query: { type: 'Svg' }) => Promise<{ props: { alt: string; source: string } } | undefined>; press: (query: { type: 'Button'; key: string }) => Promise<unknown> }
const film = async (ui: Mounted): Promise<{ alt?: string; name?: string }> => {
  const svg = await ui.find({ type: 'Svg' })
  return { alt: svg?.props.alt, name: /@keyframes (\w+)/.exec(svg?.props.source ?? '')?.[1] }
}
/** As it is in the editor, which joins the session a moment later. */
const START = { cwd: 'C:/x', surface: null, isInteractive: false } as const

test('in the editor he goes on by himself, and at once when there is something else to do', async ($, on) => {
  const clock = engine(on)
  await $.session.start(START)
  const ui = (await $.ui.mount(row)) as unknown as Mounted
  const first = await film(ui)
  expect(first.alt).toBe('Clawd: idle')
  await clock.advance(1000)
  expect((await film(ui)).name).toBe(first.name)
  await clock.advance(20_000)
  const second = await film(ui)
  expect(second.name === first.name).toBe(false)
  await $.turn.start({ text: 'hi', turnId: 't1' })
  await clock.advance(50)
  const third = await film(ui)
  expect([third.alt, third.name === second.name]).toEqual(['Clawd: ponder', false])
})
const NAME = 'anthropic.claude-code-'
const PROGRAM = `${EXTENSIONS}/${NAME}1/resources/native-binary/claude.exe`
const SHEET = `${EXTENSIONS}/${NAME}1/webview/newLook.css`
test('in the editor nobody has him, or anything changed for him, before /clawd on, and /clawd off undoes it all', async ($, on) => {
  const files: Record<string, string> = { [SHEET]: 'a{}' }
  const clock = engine(on, files, PROGRAM, null)
  on('ui.render', { component: 'AbovePrompt' }, ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>nothing</Text>
  })
  await $.session.start(START)
  const type = async (args: string) => (await $.command.run({ command: 'clawd', args, origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 120 } })).text
  const ui = (await $.ui.mount(row)) as unknown as Mounted
  await clock.advance(100)
  expect([(await film(ui)).alt, files]).toEqual([undefined, { [SHEET]: 'a{}' }])
  expect((await type('on'))?.includes('/clawd off')).toBe(true)
  expect([(await film(ui)).alt, files]).toEqual(['Clawd: idle', { [SHEET]: withLedge('a{}'), [`${SHEET}.before-clawd`]: 'a{}' }])
  expect((await type('off'))?.includes('/clawd on')).toBe(true)
  expect([(await film(ui)).alt, files]).toEqual([undefined, { [SHEET]: 'a{}' }])
})
test('where the stylesheets can not be found he says so', async ($, on) => {
  engine(on, {}, PROGRAM, null)
  await $.session.start(START)
  await $.ui.mount(row)
  expect((await $.command.run({ command: 'clawd', args: 'on', origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 120 } })).text?.includes('couldn’t')).toBe(true)
})

// ---- Where he stands ----

test('the rules are added once, and take the place of older ones', () => {
  const once = withLedge('a{b:c}')
  expect(withLedge(once)).toBe(once)
  expect(withLedge(once.replace('right:12px', 'right:99px'))).toBe(once)
  expect(once.startsWith('a{b:c}')).toBe(true)
  expect(withoutLedge(once)).toBe('a{b:c}')
})
test('every version of the extension gets them, also one that comes later', async ($, on) => {
  const files: Record<string, string> = { [`${EXTENSIONS}/${NAME}1/webview/newLook.css`]: 'a{}', [`${EXTENSIONS}/${NAME}1/webview/index.css`]: 'b{}', [`${EXTENSIONS}/other.thing-1/webview/index.css`]: 'c{}' }
  const clock = engine(on, files, `${EXTENSIONS}/${NAME}1/resources/native-binary/claude.exe`)
  await $.session.start(START)
  const ui = await $.ui.mount(row)
  await clock.advance(1000)
  await ui.unmount()
  expect(files[`${EXTENSIONS}/${NAME}1/webview/newLook.css`]).toBe(withLedge('a{}'))
  expect(files[`${EXTENSIONS}/${NAME}1/webview/newLook.css.before-clawd`]).toBe('a{}')
  expect(files[`${EXTENSIONS}/${NAME}1/webview/index.css`]).toBe(withLedge('b{}'))
  expect(files[`${EXTENSIONS}/other.thing-1/webview/index.css`]).toBe('c{}')
  files[`${EXTENSIONS}/${NAME}2/webview/newLook.css`] = 'd{}'
  await clock.advance(6 * 60_000)
  await $.ui.mount(row)
  await clock.advance(10)
  expect(files[`${EXTENSIONS}/${NAME}2/webview/newLook.css`]).toBe(withLedge('d{}'))
  expect(Object.keys(files).length).toBe(7)
})
