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
  `${SITE}:has(${CLAWD}){contain:none!important}`,
  `${AROUND}{position:static!important}`,
  `${AROUND}>:not(:has(>${CLAWD})){display:none!important}`,
  `${HIS}{display:block!important;position:absolute!important;bottom:100%;right:12px;z-index:1;pointer-events:none;width:max-content!important}`,
  `${SITE} ${CLAWD}{display:block;max-width:none!important;max-height:none!important}`,
  `${HIS}>canvas{pointer-events:none}`,
  `${HIS}>:not(img,canvas){position:absolute!important;bottom:0;right:0;height:60%!important;min-height:0!important;width:auto!important;min-width:0!important;aspect-ratio:1.1;transform:translateX(-139%);margin:0!important;padding:0!important;opacity:0!important;pointer-events:auto;cursor:pointer;overflow:hidden}`,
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
 * an extension of its own. The first that works is taken: Windows, Linux, the Mac.
 */
const askFor = (pid: string): string[][] => [
  ['powershell.exe', '-NoProfile', '-NonInteractive', '-Command', `(Get-Process -Id ${pid}).Path`],
  ['readlink', `/proc/${pid}/exe`],
  ['ps', '-o', 'comm=', '-p', pid],
]
/** The folder with the extensions of this editor; empty if this session wasn't started by one of them. */
let home: string | undefined
async function findHome($: EngineInterface): Promise<string> {
  const { CLAUDE_PID: pid = '' } = await $.process.hookEnv()
  if (!/^\d+$/.test(pid)) return ''
  for (const words of askFor(pid)) {
    const said = await $.process.run(words).catch(() => undefined)
    const [, folder] = /^(.+)[\\/]anthropic\.claude-code-[^\\/]+[\\/]resources[\\/]native-binary[\\/][^\\/]+$/.exec(said?.stdout.trim() ?? '') ?? []
    if (folder !== undefined) return folder
  }

  return ''
}
/** Where the stylesheets are, of this extension and of every other version of it beside that. */
async function versions($: EngineInterface): Promise<string[]> {
  home ??= await findHome($)
  if (home === '') return []
  const folder = home

  return (await $.fs.list(folder)).filter(one => one.kind === 'dir' && one.name.startsWith('anthropic.claude-code-')).map(one => `${folder}/${one.name}/webview`)
}
/** Those of the stylesheets that are there. */
async function sheets($: EngineInterface): Promise<string[]> {
  const all = (await versions($)).flatMap(at => SHEETS.map(name => `${at}/${name}`))
  const areThere = await Promise.all(all.map(path => $.fs.exists(path)))

  return all.filter((_, i) => areThere[i])
}
const originalOf = (path: string): string => `${path}.before-clawd`
/**
 * Adds them wherever they are missing, and says whether there was any place for them. As much is read of each stylesheet as they take, and
 * all of it only if they aren't there.
 */
export async function keepLedge($: EngineInterface): Promise<boolean> {
  const all = await sheets($)
  for (const path of all) {
    const { size } = await $.fs.stat(path)
    if ((await $.fs.read(path, { offset: Math.max(0, size - ADDED.length), length: ADDED.length })) === ADDED) continue
    const sheet = await $.fs.read(path)
    if (!sheet.includes(FROM)) await $.fs.copy(path, originalOf(path))
    // Written beside it and put in its place at once, so that no window ever loads half of it.
    const fresh = `${path}.${Math.random().toString(36).slice(2)}`
    await $.fs.write(fresh, withLedge(sheet))
    await $.fs.rename(fresh, path)
  }

  return all.length > 0
}
/** Takes them out again: each stylesheet is then the very file that came with the extension. */
export async function takeLedge($: EngineInterface): Promise<boolean> {
  const all = await sheets($)
  for (const path of all) {
    const sheet = await $.fs.read(path)
    if (!sheet.includes(FROM)) continue
    if (await $.fs.exists(originalOf(path))) await $.fs.rename(originalOf(path), path)
    else await $.fs.write(path, withoutLedge(sheet))
  }

  return all.length > 0
}
