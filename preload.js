const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('printHostAPI', {
  getInitialState: () => ipcRenderer.invoke('host:get-initial-state'),
  selectBaseDir: () => ipcRenderer.invoke('host:select-base-dir'),
  openBaseDir: () => ipcRenderer.invoke('host:open-base-dir'),
  openFile: (filePath) => ipcRenderer.invoke('host:open-file', filePath),
  openFolder: (folderPath) => ipcRenderer.invoke('host:open-folder', folderPath),
  syncStore: () => ipcRenderer.invoke('host:sync-store'),

  refreshNetwork: () => ipcRenderer.invoke('host:refresh-network'),
  selectIp: (ip) => ipcRenderer.invoke('host:select-ip', ip),
  printQrPage: () => ipcRenderer.invoke('host:print-qr-page'),
  updateSettings: (partialSettings) => ipcRenderer.invoke('host:update-settings', partialSettings),

  updateJobStatus: (jobId, status) => ipcRenderer.invoke('host:update-job-status', { jobId, status }),
  deleteJob: (jobId, deleteFile = true) => ipcRenderer.invoke('host:delete-job', { jobId, deleteFile }),
  deleteStudent: (studentId, deleteFiles = true) => ipcRenderer.invoke('host:delete-student', { studentId, deleteFiles }),
  clearCompleted: (deleteFiles = false) => ipcRenderer.invoke('host:clear-completed', { deleteFiles }),

  onQueueUpdated: (callback) => {
    const listener = (_event, snapshot) => callback(snapshot);
    ipcRenderer.on('event:queue-updated', listener);
    return () => ipcRenderer.removeListener('event:queue-updated', listener);
  },
  onNetworkUpdated: (callback) => {
    const listener = (_event, networkInfo) => callback(networkInfo);
    ipcRenderer.on('event:network-updated', listener);
    return () => ipcRenderer.removeListener('event:network-updated', listener);
  },
  onNewUpload: (callback) => {
    const listener = (_event, info) => callback(info);
    ipcRenderer.on('event:new-upload', listener);
    return () => ipcRenderer.removeListener('event:new-upload', listener);
  }
});
