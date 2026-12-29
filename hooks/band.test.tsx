import type { On } from 'claude-code'
import { expect, mock, test } from 'claude-code/testing'

import type { Doing } from '../types'
import { pieceFrom, stretchFrom } from './band'
import type { Piece, Stretch } from './band'
import { greetFromButton, isGreeting } from './clicks'
import { draw } from './drawing'
import { heldOf, MOST } from './film'
import { withLedge, withoutLedge } from './ledge'
import { begin, hear } from './motion'
import type { Live } from './motion'
import { HEIGHT, WIDTH } from './scenes'
import { NO_BOX, NOT_FOUND, OFF_THE_BOX, ON_THE_BOX, STILL_THERE } from './terminal'

const base: Doing = { act: 'idle', task: null, computer: 0, helpers: [], born: 0 }
const at = (live: Live, room = 0): string => JSON.stringify(draw(live, { room }, false))
const DOINGS: Record<string, [Doing, number]> = {
  idle: [base, 0], ponder: [{ ...base, act: 'ponder' }, 0], think: [{ ...base, act: 'think', task: 'code' }, 0],
  command: [{ ...base, act: 'command', task: 'command' }, 0], code: [{ ...base, act: 'code', task: 'code' }, 0], reply: [{ ...base, act: 'reply', task: 'reply' }, 0],
  tiny: [{ ...base, act: 'command', task: 'command', helpers: [1, 2], born: 2, tiny: [{ id: 3, of: 2 }, { id: 4, of: 2 }] }, 5],
  crowd: [{ ...base, act: 'code', task: 'code', helpers: [1, 2, 3, 4, 5], born: 5 }, 5],
}
/** A stretch, cut into its pieces. */
const piecesOf = (stretch: Stretch): Piece[] => {
  const pieces: Piece[] = []
  for (let from = 0; from < stretch.lives.length - 1; from = pieces.at(-1)?.to ?? 0) pieces.push(pieceFrom(stretch, from, pieces.length + 1))

  return pieces
}
const isHeld = ({ film }: Piece): boolean => !film.always.includes('animation')
for (const [name, [doing, room]] of Object.entries(DOINGS))
  test(`a stretch of him goes on where the last one ended, and is all there in pieces: ${name}`, () => {
    const stretch = stretchFrom(begin(doing), room)
    const { shots, lives } = stretch
    const last = lives.at(-1) as Live
    expect(at(stretchFrom(last, room).lives[0] as Live, room)).toBe(at(last, room))
    const pieces = piecesOf(stretch)
    expect(pieces.at(-1)?.to).toBe(lives.length - 1)
    pieces.forEach((piece, i) => {
      const { film, from, to } = piece
      expect(film.plays.length <= MOST || to - from <= 20).toBe(true)
      // Each film has a name of its own, plays once and stays as it ends.
      if (!isHeld(piece)) expect([film.always.includes(`@keyframes a${i + 1}{`), film.always.includes('step-end both')]).toEqual([true, true])
      else for (let n = from * 3; n < to * 3; n++) expect(shots[n]).toBe(shots[from * 3])
      // A film ends as he then holds still, so that the next picture may come a little late.
      const next = pieces[i + 1]
      if (!isHeld(piece) && next !== undefined && isHeld(next)) expect(shots[to * 3 - 1]).toBe(shots[to * 3])
    })
  })
