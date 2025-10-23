const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  selectVideo: () => ipcRenderer.invoke('select-video'),
  selectImage: () => ipcRenderer.invoke('select-image'),
  selectOutputFolder: () => ipcRenderer.invoke('select-output-folder'),
  getVideoInfo: (videoPath) => ipcRenderer.invoke('get-video-info', videoPath),
  exportClips: (data) => ipcRenderer.invoke('export-clips', data),
  onExportProgress: (callback) => {
    ipcRenderer.on('export-progress', (event, data) => callback(data));
  }
});
