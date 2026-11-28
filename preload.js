const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('enlaceApp', {
  getVersion: () => ipcRenderer.invoke('enlace:version'),
  getNetworkInfo: () => ipcRenderer.invoke('enlace:network-info'),
  checkForUpdates: () => ipcRenderer.invoke('enlace:check-updates'),
  downloadUpdate: () => ipcRenderer.invoke('enlace:download-update'),
  installUpdate: () => ipcRenderer.invoke('enlace:install-update'),
  onUpdateEvent: callback => {
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('enlace:update-event', listener);
    return () => ipcRenderer.removeListener('enlace:update-event', listener);
  },
  onNetworkEvent: callback => {
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('enlace:network-event', listener);
    return () => ipcRenderer.removeListener('enlace:network-event', listener);
  },
});
