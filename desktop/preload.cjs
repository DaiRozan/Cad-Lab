const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('cadDesktop', {
  isDesktop: true,
  version: '2.0.0',
  openFile: () => ipcRenderer.invoke('cad:open-file'),
  saveFile: (opts) => ipcRenderer.invoke('cad:save-file', opts),
  printToPdf: (opts) => ipcRenderer.invoke('cad:print-pdf', opts),
  nativeInfo: () => ipcRenderer.invoke('cad:native-info'),
  minimize: () => ipcRenderer.invoke('win:minimize'),
  maximize: () => ipcRenderer.invoke('win:maximize'),
  close: () => ipcRenderer.invoke('win:close'),
})