test('at rest he is mostly one picture, which the editor paints only once', () => {
  let live = begin(base)
  let [held, all, count] = [0, 0, 0]
  while (all < 1200) {
    const stretch = stretchFrom(live, 0)
    const pieces = piecesOf(stretch)
    for (const piece of pieces) if (isHeld(piece)) held += piece.to - piece.from
    all += stretch.lives.length - 1
    count += pieces.length
    live = stretch.lives.at(-1) as Live
  }
  expect([held / all > 0.6, count / (all / 600) < 40]).toEqual([true, true])
})
test('whoever asked for less motion sees the same picture through a whole stretch', () => {
  const stretch = stretchFrom(begin(base), 0)
  const calm = heldOf(stretch.calm, stretch.calm, [0, 0, WIDTH, HEIGHT]).plays.split('<g class="b">')[1]
  for (const piece of piecesOf(stretch)) if (isHeld(piece)) expect(piece.film.plays.split('<g class="b">')[1]).toBe(calm)
})
test('left alone he does one thing after another, and then falls asleep', () => {
  let live = begin(base)
  const did = new Set<number>()
  let tenths = 0
  while (tenths < 3600 && live.scene !== 'sleep') {
    const { lives } = stretchFrom(live, 0)
    for (const one of lives) if (one.idle !== undefined) did.add(one.idle.which)
    tenths += lives.length - 1
    live = lives.at(-1) as Live
  }
  expect([did.size >= 3, live.scene]).toEqual([true, 'sleep'])
})
test('a click has him smile, and a copy of him goes on with that', () => {
  const live = begin(base)
  greetFromButton(live, 0, () => draw(live, { room: 0 }, false))
  expect(isGreeting(live)).toBe(true)
  expect(stretchFrom(live, 0).lives.some(isGreeting)).toBe(true)
  hear(live, { ...base, act: 'ponder' })
  expect(isGreeting(live)).toBe(true)
})

// ---- In the band ----

const HOME = 'C:/e'
const PROGRAM = `${HOME}/anthropic.claude-code-1/resources/native-binary/claude.exe`
const sheetOf = (version: number, name = 'newLook'): string => `${HOME}/anthropic.claude-code-${version}/webview/${name}.css`
/** What there is around him: the files, those of them that can't be changed, in which editors he is, how far the clock was set back, what a program says that is started, what every write waits for, and whether the session forgot which editor this is. */
type Around = { files: Record<string, string>; locked: Set<string>; editors: readonly string[]; back: number; says: (argv: readonly string[]) => string | undefined; slow?: Promise<void>; isForgotten?: boolean }
const around = (some: Partial<Around> = {}): Around => ({ files: { [sheetOf(1)]: 'a{}' }, locked: new Set(), editors: [HOME], back: 0, says: ([program]) => (program === 'powershell.exe' ? `${PROGRAM}\r\n` : undefined), ...some })
const engine = (on: On, it: Around) => {
  const kept = new Map<string, unknown>([['editors', it.editors]])
  // Its waits go on, but it may tell another time.
  const onClock = ((event: string, ...rest: unknown[]) => (event === 'clock.now' ? on('clock.now', () => ({ value: clock.now() - it.back }) as never) : (on as (...all: unknown[]) => unknown)(event, ...rest))) as On
  const clock = mock.clock(onClock, { now: 1_000_000 })
  on('process.hookEnv', () => ({ value: { CLAUDE_PID: '12' } }) as never)
  on('process.run', (_, e) => {
    const stdout = it.says(e.argv)
    if (stdout === undefined) throw new Error('no such program')
    return { value: { exitCode: 0, stdout, stderr: '' } } as never
  })
  on('agent.list', () => ({ value: [] }))
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('turn.complete', (_, e) => ({ text: e.answer }))
  on('store.get', (_, e) => ({ value: kept.get(e.key), ...(e.isVersioned === true && { version: 1 }) }) as never)
  on('store.set', (_, e) => {
    kept.set(e.key, e.value)
    return { value: undefined, isSet: true, version: 1 } as never
  })
  on('state.get', (_, e, next) => (it.isForgotten === true && e.key === 'thisEditor' ? ({ value: { value: undefined, version: 0 } } as never) : next(e)))
  const plain = (path: string): string => path.replace(/\\/g, '/')
  on('fs.exists', (_, e) => ({ value: plain(e.path) in it.files }) as never)
  on('fs.stat', (_, e) => ({ value: { size: it.files[plain(e.path)]?.length ?? 0, kind: 'file' } }) as never)
  on('fs.list', (_, e) => {
    const inside = Object.keys(it.files).filter(path => path.startsWith(`${plain(e.path)}/`))
    return { value: [...new Set(inside.map(path => path.slice(plain(e.path).length + 1).split('/')[0]))].map(name => ({ name, kind: 'dir', size: 0, mtimeMs: 0, isLink: false })) } as never
  })
  on('fs.read', (_, e) => {
    const all = it.files[plain(e.path)] ?? ''
    const { offset = 0, length = all.length } = e as { offset?: number; length?: number }
    return { value: all.slice(offset, offset + length) } as never
  })
  on('fs.write', async (_, e) => {
    await it.slow
    it.files[plain(e.path)] = e.text
    return { value: undefined } as never
  })
  on('fs.remove', (_, e) => {
    delete it.files[plain(e.path)]
    return { value: undefined } as never
  })
  on('fs.rename', (_, e) => {
    if (it.locked.has(plain(e.to))) throw new Error('EBUSY')
    it.files[plain(e.to)] = it.files[plain(e.from)] ?? ''
    delete it.files[plain(e.from)]
    return { value: undefined } as never
  })
  on('ui.render', { component: 'AbovePrompt' }, ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>nothing</Text>
  })

  return clock
}
const row = { plugin: 'busy-clawd', component: 'AbovePrompt', requestId: 'site:above-prompt', surface: 'vscode', props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 20, bodyColumns: 120, scroll: { offset: 0, bodyRows: 20 }, view: {} } } as const
type Mounted = { find: (query: { type: 'Svg' }) => Promise<{ props: { alt: string; source: string } } | undefined>; press: (query: { type: 'Button'; key: string }) => Promise<unknown> }
const shown = async (ui: Mounted): Promise<{ alt?: string; source?: string }> => {
  const svg = await ui.find({ type: 'Svg' })
  return { alt: svg?.props.alt, source: svg?.props.source }
}
/** As it is in the editor, which joins the session a moment later. */
const START = { cwd: 'C:/x', surface: null, isInteractive: false } as const

