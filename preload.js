const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('enlaceApp', {
  getVersion: () => ipcRenderer.invoke('enlace:version'),
  checkForUpdates: () => ipcRenderer.invoke('enlace:check-updates'),
  downloadUpdate: () => ipcRenderer.invoke('enlace:download-update'),
  installUpdate: () => ipcRenderer.invoke('enlace:install-update'),
  onUpdateEvent: callback => {
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('enlace:update-event', listener);
    return () => ipcRenderer.removeListener('enlace:update-event', listener);
  },
});
