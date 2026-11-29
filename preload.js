const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('enlaceApp', {
  getVersion: () => ipcRenderer.invoke('enlace:version'),
  restoreLogin: () => ipcRenderer.invoke('enlace:auth:restore'),
  createAccount: details => ipcRenderer.invoke('enlace:auth:create-account', details),
  login: details => ipcRenderer.invoke('enlace:auth:login', details),
  logout: () => ipcRenderer.invoke('enlace:auth:logout'),
  getNetworkInfo: () => ipcRenderer.invoke('enlace:network-info'),
  setScreenSharing: active => ipcRenderer.invoke('enlace:set-screen-sharing', active),
  requestControlConsent: participantId => ipcRenderer.invoke('enlace:request-control-consent', participantId),
  revokeControl: () => ipcRenderer.invoke('enlace:revoke-control'),
  sendRemoteInput: input => ipcRenderer.invoke('enlace:remote-input', input),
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
  onControlEvent: callback => {
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('enlace:control-event', listener);
    return () => ipcRenderer.removeListener('enlace:control-event', listener);
  },
});
