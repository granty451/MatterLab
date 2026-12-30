/** The only files MatterLab writes inside a project folder. */
export const PROJECT_FILES = ['matterlab.json', 'structure.cif', 'structure.xyz']
/** A file name that is safe on Windows, Mac and Linux, and can't climb out of its folder. */
export function cleanName(n: unknown): string {
  const s = String(n).replace(/[^\p{L}\p{N}\-_(),. ]+/gu, '').replace(/^[. ]+|[. ]+$/g, '').slice(0, 80)
  return !s ? 'matterlab' : /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(s) ? `_${s}` : s
}
