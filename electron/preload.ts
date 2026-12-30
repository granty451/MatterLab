import { contextBridge, ipcRenderer } from 'electron'
// Electron puts its own words in front of an error. Take them off so people see ours.
const ask = (name: string, ...a: unknown[]) => ipcRenderer.invoke(name, ...a).catch((e: Error) => { throw new Error(e.message.replace(/^Error invoking remote method '.*?': (Error: )?/, '')) })
const engine = { state: () => ask('engineState'), setUp: () => ask('engineSetUp'), cancel: () => ask('engineCancel'), remove: () => ask('engineRemove'), send: (m: unknown) => ask('engineSend', m), hear: (f: (m: unknown) => void) => { const g = (_: unknown, m: unknown) => f(m); ipcRenderer.on('engine', g); return () => { ipcRenderer.off('engine', g) } } }
contextBridge.exposeInMainWorld('matter', { engine, updateReady: () => ask('updateReady'), updateNow: () => ask('updateNow'), open: () => ask('open'), save: (n: string, d: string, k: string) => ask('save', n, d, k), saveProject: (n: string, f: unknown) => ask('saveProject', n, f) })
