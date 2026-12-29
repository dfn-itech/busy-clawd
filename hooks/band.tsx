import { atom, read, update } from 'claude-code'
import type { ClientPointerEvent, EngineInterface, RenderElement, RenderInput } from 'claude-code'

import type { Dials, Doing, Everyone } from '../types'
import { chosenNow } from './choices'
import { carry, press, step } from './clicks'
import { wornNow } from './closet'
import { companyNow } from './company'
import { dialsNow } from './dialled'
import { sizeOf } from './dials'
import { draw } from './drawing'
import { editorNow } from './editor'
import { arrives } from './entrance'
import { filmOf, MOST } from './film'
import type { Film, View } from './film'
import { doingNow } from './head'
import { seeWhatHeDoes } from './lookups'
import { begin, FRAMES_PER_TICK, hear, move, setDials, tick } from './motion'
import type { Live } from './motion'
import { movementNow } from './movement'
import { ownFor } from './own'
import { LEFT, PER_COLUMN, PER_ROW } from './pixels'
import { deliver } from './post'
import type { Chosen } from './repertoire'
import { HEIGHT, HELPER_WIDTH, MOST_HELPERS, WIDTH } from './scenes'
import type { Part } from './scenes'

/**
 * Where he is in the editor's chat panel. It has no place beside the message box and can't run a drawing of its own, but it plays an SVG
 * that moves by itself. So he lives on here instead, a stretch ahead of the time, and each stretch is sent as a film that plays once. The
 * next one begins just where that ends. If there is something else for him to do meanwhile, it begins where he is by then.
 *
 * `ledge.ts` has him stand on the message box. Without that he would have a frame to himself, so he only says what to do.
 */

/** Pixels on the screen for each of his. */
const SCALE = 1.5
const TICK_MS = 100
/** How long a stretch is, in tenths of a second: while there is work, while he passes the time, and while he sleeps. */
const [WORKS, WAITS, SLEEPS] = [80, 200, 600] as const
/** No stretch is made shorter than that, however long its film gets. */
const SHORTEST = 20

export type Wants = { doing: Doing; everyone: Everyone; most: number; chosen: Chosen; dials: Dials }
/** A stretch of his life: him at the beginning of each tenth of a second of it and at its end, and the film of it. */
export type Stretch = { film: Film; lives: readonly Live[]; room: number }

const lengthFor = ({ scene, wanted, helpers, idle, doing }: Live): number =>
  scene === 'sleep' && wanted === 'sleep' ? SLEEPS : (scene === 'idle' && wanted === 'idle' && helpers.length === 0 && doing.shell !== 'running' && doing.watch !== 'running') || idle !== undefined ? WAITS : WORKS
/** Him, going on from there as he does now, for so many tenths of a second. */
const goOn = (from: Live, room: number, lasts: number): { shots: Part[][]; lives: Live[] } => {
  const live = carry(from)
  const shots: Part[][] = []
  const lives: Live[] = [carry(live)]
  for (let i = 0; i < lasts; i++) {
    for (let n = 0; n < FRAMES_PER_TICK; n++) {
      if (n === 0) {
        live.now += TICK_MS
        tick(live, true, room)
      }
      deliver(live, room, false)
      move(live, room, false)
      step(live, false)
      shots.push(draw(live, { room }, false))
    }
    lives.push(carry(live))
  }

  return { shots, lives }
}
/** What he does from there on, as long as it fits in a film. `take` is another for each, or the editor would go on with one it had before. */
export const stretchFrom = (live: Live, room: number, take: number): Stretch => {
  const { shots, lives } = goOn(live, room, lengthFor(live))
  const view: View = [0, 0, WIDTH + room * HELPER_WIDTH, HEIGHT]
  for (let lasts = lives.length - 1; ; lasts = Math.max(SHORTEST, lasts >> 1)) {
    const film = filmOf(moment => shots[moment] ?? [], { moments: Array.from({ length: lasts * FRAMES_PER_TICK }, (_, i) => i), rests: 0, still: 0, pace: (1000 / TICK_MS) * FRAMES_PER_TICK, take }, view)
    if (film.always.length <= MOST || lasts <= SHORTEST) return { film, lives: lives.slice(0, lasts + 1), room }
  }
}

// ---- What is on ----

const again = atom({ plugin: 'busy-clawd', key: 'reel' } as const, 0)
let on: (Stretch & { key: string; since: number }) | undefined
let takes = 0
let isClicked = false
let timer: { cancel: () => void } | undefined
function lookAgain($: EngineInterface): void {
  void update($, again, n => n + 1).catch(() => undefined)
}
/** Him as he is at that time of the stretch that is on. */
const nowOn = (now: number): Live | undefined => on?.lives[Math.max(0, Math.min(on.lives.length - 1, Math.round((now - on.since) / TICK_MS)))]

/** A click on him, as a drawing of his own would get it: in the middle of him. */
const click = (live: Live, room: number): void => {
  const at: ClientPointerEvent = { type: 'down', button: 'left', x: 0, y: 0, fine: { x: (room * HELPER_WIDTH + LEFT + 14) / PER_COLUMN, y: (HEIGHT - 12) / PER_ROW } } as ClientPointerEvent
  press(live, room, at, () => draw(live, { room }, false))
}

/** Him from now on, if there is anything new for him or his stretch is over. */
function filmNow($: EngineInterface, wants: Wants, fits: number, now: number, arrival: number | undefined): Stretch {
  const { doing, everyone, most, chosen, dials } = wants
  const key = JSON.stringify([wants, fits])
  const lasts = on === undefined ? 0 : (on.lives.length - 1) * TICK_MS
  if (on !== undefined && on.key === key && !isClicked && now < on.since + lasts) return on
  const was = nowOn(now)
  const live = was === undefined ? begin(doing, everyone, arrival, most, chosen, now, dials) : carry(was)
  live.now = now
  if (was !== undefined) {
    live.wants = everyone
    live.most = most
    live.chosen = chosen
    setDials(live, dials)
    hear(live, doing)
  }
  const room = live.helpers.length === 0 && doing.helpers.length === 0 ? 0 : fits
  if (isClicked) click(live, room)
  isClicked = false
  on = { ...stretchFrom(live, room, (takes += 1)), key, since: now }
  timer?.cancel()
  timer = $.clock.after((on.lives.length - 1) * TICK_MS, () => lookAgain($))

  return on
}

export async function inEditor($: EngineInterface, e: RenderInput<'AbovePrompt', 'vscode'>): Promise<RenderElement | undefined> {
  if (e.props.hasSurvey || (await editorNow($)) === 'off') return undefined
  await read($, again)
  const [doing, now, worn, movement, most, chosen, dials] = await Promise.all([doingNow($), $.clock.now(), wornNow($), movementNow($), companyNow($), chosenNow($), dialsNow($)])
  await ownFor($, worn, chosen)
  const arrival = await arrives($, chosen)
  void seeWhatHeDoes($)
  const size = sizeOf(dials) * SCALE
  const fits = Math.max(0, Math.min(most, MOST_HELPERS, Math.floor((e.props.bodyColumns * 7 - WIDTH * size) / (HELPER_WIDTH * size))))
  const { film, room } = filmNow($, { doing, everyone: worn, most, chosen, dials }, fits, now, arrival)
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