const typed = (args: string) => ({ command: 'clawd', args, origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 120 } }) as const

test('in the editor he goes on by himself, and at once when there is something else to do', async ($, on) => {
  const clock = engine(on, around())
  await $.session.start(START)
  const ui = (await $.ui.mount(row)) as unknown as Mounted
  await clock.advance(100)
  const first = await shown(ui)
  expect(first.alt).toBe('Clawd: idle')
  await clock.advance(200)
  expect((await shown(ui)).source).toBe(first.source)
  const pictures = new Set([first.source])
  // He blinks every few seconds, but there isn't something new all the time.
  let tenths = 0
  for (; tenths < 200 || (tenths < 900 && pictures.size < 3); tenths++) {
    await clock.advance(100)
    pictures.add((await shown(ui)).source)
  }
  expect([pictures.size >= 3, pictures.size <= tenths / 5]).toEqual([true, true])
  await $.turn.start({ text: 'hi', turnId: 't1' })
  await clock.advance(50)
  expect((await shown(ui)).alt).toBe('Clawd: ponder')
})
test('he goes on if the clock is set back', async ($, on) => {
  const it = around()
  const clock = engine(on, it)
  await $.session.start(START)
  const ui = (await $.ui.mount(row)) as unknown as Mounted
  await clock.advance(5000)
  it.back = 3_600_000
  const pictures = new Set<string | undefined>()
  for (let i = 0; i < 900 && pictures.size < 2; i++) {
    await clock.advance(100)
    pictures.add((await shown(ui)).source)
  }
  expect(pictures.size >= 2).toBe(true)
})

// ---- Where he stands ----

