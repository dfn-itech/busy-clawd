import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'

import type { InEditor } from '../types'
import { holds, keeper, oneOf } from './keeper'
import type { Access } from './keeper'
import { keepLedge, takeLedge } from './ledge'

/**
 * Whether he is there in an editor's chat panel. To stand on the message box there he needs a few rules in the stylesheets of the
 * Claude Code extension, and nobody has those changed without asking for it, with `/clawd on`. `/clawd off` puts them back.
 */
export const IN_EDITOR = [
  ['off', 'Off'],
  ['on', 'On'],
] as const
const editor = atom({ plugin: 'busy-clawd', key: 'editor' } as const, null as InEditor | null)

/** Which it is, whatever was kept or sent: only this one word has him there. */
export const inEditorFrom: (kept: unknown) => InEditor = oneOf<InEditor>(IN_EDITOR)
const kept = keeper({ from: inEditorFrom })
function held($: EngineInterface): Access<InEditor> {
  return holds($, 'editor', () => read($, editor), latest => update($, editor, latest))
}

/** Which it is now. Nobody waits for the store to say: until it does he simply isn't there. */
export async function editorNow($: EngineInterface): Promise<InEditor> {
  return kept.soFar(held($))
}
export async function lookAtEditor($: EngineInterface): Promise<void> {
  await kept.lookAgain(held($))
}

/** The stylesheets are changed by one at a time: whatever was asked for last is how they end up. */
let last: Promise<unknown> = Promise.resolve()
const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
  const next = last.then(work, work)
  last = next

  return next
}
/** Has him come there from now on, or no more, and says whether the stylesheets could be changed for that. If not, he doesn't come. */
export async function keepEditor($: EngineInterface, which: InEditor): Promise<boolean> {
  await kept.keep(held($), which)
  const isDone = await inTurn(() => (which === 'on' ? keepLedge($) : takeLedge($))).catch(() => false)
  if (which === 'on' && !isDone) await kept.keep(held($), 'off')

  return isDone
}

async function keepUp($: EngineInterface): Promise<void> {
  await lookAtEditor($)
  await inTurn(async () => (await editorNow($)) === 'on' && keepLedge($))
}
/** How often the rules are looked for, in milliseconds. */
const EVERY = 5 * 60_000
let lookedAt: number | undefined
/** An update of the extension comes without the rules, so they are looked for now and then. Another session may have sent him away since. */
export async function lookAtLedge($: EngineInterface): Promise<void> {
  const now = await $.clock.now()
  if (lookedAt !== undefined && now - lookedAt < EVERY) return
  lookedAt = now
  // This comes as he is drawn, and nothing can be written meanwhile, so it is done in a moment.
  $.clock.after(1, () => void keepUp($).catch(() => undefined))
}
