const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('forcecode', Object.freeze({
  ask: (provider, messages, ollamaUrl) => ipcRenderer.invoke('forcecode:ask', { provider, messages, ollamaUrl }),
}));