test('nobody has him in the editor, or anything looked up or changed for him, before /clawd on, and /clawd off undoes it all', async ($, on) => {
  let asked = 0
  const it = around({ editors: [] })
  const { says } = it
  const clock = engine(on, Object.assign(it, { says: (argv: readonly string[]) => ((asked += 1), says(argv)) }))
  await $.session.start(START)
  const ui = (await $.ui.mount(row)) as unknown as Mounted
  await clock.advance(100)
  expect([(await shown(ui)).alt, it.files, asked]).toEqual([undefined, { [sheetOf(1)]: 'a{}' }, 0])
  expect((await $.command.run(typed('on'))).text).toBe(ON_THE_BOX)
  expect([(await shown(ui)).alt, it.files]).toEqual(['Clawd: idle', { [sheetOf(1)]: withLedge('a{}') }])
  expect((await $.command.run(typed('off'))).text).toBe(OFF_THE_BOX)
  expect([(await shown(ui)).alt, it.files]).toEqual([undefined, { [sheetOf(1)]: 'a{}' }])
})
test('that he was asked into another editor counts for that one alone', async ($, on) => {
  const it = around({ editors: ['C:/other'] })
  const clock = engine(on, it)
  await $.session.start(START)
  const ui = (await $.ui.mount(row)) as unknown as Mounted
  await clock.advance(100)
  expect([(await shown(ui)).alt, it.files]).toEqual([undefined, { [sheetOf(1)]: 'a{}' }])
})
test('if one stylesheet can not be changed he says so, stays away and leaves nothing behind', async ($, on) => {
  const it = around({ editors: [], files: { [sheetOf(1)]: 'a{}', [sheetOf(2)]: 'b{}' }, locked: new Set([sheetOf(2)]) })
  engine(on, it)
  await $.session.start(START)
  const ui = (await $.ui.mount(row)) as unknown as Mounted
  expect((await $.command.run(typed('on'))).text).toBe(NO_BOX)
  expect([(await shown(ui)).alt, it.files]).toEqual([undefined, { [sheetOf(1)]: 'a{}', [sheetOf(2)]: 'b{}' }])
})
test('sent away while one is locked he goes, takes out what he can, says what is left and can be told again', async ($, on) => {
  const it = around({ files: { [sheetOf(1)]: withLedge('a{}'), [sheetOf(2)]: withLedge('b{}') }, locked: new Set([sheetOf(1)]) })
  const clock = engine(on, it)
  await $.session.start(START)
  const ui = (await $.ui.mount(row)) as unknown as Mounted
  await clock.advance(100)
  expect((await shown(ui)).alt).toBe('Clawd: idle')
  expect((await $.command.run(typed('off'))).text).toBe(STILL_THERE)
  expect([(await shown(ui)).alt, it.files]).toEqual([undefined, { [sheetOf(1)]: withLedge('a{}'), [sheetOf(2)]: 'b{}' }])
  it.locked.clear()
  expect((await $.command.run(typed('off'))).text).toBe(OFF_THE_BOX)
  expect(it.files[sheetOf(1)]).toBe('a{}')
})
test('asked for again while an update of the extension is locked, he stays as he was', async ($, on) => {
  const it = around({ files: { [sheetOf(1)]: withLedge('a{}'), [sheetOf(2)]: 'b{}' }, locked: new Set([sheetOf(2)]) })
  const clock = engine(on, it)
  await $.session.start(START)
  const ui = (await $.ui.mount(row)) as unknown as Mounted
  await clock.advance(100)
  expect((await $.command.run(typed('on'))).text).toBe(NO_BOX)
  expect([(await shown(ui)).alt, it.files]).toEqual(['Clawd: idle', { [sheetOf(1)]: withLedge('a{}'), [sheetOf(2)]: 'b{}' }])
})
test('sent away before he is all there, he is gone and does not come back', async ($, on) => {
  let go = (): void => undefined
  const it = around({ editors: [], slow: new Promise<void>(done => (go = done)) })
  const clock = engine(on, it)
  await $.session.start(START)
  const before = await $.ui.mount(row)
  const both = [$.command.run(typed('on')), $.command.run(typed('off'))]
  await clock.advance(100)
  go()
  expect((await Promise.all(both)).map(({ text }) => text)).toEqual([ON_THE_BOX, OFF_THE_BOX])
  await before.unmount()
  await clock.advance(6 * 60_000)
  const ui = (await $.ui.mount(row)) as unknown as Mounted
  await clock.advance(100)
  expect([(await shown(ui)).alt, it.files]).toEqual([undefined, { [sheetOf(1)]: 'a{}' }])
})
test('after /clear he is still there', async ($, on) => {
  const it = around()
  const clock = engine(on, it)
  await $.session.start(START)
  const before = await $.ui.mount(row)
  await clock.advance(100)
  await before.unmount()
  it.isForgotten = true
  const ui = (await $.ui.mount(row)) as unknown as Mounted
  expect((await shown(ui)).alt).toBe('Clawd: idle')
})
test('where no stylesheet is there he can not come, and going leaves nothing', async ($, on) => {
  engine(on, around({ editors: [], files: {} }))
  await $.session.start(START)
  await $.ui.mount(row)
  expect((await $.command.run(typed('on'))).text).toBe(NO_BOX)
  expect((await $.command.run(typed('off'))).text).toBe(OFF_THE_BOX)
})
test('where the extension can not be found he says so, and stays away', async ($, on) => {
  engine(on, around({ editors: [], says: () => undefined }))
  await $.session.start(START)
  const ui = (await $.ui.mount(row)) as unknown as Mounted
  for (const word of ['on', 'off']) expect((await $.command.run(typed(word))).text).toBe(NOT_FOUND)
  expect((await shown(ui)).alt).toBe(undefined)
})
for (const program of ['readlink', 'ps'])
  test(`without PowerShell it is found with ${program}`, async ($, on) => {
    const it = around({ editors: [], says: ([one]) => (one === program ? `${PROGRAM}\n` : undefined) })
    engine(on, it)
    await $.session.start(START)
    await $.ui.mount(row)
    expect((await $.command.run(typed('on'))).text).toBe(ON_THE_BOX)
  })
