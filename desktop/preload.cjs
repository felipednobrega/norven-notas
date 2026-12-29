const { contextBridge, ipcRenderer } = require('electron');
const closeHandlers = new Set();
ipcRenderer.on('prepare-close', async () => { try { for(const handler of closeHandlers) await handler(); ipcRenderer.send('close-ready',true); } catch { ipcRenderer.send('close-ready',false); } });
contextBridge.exposeInMainWorld('eloDesktop', {
  accountStorage: (action,value) => ipcRenderer.invoke('account-storage',action,value),
  theme: ipcRenderer.sendSync('get-theme') === 'light' ? 'light' : 'dark',
  density: ipcRenderer.sendSync('get-density'),
  setDensity: value => ipcRenderer.invoke('set-density',value),
  setTheme: theme => ipcRenderer.invoke('set-theme', theme),
  onReminder: handler => { const listener = (_event, value) => handler(value); ipcRenderer.on('reminder', listener); return () => ipcRenderer.removeListener('reminder', listener); },
  exportPdf: (name, bytes) => ipcRenderer.invoke('export-pdf', name, bytes),
  openDataFolder: () => ipcRenderer.invoke('open-data-folder'),
  onBeforeClose: handler => { closeHandlers.add(handler); return () => closeHandlers.delete(handler); }
});
