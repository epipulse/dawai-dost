/* Dawai Dost Care (Windows): the small, fixed set of computer features the web app may use.
   Only patient backup files: choose a folder, save a locked backup there, list them back. */
'use strict';
const {contextBridge, ipcRenderer} = require('electron');
contextBridge.exposeInMainWorld('DDDesktop', {
  getFolder: () => ipcRenderer.invoke('bk:get-folder'),
  chooseFolder: () => ipcRenderer.invoke('bk:choose-folder'),
  openFolder: () => ipcRenderer.invoke('bk:open-folder'),
  saveBackup: (b) => ipcRenderer.invoke('bk:save', b),
  copyAll: (records) => ipcRenderer.invoke('bk:copy-all', (records || []).flatMap((r) => (r.backups || []).map((x) => ({patient: r.name, patientUid: r.patientUid, personId: r.personId, at: x.at, blob: x.blob})))),
  listBackups: () => ipcRenderer.invoke('bk:list')
});
