const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('screenPicker', {
  getSources: () => ipcRenderer.invoke('enlace:screen-picker-sources'),
  select: sourceId => ipcRenderer.invoke('enlace:screen-picker-select', sourceId),
  cancel: () => ipcRenderer.invoke('enlace:screen-picker-cancel')
});
