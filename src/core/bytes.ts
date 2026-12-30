/** Reads a file that ships with the app. In the single-page version it's packed into the page, and the desktop app doesn't let pages fetch that, so it's unpacked by hand. */
export async function bytes(url: string): Promise<Uint8Array<ArrayBuffer>> {
  if (url.startsWith('data:')) return Uint8Array.from(atob(url.slice(url.indexOf(',') + 1)), c => c.charCodeAt(0))
  const r = await fetch(url); if (!r.ok) throw new Error("Part of the app didn't load. Check your connection, then try again."); return new Uint8Array(await r.arrayBuffer())
}
