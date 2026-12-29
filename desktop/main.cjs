const { app, BrowserWindow, ipcMain, dialog, shell, Notification, nativeTheme } = require('electron');
const { spawn } = require('node:child_process');
const { join } = require('node:path');
const { randomUUID } = require('node:crypto');
const { startReminderScheduler } = require('./reminder-scheduler.cjs');
let reminderScheduler;
const liveNotifications = new Set();
const shutdownToken = randomUUID();
let allowClose = false, shutdownStarted = false;
const { mkdirSync } = require('node:fs');
const { writeFile, appendFile, readFile } = require('node:fs/promises');
let mainWindow, backend, origin, quitting = false;
app.setName('Nórven');
// O perfil e a trava de instância pertencem à pasta das instalações anteriores.
const dataDir = join(app.getPath('appData'), 'Elo');
mkdirSync(dataDir, { recursive: true });
app.setPath('userData', dataDir);
app.setPath('sessionData', dataDir);
const icon = join(__dirname, 'norven.png');
const themePath = join(dataDir, 'theme.txt');
const densityPath=join(dataDir,'density.txt');
let density='normal',densityWrite=Promise.resolve();
const backgrounds = { dark: '#08090b', light: '#f5f7fa' };
let themeWrite = Promise.resolve();
if(process.platform === 'win32') app.setAppUserModelId('com.elo.notas');
if (!app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', () => { if (mainWindow) { if (mainWindow.isMinimized()) mainWindow.restore(); mainWindow.focus(); } });
app.on('window-all-closed', () => app.quit());
app.on('before-quit', event => {
  if (quitting) return;
  event.preventDefault();
  if (mainWindow && !mainWindow.isDestroyed() && !allowClose) { mainWindow.webContents.send('prepare-close'); return; }
  if (shutdownStarted) return;
  shutdownStarted = true;
  reminderScheduler?.stop();
  (async () => {
    await themeWrite.catch(() => {});
    try { if (origin) await fetch(origin + '/api/shutdown', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({token: shutdownToken}), signal: AbortSignal.timeout(6000) }); } catch {}
    await new Promise(resolve => { if (!backend || backend.exitCode !== null) return resolve(); backend.once('exit',resolve); setTimeout(resolve,6000).unref(); });
    quitting = true; backend?.kill(); app.quit();
  })();
});
app.whenReady().then(async () => {
  const savedDensity=await readFile(densityPath,'utf8').catch(()=>'normal');
  if(['compact','expanded'].includes(savedDensity))density=savedDensity;
  const savedTheme = await readFile(themePath, 'utf8').catch(error => {
    if (error.code !== 'ENOENT') console.warn('Não foi possível ler o tema.', error);
  });
  nativeTheme.themeSource = savedTheme === 'light' ? 'light' : 'dark';
  if (process.platform === 'darwin' && !app.isPackaged) app.dock?.setIcon(icon);
  const node = app.isPackaged ? join(process.resourcesPath, 'runtime', process.platform === 'win32' ? 'node.exe' : 'node') : process.env.ELO_NODE_PATH;
  if (!node) { dialog.showErrorBox(app.getName(), 'Execute o aplicativo com pnpm desktop.'); return app.quit(); }
  const root = app.isPackaged ? app.getAppPath() : join(__dirname, '..');
  backend = spawn(node, [join(root, 'server', 'index.js'), '--production'], {
    cwd: root, env: { ...process.env, ELO_DATA_DIR: dataDir, ELO_DESKTOP: '1', ELO_SHUTDOWN_TOKEN: shutdownToken, PORT: '0', NODE_ENV: 'production' }, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe']
  });
  let buffer = '';
  const ready = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('O aplicativo demorou para iniciar. Consulte elo.log na pasta de dados.')), 45000);
    backend.stdout.on('data', chunk => { buffer += chunk.toString(); const match = buffer.match(/ELO_READY:(\d+)/); if (match) { clearTimeout(timer); resolve(`http://127.0.0.1:${match[1]}`); } });
    backend.once('error', error => { clearTimeout(timer); reject(error); });
    backend.once('exit', code => { if (!origin) { clearTimeout(timer); reject(new Error(`Não foi possível iniciar o banco local (${code}).`)); } });
  });
  backend.stderr.on('data', chunk => appendFile(join(dataDir, 'elo.log'), chunk).catch(() => {}));
  try { origin = await ready; }
  catch (error) { dialog.showErrorBox('Não foi possível abrir o Nórven', error.message); return app.quit(); }
  backend.on('exit', () => { if (!quitting && !shutdownStarted) { dialog.showErrorBox(app.getName(), 'O serviço local foi encerrado. Reabra o aplicativo.'); app.quit(); } });
  mainWindow = new BrowserWindow({ width: 1440, height: 940, minWidth: 840, minHeight: 600, backgroundColor: backgrounds[nativeTheme.themeSource], icon, title: 'Nórven — seu espaço de ideias', autoHideMenuBar: true,
    webPreferences: { preload: join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true } });
  mainWindow.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  mainWindow.webContents.on('will-navigate', (event, url) => { if (!url.startsWith(origin + '/')) event.preventDefault(); });
  mainWindow.webContents.session.setPermissionRequestHandler(async (contents, permission, callback, details) => {
    const audio = contents === mainWindow?.webContents && permission === 'media'
      && details.isMainFrame && details.requestingUrl?.startsWith(origin+'/')
      && details.mediaTypes?.length === 1 && details.mediaTypes[0] === 'audio';
    if (!audio) return callback(false);
    try {
      const choice=await dialog.showMessageBox(mainWindow,{message:'Permitir o uso do microfone nesta gravação?',buttons:['Cancelar','Permitir'],cancelId:0,defaultId:0});
      callback(choice.response===1);
    } catch { callback(false); }
  });
  mainWindow.webContents.session.on('will-download', (_event, item) => item.setSaveDialogOptions({ title: 'Salvar arquivo do Nórven' }));
  mainWindow.on('close', event => { if (!allowClose && !quitting) { event.preventDefault(); mainWindow.webContents.send('prepare-close'); } });
  await mainWindow.loadURL(origin);
  mainWindow.show();
  reminderScheduler = startReminderScheduler({origin,deliver:async reminder=>{
    if(!mainWindow || mainWindow.isDestroyed()) throw new Error('A janela do Nórven não está disponível.');
    mainWindow.webContents.send('reminder', {reminder,event:'due'});
    if(Notification.isSupported()) {
      const notification = new Notification({title:reminder.kind==='event'?'Nórven · compromisso':'Nórven · lembrete',icon,body:reminder.title+(reminder.description?'\n'+reminder.description.slice(0,150):''),silent:!reminder.alarm});
      liveNotifications.add(notification);
      notification.on('click',()=>{if(mainWindow&&!mainWindow.isDestroyed()){if(mainWindow.isMinimized())mainWindow.restore();mainWindow.show();mainWindow.focus();mainWindow.webContents.send('reminder',{reminder,event:'open'});}});
      notification.on('close',()=>liveNotifications.delete(notification));
      notification.on('failed',()=>liveNotifications.delete(notification));
      try{notification.show();}catch{liveNotifications.delete(notification);}
    }
  },onError:error=>appendFile(join(dataDir,'elo.log'),'Lembretes: '+error.message+'\n').catch(()=>{})});
});
// Synchronous in-memory read before first paint, independent of the macOS appearance.
ipcMain.handle('account-storage',async(event,action,value)=>{
  if(event.sender!==mainWindow?.webContents || !event.senderFrame.url.startsWith(origin+'/')) throw Error('Origem inválida');
  const {safeStorage}=require('electron');
  const file=join(dataDir,'norven-session.bin');
  if(action==='remove')return require('node:fs/promises').rm(file,{force:true});
  if(action==='read'){
    try{return safeStorage.decryptString(await readFile(file))}
    catch(e){if(e.code==='ENOENT')return null;throw e}
  }
  if(action==='write')await writeFile(file,safeStorage.encryptString(value));
});
ipcMain.on('get-density',event=>{
  event.returnValue=event.sender===mainWindow?.webContents && event.senderFrame===event.sender.mainFrame ? density : 'normal';
});
ipcMain.handle('set-density',(event,value)=>{
  if(event.sender!==mainWindow?.webContents || event.senderFrame!==event.sender.mainFrame ||
    !['compact','normal','expanded'].includes(value))throw Error('Densidade inválida.');
  density=value;
  densityWrite=densityWrite.catch(()=>{}).then(()=>writeFile(densityPath,value,'utf8'));
  return densityWrite;
});
ipcMain.on('get-theme', event => {
  event.returnValue = event.sender === mainWindow?.webContents &&
    event.senderFrame === event.sender.mainFrame && nativeTheme.themeSource === 'light' ? 'light' : 'dark';
});
ipcMain.handle('set-theme', (event, theme) => {
  if (event.sender !== mainWindow?.webContents || event.senderFrame !== event.sender.mainFrame ||
      (theme !== 'dark' && theme !== 'light')) throw new Error('Tema inválido.');
  nativeTheme.themeSource = theme;
  mainWindow.setBackgroundColor(backgrounds[theme]);
  // A porta do servidor muda a cada inicialização. Grave a escolha no perfil estável.
  themeWrite = themeWrite.catch(() => {}).then(() => writeFile(themePath, theme, 'utf8'));
  return themeWrite;
});
ipcMain.handle('export-pdf', async (event, name, bytes) => {
  if (event.sender !== mainWindow?.webContents || event.senderFrame !== event.sender.mainFrame ||
      typeof name !== 'string' || !/^[^\\/:*?"<>|\x00-\x1f]{1,185}\.pdf$/i.test(name) ||
      !(bytes instanceof Uint8Array) || Buffer.from(bytes.subarray(0,5)).toString() !== '%PDF-') {
    throw new Error('Documento PDF inválido.');
  }
  const result = await dialog.showSaveDialog(mainWindow, {
    title: 'Salvar PDF', defaultPath: name, filters: [{ name: 'PDF', extensions: ['pdf'] }]
  });
  if (result.canceled) return { canceled: true };
  await writeFile(result.filePath, bytes);
  return { success: true };
});
ipcMain.handle('open-data-folder', async event => { if (event.sender === mainWindow?.webContents) await shell.openPath(app.getPath('userData')); });

ipcMain.on('close-ready', (event, ready) => { if(event.sender !== mainWindow?.webContents) return; if(ready) { allowClose = true; mainWindow.close(); } else dialog.showMessageBox(mainWindow, {type:'info',title:'Conclua suas alterações',message:'Salve ou cancele o formulário aberto e aguarde qualquer arquivo terminar de salvar antes de fechar. Seus dados permanecem abertos.'}); });
