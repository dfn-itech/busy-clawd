import { atom, read, update } from 'claude-code'
import type { EngineInterface, RenderElement, RenderInput } from 'claude-code'

import type { Dials, Doing, Everyone } from '../types'
import { chosenNow } from './choices'
import { carry, greetFromButton, step } from './clicks'
import { wornNow } from './closet'
import { companyNow } from './company'
import { dialsNow } from './dialled'
import { sizeOf } from './dials'
import { draw } from './drawing'
import { isInThisEditor } from './editor'
import { arrives } from './entrance'
import { filmOf, heldOf, MOST } from './film'
import type { Film, View } from './film'
import { doingNow } from './head'
import { seeWhatHeDoes } from './lookups'
import { begin, FRAMES_PER_TICK, hear, move, setDials, tick } from './motion'
import type { Live } from './motion'
import { movementNow } from './movement'
import { ownFor } from './own'
import { deliver } from './post'
import type { Chosen } from './repertoire'
import { HEIGHT, HELPER_WIDTH, MOST_HELPERS, WIDTH } from './scenes'
import type { Part } from './scenes'

/**
 * Where he is in the editor's chat panel. It has no place beside the message box and can't run a drawing of its own, but it plays an SVG
 * that moves by itself. So he lives on here instead, a stretch ahead of the time, and is sent piece by piece: a film that plays once while
 * he moves, and one picture while he holds still, as the editor paints a film anew all the time, whatever there is to see. Each piece begins
 * just where the last one ends. If there is something else for him to do meanwhile, a new stretch begins where he is by then.
 *
 * `ledge.ts` has him stand on the message box. Without that he would have a frame to himself, so he only says what to do.
 */

/** Pixels on the screen for each of his. */
const SCALE = 2.25
const TICK_MS = 100
/** How long a stretch is, in tenths of a second: while there is work, while he passes the time, and while he sleeps. */
const [WORKS, WAITS, SLEEPS] = [80, 200, 600] as const
/** No film is made shorter than that, however long it gets, in tenths of a second. */
const SHORTEST = 20
/** How long he has to hold still for that to be a piece of its own. Any shorter, and the editor would be told something new all the time. */
const HOLDS = 5

type Wants = { doing: Doing; everyone: Everyone; most: number; chosen: Chosen; dials: Dials; own?: string }
/**
 * A stretch of his life: him at the beginning of each tenth of a second of it and at its end, and all there is to see in between. Whoever
 * asked for less motion sees him `calm` for all of it.
 */
export type Stretch = { shots: readonly Part[][]; lives: readonly Live[]; calm: readonly Part[]; room: number }
/** A piece of that, from which tenth of a second to which. */
export type Piece = { film: Film; from: number; to: number }

const lengthFor = ({ scene, wanted, helpers, idle, doing }: Live): number =>
  scene === 'sleep' && wanted === 'sleep' ? SLEEPS : (scene === 'idle' && wanted === 'idle' && helpers.length === 0 && doing.shell !== 'running' && doing.watch !== 'running') || idle !== undefined ? WAITS : WORKS
/** Him, going on from there as he does now, for so many tenths of a second. */
const goOn = (from: Live, room: number, lasts: number): { shots: Part[][]; lives: Live[] } => {
  const live = carry(from)
  const shots: Part[][] = []
  const lives: Live[] = [carry(live)]
  let looks = ''
  for (let i = 0; i < lasts; i++) {
    for (let n = 0; n < FRAMES_PER_TICK; n++) {
      if (n === 0) {
        live.now += TICK_MS
        tick(live, true, room)
      }
      deliver(live, room, false)
      move(live, room, false)
      step(live, false)
      const shot = draw(live, { room }, false)
      const last = shots.at(-1)
      const isLikeLast = looks === (looks = String(shot))
      // While nothing changes it is one and the same, so that it is easy to tell for how long.
      shots.push(isLikeLast && last !== undefined ? last : shot)
    }
    lives.push(carry(live))
  }

  return { shots, lives }
}
/** What he does from there on. */
export const stretchFrom = (live: Live, room: number): Stretch => ({ ...goOn(live, room, lengthFor(live)), calm: draw(carry(live), { room }, true), room })
/** Until when he holds still from there on. */
const holdsUntil = ({ shots, lives }: Stretch, from: number): number => {
  let i = from * FRAMES_PER_TICK + 1
  while (i < shots.length && shots[i] === shots[i - 1]) i += 1

  return i === shots.length ? lives.length - 1 : Math.floor(i / FRAMES_PER_TICK)
}
/** The moment of a film that stands for how he is without any motion. */
const CALM = -1
/** The next piece from there on. `take` is another for each, or the editor would go on with one it had before. */
export const pieceFrom = (stretch: Stretch, from: number, take: number): Piece => {
  const { shots, lives, calm, room } = stretch
  const view: View = [0, 0, WIDTH + room * HELPER_WIDTH, HEIGHT]
  const end = lives.length - 1
  const held = holdsUntil(stretch, from)
  if (held - from >= HOLDS) return { film: heldOf(shots[from * FRAMES_PER_TICK] ?? [], calm, view), from, to: held }
  let to = from + 1
  while (to < end && holdsUntil(stretch, to) - to < HOLDS) to += 1
  // It ends as he then holds still. The next piece may come a little late, and nobody sees that.
  if (to < end) to += 1
  for (; ; to = Math.max(from + SHORTEST, from + ((to - from) >> 1))) {
    const moments = Array.from({ length: (to - from) * FRAMES_PER_TICK }, (_, i) => i)
    const film = filmOf(moment => (moment === CALM ? calm : (shots[from * FRAMES_PER_TICK + moment] ?? [])), { moments, rests: 0, still: CALM, pace: (1000 / TICK_MS) * FRAMES_PER_TICK, take }, view)
    if (film.plays.length <= MOST || to - from <= SHORTEST) return { film, from, to }
  }
}

