import type { EngineInterface } from 'claude-code'

/**
 * Has him stand on the editor's message box, over the conversation, where the extension's own Clawd stands before the first message. A mod
 * can't float anything there, so a few rules are added at the end of the extension's own stylesheets. An update of the extension comes in a
 * folder of its own, without them. So they are looked for again now and then, in every version that is there, and mostly are in place before
 * the window is loaded with a new one. `editor.ts` only has any of this done for those who asked for him there.
 */

const [CLAWD, SITE, STACK] = ['img[alt^="Clawd:"]', '[data-engine-site=AbovePrompt]', '[data-engine-surface=above-prompt]'] as const
/** The box with him in it, and the one around that with what is said without these rules. */
const [HIS, AROUND] = [`${SITE} :has(>${CLAWD})`, `${SITE} :has(>*>${CLAWD})`] as const
/** The band if there is nobody else's row in it. */
const ALONE = `>*>:only-child>*>${CLAWD}`
const NOTHING = 'height:0!important;min-height:0!important;margin:0!important;padding:0!important;border:0!important;background:none!important;overflow:visible!important'
const RULES = [
  `${STACK}:has(${CLAWD}){overflow:visible!important}`,
  // Rows that are too many get a scroll bar, and a mask that fades their edges. It would cut off all that is outside them, which he is.
  `${SITE}:has(${CLAWD}){contain:none!important;-webkit-mask:none!important;mask:none!important}`,
  `${AROUND}{position:static!important}`,
  `${AROUND}>:not(:has(>${CLAWD})){display:none!important}`,
  `${HIS}{display:block!important;position:absolute!important;bottom:100%;right:12px;z-index:1;pointer-events:none;width:max-content!important}`,
  `${SITE} ${CLAWD}{display:block;max-width:none!important;max-height:none!important}`,
  `${HIS}>canvas{pointer-events:none}`,
  `${HIS}>button{position:absolute!important;bottom:0;right:0;height:60%!important;min-height:0!important;width:auto!important;min-width:0!important;aspect-ratio:1.1;transform:translateX(-139%);margin:0!important;padding:0!important;opacity:0!important;pointer-events:auto;cursor:pointer;overflow:hidden}`,
  `${STACK}:has(>:last-child>${SITE}${ALONE}):not(:has(>:nth-child(3))){height:0!important;min-height:0!important;margin:0!important;gap:0!important}`,
  `:has(>${SITE}${ALONE}){${NOTHING}}`,
  `:has(>${SITE}${ALONE})>[data-engine-mark]{display:none!important}`,
  `${SITE}:has(${ALONE}){${NOTHING}}`,
  `${SITE}:has(${ALONE})::before{display:none!important}`,
  `:has(>${STACK} ${CLAWD})>[data-clawd]{display:none!important}`,
].join('\n')
const [FROM, TO] = ['/* busy-clawd: from here */', '/* busy-clawd: to here */'] as const
const ADDED = `\n${FROM}\n${RULES}\n${TO}\n`
const SHEETS = ['newLook.css', 'index.css'] as const

/** A stylesheet without these rules, or an older copy of them. */
export const withoutLedge = (sheet: string): string => {
  const [from, to] = [sheet.indexOf(`\n${FROM}`), sheet.lastIndexOf(TO)]

  return from === -1 || to < from ? sheet : sheet.slice(0, from) + sheet.slice(to + TO.length).replace(/^\n/, '')
}
/** The same with them at its end. */
export const withLedge = (sheet: string): string => withoutLedge(sheet) + ADDED
/**
 * How to ask for the program that a process runs, by its number. A session isn't told its own, and a home may hold several editors, each with
 * an extension of its own. The first that works is taken: Windows, which has to be told to write names such as José in UTF-8, Linux, the Mac.
 */
const askFor = (pid: string): string[][] => [
  ['powershell.exe', '-NoProfile', '-NonInteractive', '-Command', `[Console]::OutputEncoding=[Text.Encoding]::UTF8;(Get-Process -Id ${pid}).Path`],
  ['readlink', `/proc/${pid}/exe`],
  ['ps', '-o', 'comm=', '-p', pid],
]
async function findHome($: EngineInterface): Promise<string | undefined> {
  const { CLAUDE_PID: pid = '' } = await $.process.hookEnv()
  if (!/^\d+$/.test(pid)) return undefined
  for (const words of askFor(pid)) {
    const said = await $.process.run(words).catch(() => undefined)
    const [, folder] = /^(.+)[\\/]anthropic\.claude-code-[^\\/]+[\\/]resources[\\/]native-binary[\\/][^\\/]+$/.exec(said?.stdout.trim() ?? '') ?? []
    if (folder !== undefined) return folder
  }

  return undefined
}
let home: string | undefined
/** The same for whoever can't wait: only if it is known by now. */
export const homeSoFar = (): string | undefined => home
/** The folder with the extensions of this editor, or nothing if this session wasn't started by one of them. It is only asked for until it is known. */
export async function homeNow($: EngineInterface): Promise<string | undefined> {
  home ??= await findHome($)

  return home
}
/** The stylesheets in there that are to be changed: of this extension, and of every other version of it. */
async function sheets($: EngineInterface, folder: string): Promise<string[]> {
  const versions = (await $.fs.list(folder)).filter(one => one.kind === 'dir' && one.name.startsWith('anthropic.claude-code-'))
  const all = versions.flatMap(({ name }) => SHEETS.map(sheet => `${folder}/${name}/webview/${sheet}`))
  const areThere = await Promise.all(all.map(path => $.fs.exists(path)))

  return all.filter((_, i) => areThere[i])
}
/** Has one say something else. That is written beside it and put in its place at once, so that no window ever loads half of it. */
async function replace($: EngineInterface, path: string, sheet: string): Promise<void> {
  const fresh = `${path}.${Math.random().toString(36).slice(2)}`
  try {
    await $.fs.write(fresh, sheet)
    await $.fs.rename(fresh, path)
  } catch (error) {
    await $.fs.remove(fresh).catch(() => undefined)
    throw error
  }
}
/** Adds them where they are missing. As much is read as they take, and all of it only if they aren't there. */
async function add($: EngineInterface, path: string): Promise<void> {
  const { size } = await $.fs.stat(path)
  if ((await $.fs.read(path, { offset: Math.max(0, size - ADDED.length), length: ADDED.length })) === ADDED) return
  await replace($, path, withLedge(await $.fs.read(path)))
}
/** Takes them out again, and nothing else: whatever is there besides stays as it is. */
async function remove($: EngineInterface, path: string): Promise<void> {
  const sheet = await $.fs.read(path)
  if (withoutLedge(sheet) !== sheet) await replace($, path, withoutLedge(sheet))
}
/** Has the rules in all stylesheets there, or in none, and says whether that is so now. One that can't be changed keeps nobody from the others. */
export async function setLedge($: EngineInterface, folder: string, isThere: boolean): Promise<boolean> {
  const all = await sheets($, folder)
  let done = 0
  for (const path of all) {
    try {
      await (isThere ? add($, path) : remove($, path))
      done += 1
    } catch {
      // It is locked, or not ours to change. That is what the answer is for.
    }
  }

  return done === all.length && (all.length > 0 || !isThere)
}
