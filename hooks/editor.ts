import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'

import { holds, keeper } from './keeper'
import type { Access } from './keeper'
import { homeNow, setLedge } from './ledge'

/**
 * Whether he is there in an editor's chat panel. To stand on the message box there he needs a few rules in the stylesheets of the
 * Claude Code extension, and nobody has those changed without asking for it, with `/clawd on`. `/clawd off` takes them out again. That
 * counts for this one editor, so what is kept is where the extensions of those are that have him.
 */
type Homes = readonly string[]
type Step = { home: string; isThere: boolean }
const editors = atom({ plugin: 'busy-clawd', key: 'editors' } as const, null as Homes | null)
const homesFrom = (kept: unknown): Homes => (Array.isArray(kept) ? kept.filter(one => typeof one === 'string') : [])
const kept = keeper<Homes, Step>({
  from: homesFrom,
  merge: (all, { home, isThere }) => [...homesFrom(all).filter(one => one !== home), ...(isThere ? [home] : [])],
})
function held($: EngineInterface): Access<Homes, Step> {
  return holds<Homes, Step>($, 'editors', () => read($, editors), latest => update($, editors, latest))
}
/** Which of them this one is, once that is known. */
const thisEditor = atom({ plugin: 'busy-clawd', key: 'thisEditor' } as const, null as string | null)
async function knowHome($: EngineInterface): Promise<string | undefined> {
  const home = await homeNow($)
  if (home !== undefined && (await read($, thisEditor)) !== home) await update($, thisEditor, () => home)

  return home
}

/** Whether he is there. Nobody waits for the store, or for where this is: until both are known he simply isn't. */
export async function isInThisEditor($: EngineInterface): Promise<boolean> {
  const [all, home] = await Promise.all([kept.soFar(held($)), read($, thisEditor)])

  return home !== null && all.includes(home)
}
export async function lookAtEditors($: EngineInterface): Promise<void> {
  await kept.lookAgain(held($))
}

/** The stylesheets are changed by one at a time: whatever was asked for last is how they end up. */
let last: Promise<unknown> = Promise.resolve()
const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
  const next = last.then(work, work)
  last = next

  return next
}
/** Has him come to this editor from now on, or no more, and says whether the stylesheets are as they have to be for that. If he can't come, all is left as it was. */
export async function keepInEditor($: EngineInterface, isThere: boolean): Promise<boolean> {
  const home = await knowHome($).catch(() => undefined)
  if (home === undefined) return false
  // Sent away he is gone in any case, and before anyone could add the rules again.
  if (!isThere) await kept.keep(held($), { home, isThere })
  const isDone = await inTurn(() => setLedge($, home, isThere)).catch(() => false)
  if (isThere && isDone) await kept.keep(held($), { home, isThere })
  if (isThere && !isDone) await inTurn(() => setLedge($, home, false)).catch(() => false)

  return isDone
}

/** Has the rules there if he is. Where nobody ever asked for him, not even where this is gets looked up. */
async function keepUp($: EngineInterface): Promise<void> {
  await lookAtEditors($)
  if ((await kept.soFar(held($))).length === 0) return
  const home = await knowHome($)
  if (home !== undefined) await inTurn(async () => (await isInThisEditor($)) && setLedge($, home, true))
}
/** How often the rules are looked for, in milliseconds. */
const EVERY = 5 * 60_000
let lookedAt: number | undefined
/** An update of the extension comes without the rules, so they are looked for now and then. Another session may have sent him away since. */
export async function lookAtLedge($: EngineInterface): Promise<void> {
  const now = await $.clock.now()
  if (lookedAt !== undefined && Math.abs(now - lookedAt) < EVERY) return
  lookedAt = now
  // This comes as he is drawn, and nothing can be written meanwhile, so it is done in a moment.
  $.clock.after(1, () => void keepUp($).catch(() => undefined))
}
