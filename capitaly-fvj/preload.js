const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('capitalyUpdater', {
  getVersion: () => ipcRenderer.invoke('capitaly:version'),
  checkForUpdates: () => ipcRenderer.invoke('capitaly:check-updates'),
  downloadUpdate: () => ipcRenderer.invoke('capitaly:download-update'),
  installUpdate: () => ipcRenderer.invoke('capitaly:install-update'),
  onUpdateEvent: callback => {
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('capitaly:update-event', listener);
    return () => ipcRenderer.removeListener('capitaly:update-event', listener);
  }
});
