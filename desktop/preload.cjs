const { contextBridge, ipcRenderer } = require('electron');
const closeHandlers = new Set();
ipcRenderer.on('prepare-close', async () => { try { for(const handler of closeHandlers) await handler(); ipcRenderer.send('close-ready',true); } catch { ipcRenderer.send('close-ready',false); } });
contextBridge.exposeInMainWorld('eloDesktop', {
  selectSpace: (scope,notify=false) => ipcRenderer.invoke('select-space',scope,notify),
  accountStorage: (action,value,key) => ipcRenderer.invoke('account-storage',action,value,key),
  onAuthUrl: handler => {
    const listen=(_,url)=>handler(url);
    ipcRenderer.on('auth-url',listen);
    ipcRenderer.send('auth-ready');
    return ()=>ipcRenderer.removeListener('auth-url',listen);
  },
  theme: ipcRenderer.sendSync('get-theme') === 'light' ? 'light' : 'dark',
  palette: ipcRenderer.sendSync('get-palette'),
  setPalette: value => ipcRenderer.invoke('set-palette',value),
  density: ipcRenderer.sendSync('get-density'),
  setDensity: value => ipcRenderer.invoke('set-density',value),
  setTheme: theme => ipcRenderer.invoke('set-theme', theme),
  onReminder: handler => { const listener = (_event, value) => handler(value); ipcRenderer.on('reminder', listener); return () => ipcRenderer.removeListener('reminder', listener); },
  exportPdf: (name, bytes) => ipcRenderer.invoke('export-pdf', name, bytes),
  openDataFolder: () => ipcRenderer.invoke('open-data-folder'),
  onBeforeClose: handler => { closeHandlers.add(handler); return () => closeHandlers.delete(handler); }
});
