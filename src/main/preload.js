const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  search: (q) => ipcRenderer.invoke('search-modrinth', q),
  getMinecraftVersions: () => ipcRenderer.invoke('get-minecraft-versions'),
  getVersions: (projectId) => ipcRenderer.invoke('get-project-versions', projectId),
  downloadUrls: (urls) => ipcRenderer.invoke('download-urls', urls),
  installModpack: (modpack) => ipcRenderer.invoke('install-modpack', modpack),
  getConfig: () => ipcRenderer.invoke('get-config'),
  getAppVersion: () => ipcRenderer.invoke('get-app-version'),
  setConfig: (cfg) => ipcRenderer.invoke('set-config', cfg),
  exportModpack: (modpack) => ipcRenderer.invoke('export-modpack', modpack),
  importModpack: () => ipcRenderer.invoke('import-modpack'),
  backupPack: () => ipcRenderer.invoke('backup-pack'),
  restorePack: () => ipcRenderer.invoke('restore-pack'),
  checkUpdates: () => ipcRenderer.invoke('check-updates'),
  triggerAppUpdateCheck: () => ipcRenderer.invoke('trigger-app-update-check'),
  searchCurseForge: (q) => ipcRenderer.invoke('search-curseforge', q),
  analyzePackHealth: (pack) => ipcRenderer.invoke('analyze-pack-health', pack),
  chooseModsFolder: () => ipcRenderer.invoke('choose-mods-folder'),
  readMinecraftUser: () => ipcRenderer.invoke('read-minecraft-user'),
  restartApp: () => ipcRenderer.invoke('restart-app')
  ,
  log: (msg) => ipcRenderer.send('renderer-log', String(msg))
});


ipcRenderer.on('noop', () => {});
(function forwardConsole(){
  try{
    const methods = ['log','info','warn','error','debug'];
    methods.forEach(m => {
      const orig = console[m];
      console[m] = function(...args){
        try{ ipcRenderer.send('renderer-log', `[console.${m}] ${args.map(a=>String(a)).join(' ')}`); }catch(e){}
        try{ orig.apply(console, args); }catch(e){}
      };
    });

    window.addEventListener('error', (e)=>{
      try{ ipcRenderer.send('renderer-log', `[window.error] ${e && e.message}`); }catch(e){}
    });
    window.addEventListener('unhandledrejection', (e)=>{
      try{ ipcRenderer.send('renderer-log', `[unhandledrejection] ${e && e.reason && e.reason.stack || e.reason || e}`); }catch(e){}
    });
  }catch(e){}
})();


ipcRenderer.on('download-progress', (event, payload) => {
  window.dispatchEvent(new CustomEvent('download-progress', { detail: payload }));
});

ipcRenderer.on('download-complete', (event, payload) => {
  window.dispatchEvent(new CustomEvent('download-complete', { detail: payload }));
});

ipcRenderer.on('app-update-available', (event, payload) => {
  window.dispatchEvent(new CustomEvent('app-update-available', { detail: payload }));
});

ipcRenderer.on('update-check', (event, payload) => {
  window.dispatchEvent(new CustomEvent('update-check', { detail: payload }));
});

ipcRenderer.on('update-available', (event, payload) => {
  window.dispatchEvent(new CustomEvent('update-available', { detail: payload }));
});

ipcRenderer.on('update-download-progress', (event, payload) => {
  window.dispatchEvent(new CustomEvent('update-download-progress', { detail: payload }));
});

ipcRenderer.on('update-downloaded', (event, payload) => {
  window.dispatchEvent(new CustomEvent('update-downloaded', { detail: payload }));
});

ipcRenderer.on('update-error', (event, payload) => {
  window.dispatchEvent(new CustomEvent('update-error', { detail: payload }));
});