// ---- What is on ----

const again = atom({ plugin: 'busy-clawd', key: 'reel' } as const, 0)
/** The stretch and the piece of it that is on, and when the stretch began. */
let on: { stretch: Stretch; piece: Piece; key: string; since: number } | undefined
let takes = 0
let isClicked = false
let timer: { cancel: () => void } | undefined
function lookAgain($: EngineInterface): void {
  void update($, again, n => n + 1).catch(() => undefined)
}
/** Him as he is at that time of the stretch that is on. */
const nowOn = (now: number): Live | undefined => on?.stretch.lives[Math.max(on.piece.from, Math.min(on.piece.to, Math.round((now - on.since) / TICK_MS)))]

/** What is on from now on: the same, the next piece, or a new stretch if there is anything new for him or the last one is over. */
function filmNow($: EngineInterface, wants: Wants, fits: number, now: number, arrival: number | undefined): Piece & { room: number } {
  const { doing, everyone, most, chosen, dials } = wants
  const was = nowOn(now)
  const room = (was?.helpers.length ?? 0) === 0 && doing.helpers.length === 0 ? 0 : fits
  const key = JSON.stringify([wants, room])
  // The clock was set back: the piece that is on counts from now.
  if (on !== undefined && now < on.since + on.piece.from * TICK_MS) on = { ...on, since: now - on.piece.from * TICK_MS }
  const isOver = on !== undefined && now >= on.since + on.piece.to * TICK_MS
  if (on === undefined || on.key !== key || isClicked || (isOver && on.piece.to === on.stretch.lives.length - 1)) {
    const live = was === undefined ? begin(doing, everyone, arrival, most, chosen, now, dials) : carry(was)
    live.now = now
    if (was !== undefined) {
      live.wants = everyone
      live.most = most
      live.chosen = chosen
      setDials(live, dials)
      hear(live, doing)
    }
    if (isClicked) greetFromButton(live, room, () => draw(live, { room }, false))
    isClicked = false
    const stretch = stretchFrom(live, room)
    on = { stretch, piece: pieceFrom(stretch, 0, (takes += 1)), key, since: now }
  } else if (isOver) {
    const from = on.piece.to
    // It may be a little late by now. He was as the last piece ended all that time, so he goes on from there.
    on = { ...on, piece: pieceFrom(on.stretch, from, (takes += 1)), since: now - from * TICK_MS }
  }
  timer?.cancel()
  timer = $.clock.after(Math.max(1, on.since + on.piece.to * TICK_MS - now), () => lookAgain($))

  return { ...on.piece, room: on.stretch.room }
}

export async function inEditor($: EngineInterface, e: RenderInput<'AbovePrompt', 'vscode'>): Promise<RenderElement | undefined> {
  if (e.props.hasSurvey || !(await isInThisEditor($))) return undefined
  await read($, again)
  const [doing, worn, movement, most, chosen, dials] = await Promise.all([doingNow($), wornNow($), movementNow($), companyNow($), chosenNow($), dialsNow($)])
  const dressed = await ownFor($, worn, chosen)
  const arrival = await arrives($, chosen)
  void seeWhatHeDoes($)
  const size = sizeOf(dials) * SCALE
  const fits = Math.max(0, Math.min(most, MOST_HELPERS, Math.floor((e.props.bodyColumns * 7 - WIDTH * size) / (HELPER_WIDTH * size))))
  const { film, room } = filmNow($, { doing, ...dressed, most, chosen, dials }, fits, await $.clock.now(), arrival)
  const { Box, Button, Svg, Text } = $.ui.resolve(e)
  const greet = (): void => {
    isClicked = true
    lookAgain($)
  }

  return (
    <Box>
      <Box display="none">
        <Svg source={movement === 'always' ? film.always : film.plays} alt={`Clawd: ${doing.act}`} width={(WIDTH + room * HELPER_WIDTH) * size} height={HEIGHT * size} />
        <Button key="clawd" plain label="Clawd" onPress={greet} />
      </Box>
      <Text dimColor>Clawd: reload this window to see him</Text>
    </Box>
  )
}
