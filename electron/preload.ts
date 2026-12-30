import { contextBridge, ipcRenderer } from 'electron'
// Electron puts its own words in front of an error. Take them off so people see ours.
const ask = (name: string, ...a: unknown[]) => ipcRenderer.invoke(name, ...a).catch((e: Error) => { throw new Error(e.message.replace(/^Error invoking remote method '.*?': (Error: )?/, '')) })
contextBridge.exposeInMainWorld('matter', { open: () => ask('open'), save: (n: string, d: string, k: string) => ask('save', n, d, k), saveProject: (n: string, f: unknown) => ask('saveProject', n, f) })