test('PowerShell is told to write a folder such as José as it is', async ($, on) => {
  const command: string[] = []
  engine(on, around({ editors: [], says: argv => (command.push(...argv), undefined) }))
  await $.session.start(START)
  await $.ui.mount(row)
  await $.command.run(typed('on'))
  expect(command.find(word => word.includes('Get-Process'))?.startsWith('[Console]::OutputEncoding=[Text.Encoding]::UTF8;')).toBe(true)
})
test('the rules are added once, and take the place of older ones', () => {
  const once = withLedge('a{b:c}')
  expect(withLedge(once)).toBe(once)
  expect(withLedge(once.replace('right:12px', 'right:99px'))).toBe(once)
  expect(once.startsWith('a{b:c}')).toBe(true)
  expect(withoutLedge(once)).toBe('a{b:c}')
  // Whatever somebody else has added since is left alone.
  expect(withoutLedge(`${once}d{}`)).toBe('a{b:c}d{}')
})
test('he is not cut off where the rows of other mods have to be scrolled', () => {
  const rule = withLedge('').split('\n').find(line => line.startsWith('[data-engine-site=AbovePrompt]:has(') && line.includes('contain:none'))
  expect(rule).toContain(';mask:none!important')
})
test('every version of the extension gets them, also one that comes later', async ($, on) => {
  const other = `${HOME}/other.thing-1/webview/index.css`
  const it = around({ files: { [sheetOf(1)]: 'a{}', [sheetOf(1, 'index')]: 'b{}', [other]: 'c{}' } })
  const clock = engine(on, it)
  await $.session.start(START)
  const ui = await $.ui.mount(row)
  await clock.advance(1000)
  await ui.unmount()
  expect(it.files).toEqual({ [sheetOf(1)]: withLedge('a{}'), [sheetOf(1, 'index')]: withLedge('b{}'), [other]: 'c{}' })
  it.files[sheetOf(2)] = 'd{}'
  await clock.advance(6 * 60_000)
  await $.ui.mount(row)
  await clock.advance(10)
  expect(it.files[sheetOf(2)]).toBe(withLedge('d{}'))
})
