import { app, shell } from 'electron'
import { autoUpdater } from 'electron-updater'

/* A newer version downloads by itself and goes in when the app closes.
   A Mac only lets a signed app replace itself, and a .deb needs your password, so those two get a download button instead. */
const installs = process.platform === 'win32' || !!process.env.APPIMAGE
let found: (x: { installs: boolean }) => void
const ready = new Promise<{ installs: boolean }>(ok => { found = ok })
export const updateReady = () => ready
export async function updateNow() { if (installs) autoUpdater.quitAndInstall(true, true); else await shell.openExternal('https://github.com/granty451/MatterLab/releases/latest') }

export function startUpdates() {
  if (!app.isPackaged || process.env.MATTERLAB_DATA) return // The tests use their own settings folder, and shouldn't be swapped out half way.
  autoUpdater.autoDownload = autoUpdater.autoInstallOnAppQuit = installs
  autoUpdater.on(installs ? 'update-downloaded' : 'update-available', () => found({ installs }))
  autoUpdater.on('error', () => {}) // No internet, most likely. The next look tries again.
  const look = () => { autoUpdater.checkForUpdates()?.catch(() => {}) }
  look(); setInterval(look, 4 * 3600e3)
}
