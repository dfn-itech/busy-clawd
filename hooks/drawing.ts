import type { Style } from './cells'
import { greet, typing } from './clicks'
import { betweenOf, dropOf, idleOf, stillOf, stillTimeOf, timeOf } from './motion'
import type { Live } from './motion'
import { STILL_PAGE } from './nap'
import { paint } from './pixels'
import { frame, JUMP } from './scenes'
import type { Part } from './scenes'
import { TINY_HOPS } from './tiny'
import { stillPage, STILL_RED } from './trying'

/** Him and everyone beside him as they are just now: the same picture for his own drawing and for a film of him. */
export const draw = (live: Live, { room, style }: { room: number; style?: Style | undefined }, isStill: boolean): Part[] => {
  paint.isCoarse = style !== undefined
  paint.isCoarsest = style === 'quarters'
  const shown = isStill && live.shown !== undefined ? { ...live.shown, t: live.shown.act === 'zeds' ? STILL_PAGE : stillPage(live.shown.act), ...(live.shown.red !== undefined && { red: STILL_RED }) } : live.shown
  const helpers = isStill ? live.helpers.map(helper => ({ ...helper, age: 60, isBlinking: false, ...(helper.leaving !== undefined && { leaving: helper.cut === undefined ? JUMP : 3 }) })) : typing(live)
  greet(live, isStill)
  const between = isStill ? stillOf(live) : betweenOf(live)

  return frame(live.scene, isStill ? stillTimeOf(live) : timeOf(live), live.computer, shown, { helpers, room, most: live.most, swarm: live.swarm, tiny: isStill ? live.tiny.map(one => ({ ...one, age: 60, isBlinking: false, ...(one.leaving !== undefined && { leaving: TINY_HOPS }) })) : live.tiny }, dropOf(live), isStill ? undefined : idleOf(live), !isStill && live.lids.shut > 0, between)
}
