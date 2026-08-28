
var api = window.api;

api.log && api.log('renderer script loaded');

let config = null;
let selectedPack = null;

function $(id) { return document.getElementById(id); }

window.addEventListener('error', (ev) => {
	try { api.log && api.log('window error: ' + (ev && ev.message)); } catch(e){}
});

function showSplash() { $('splashScreen').classList.remove('hidden'); }
function hideSplash() { $('splashScreen').classList.add('hidden'); }

function showApp() { $('appView').classList.remove('hidden'); $('setupScreen').classList.add('hidden'); }
function showSetup() { $('setupScreen').classList.remove('hidden'); $('appView').classList.add('hidden'); }

function toast(text, type=''){
  const c = $('toastContainer');
  const el = document.createElement('div');
  el.className = 'toast ' + (type||'');
  el.textContent = text;
  c.appendChild(el);
  setTimeout(()=> el.remove(), 5000);
}

function openConfirm(title, message){
  $('confirmTitle').textContent = title;
  $('confirmMessage').textContent = message;
  $('confirmModal').setAttribute('aria-hidden', 'false');
  return new Promise((res)=>{
    function clean(){
      $('confirmModal').setAttribute('aria-hidden','true');
      $('confirmAccept').removeEventListener('click',accept);
      $('confirmCancel').removeEventListener('click',cancel);
    }
    function accept(){ clean(); res(true); }
    function cancel(){ clean(); res(false); }
    $('confirmAccept').addEventListener('click', accept);
    $('confirmCancel').addEventListener('click', cancel);
  });
}

async function initializeApp(){
  const appVersion = await api.getAppVersion();
  const versionBadge = document.getElementById('appVersionBadge');
  if (versionBadge) versionBadge.textContent = `v${appVersion}`;

  config = await api.getConfig();
  if(!config?.setupComplete){
    showSetup();
  } else {
    showApp();
  }

  if(config){
    $('welcomeName').textContent = config.minecraftNick || 'Giocatore';
    $('modsPath').textContent = config.minecraftModsPath || 'nessuna cartella impostata';
    $('welcomeNickMetric').textContent = config.minecraftNick || '---';
    $('welcomePathMetric').textContent = config.minecraftModsPath || '---';
  }

  
	$('setupChooseMods').addEventListener('click', async ()=>{
		try {
			const p = await api.chooseModsFolder();
			if(p){
				$('setupModsPath').value = p;
				config.minecraftModsPath = p;
				try { await api.setConfig(config); } catch(e){}
			}
		} catch (e) { console.warn('chooseModsFolder failed', e); }
	});
  $('setupSave').addEventListener('click', async ()=>{
    const nick = $('setupMinecraftNick').value.trim();
    const path = $('setupModsPath').value.trim();
    if(!nick || !path){ toast('Compila tutti i campi'); return; }
    config.minecraftNick = nick;
    config.minecraftModsPath = path;
    config.setupComplete = true;
    await api.setConfig(config);
    initializeApp();
  });

  $('settingsBtn').addEventListener('click', ()=> $('settingsModal').setAttribute('aria-hidden','false'));
  $('settingsCloseBtn').addEventListener('click', ()=> $('settingsModal').setAttribute('aria-hidden','true'));
  $('settingsChooseMods').addEventListener('click', async ()=>{
    const p = await api.chooseModsFolder();
    if(p) $('settingsModsPath').value = p;
  });
  $('settingsSaveBtn').addEventListener('click', async ()=>{
    config.minecraftNick = $('settingsNick').value;
    config.minecraftModsPath = $('settingsModsPath').value;
    config.theme = $('settingsTheme').value;
    await api.setConfig(config);
    toast('Impostazioni salvate. Riavvia per rendere effettive.');
    $('settingsModal').setAttribute('aria-hidden','true');
  });

	$('newPackBtn').addEventListener('click', async ()=>{
		
		const sel = $('newPackMcVersion');
		if (!sel || sel.options.length === 0 || sel.options[0].textContent.includes('Caricamento')) {
			try { await loadMinecraftVersions(); } catch (e) { console.warn('Failed to load mc versions', e); }
		}
		$('modpackCreateView').classList.remove('hidden');
	});
  $('createPackBtn').addEventListener('click', ()=>{
    const name = $('newPackName').value.trim();
    if(!name){ toast('Inserisci un nome per il modpack'); return; }
    const pack = { id: Date.now().toString(), name, mcVersion: $('newPackMcVersion').value, loader: $('newPackLoader').value, loaderVersion: $('newPackLoaderVersion').value, mods: [] };
    config.modpacks = config.modpacks || [];
    config.modpacks.push(pack);
    api.setConfig(config);
    renderModpackList();
    toast('Modpack creato');
  });

  $('modSearchBtn').addEventListener('click', async ()=>{
    const q = $('modSearchInput').value.trim();
    if(!q) return toast('Inserisci una query di ricerca');
    const results = await api.search(q);
    renderSearchResults(results.hits || []);
  });

  $('installSelectedPackBtn').addEventListener('click', async ()=>{
    if(!selectedPack) return toast('Seleziona un modpack');
    const ok = await openConfirm('Installa modpack', `Vai a installare ${selectedPack.name} nella cartella mods?`);
    if(!ok) return;
    const urls = selectedPack.mods.map(m=>m.downloadUrl).filter(Boolean);
    if(urls.length==0) return toast('Nessun file da scaricare');
    api.downloadUrls({ urls, targetFolder: config.minecraftModsPath, packId: selectedPack.id });
    toast('Download avviato');
  });

  api.on('download-progress', (ev)=>{
    
    console.log('progress', ev);
  });

  api.on('download-complete', (ev)=>{
    toast('Download completo: ' + (ev.file || ''));
  });

  api.on('app-update-available', (rel)=>{
    toast('Aggiornamento disponibile: ' + rel.name);
  });

  api.on('update-download-progress', (d)=>{
    const p = Math.round((d.percent||0)*100)/100;
    $('splashProgressBar').style.width = `${p}%`;
  });

  api.on('update-downloaded', ()=>{
    $('splashProgressBar').style.width = '100%';
    setTimeout(()=> api.restartApp(), 900);
  });

	renderModpackList();
}

function renderModpackList(){
  const el = $('modpackList');
  el.innerHTML = '';
  (config.modpacks||[]).forEach(p=>{
    const node = document.createElement('div');
    node.className = 'modpack-item';
    node.innerHTML = `<div><strong>${p.name}</strong><div style="font-size:12px;color:var(--muted)">${p.mcVersion} • ${p.loader} ${p.loaderVersion||''}</div></div><div style="display:flex;gap:8px"><button data-id="${p.id}" class="small-btn view">Apri</button><button data-id="${p.id}" class="small-btn export">Export</button><button data-id="${p.id}" class="small-btn delete">Elimina</button></div>`;
    el.appendChild(node);
    node.querySelector('.view').addEventListener('click', ()=> openPackDetail(p.id));
    node.querySelector('.export').addEventListener('click', ()=> api.exportModpack(p.id));
    node.querySelector('.delete').addEventListener('click', async ()=>{
      const ok = await openConfirm('Elimina pack', `Eliminare ${p.name}?`);
      if(!ok) return;
      config.modpacks = config.modpacks.filter(x=>x.id!==p.id);
      api.setConfig(config);
      renderModpackList();
      toast('Modpack eliminato');
    });
  });
}

function openPackDetail(id){
  selectedPack = config.modpacks.find(p=>p.id===id);
  $('selectedPackTitle').textContent = selectedPack.name;
  $('modpackCreateView').classList.add('hidden');
  $('modpackDetailView').classList.remove('hidden');
  renderSelectedMods();
}

function renderSelectedMods(){
  const list = $('selectedModsList');
  list.innerHTML = '';
  (selectedPack.mods||[]).forEach(m=>{
    const it = document.createElement('div');
    it.className = 'selected-mod-item';
    it.innerHTML = `<div><strong>${m.title}</strong><div style="font-size:12px;color:var(--muted)">${m.version||''}</div></div><div style="display:flex;gap:8px"><button class="small-btn remove">Rimuovi</button></div>`;
    it.querySelector('.remove').addEventListener('click', ()=>{
      selectedPack.mods = selectedPack.mods.filter(x=>x.id!==m.id);
      api.setConfig(config);
      renderSelectedMods();
    });
    list.appendChild(it);
  });
}

function renderSearchResults(hits){
  const list = $('detailResults');
  list.innerHTML = '';
  hits.forEach(h=>{
    const it = document.createElement('div');
    it.className = 'result-item';
    it.innerHTML = `<div style="display:flex;gap:12px;align-items:center"><img src="${h.icon || 'https://via.placeholder.com/64'}" /><div><strong>${h.title}</strong><div class="mod-meta">${h.description||''}</div></div></div><div class="result-item-actions"><button class="small-btn add">Aggiungi</button></div>`;
    it.querySelector('.add').addEventListener('click', ()=> addResultToPack(h));
    list.appendChild(it);
  });
}

async function addResultToPack(hit){
  if(!selectedPack) return toast('Seleziona un modpack prima');
  
  const ver = await api.getVersions(hit.project_id || hit.id);
  
  showVersionModal(ver, async (selected)=>{
    selectedPack.mods = selectedPack.mods || [];
    selectedPack.mods.push({ id: selected.id, title: hit.title, version: selected.version_number, downloadUrl: selected.files?.[0]?.url });
    await api.setConfig(config);
    renderSelectedMods();
    toast('Mod aggiunta al pack');
  });
}

function showVersionModal(versions, onSelect){
  const m = $('versionModal');
  const list = $('versionList');
  list.innerHTML = '';
  versions.forEach(v=>{
    const el = document.createElement('div');
    el.className = 'version-item';
    el.style.padding = '8px';
    el.innerHTML = `<div style="flex:1"><strong>${v.name || v.version_number}</strong><div style="font-size:12px;color:var(--muted)">${v.version_number || ''}</div></div><div><button class="small-btn choose">Scegli</button></div>`;
    el.querySelector('.choose').addEventListener('click', ()=>{
      m.setAttribute('aria-hidden','true');
      onSelect(v);
    });
    list.appendChild(el);
  });
  m.setAttribute('aria-hidden','false');
  $('versionCancel').addEventListener('click', ()=> m.setAttribute('aria-hidden','true'));
}

async function loadMinecraftVersions(){
  const res = await api.getMinecraftVersions();
  const sel = $('newPackMcVersion');
  sel.innerHTML = '';
  res.forEach(v=>{
    const o = document.createElement('option'); o.value = v; o.textContent = v; sel.appendChild(o);
  });
}

window.addEventListener('DOMContentLoaded', ()=>{
	api.log && api.log('DOM loaded');
	try{
		showSplash();
		api.log && api.log('splash shown');
		setTimeout(()=>{ hideSplash(); api.log && api.log('splash hidden'); }, 800);
		initializeApp();
		api.log && api.log('initializeApp called');
	}catch(e){ api.log && api.log('DOMContentLoaded error: ' + (e && e.stack)); }
});


window._app = { initializeApp };
const setupScreen = document.getElementById('setupScreen');
const appView = document.getElementById('appView');
const setupMinecraftNick = document.getElementById('setupMinecraftNick');
const setupModsPath = document.getElementById('setupModsPath');
const setupChooseMods = document.getElementById('setupChooseMods');
const setupSave = document.getElementById('setupSave');
const btnConfig = document.getElementById('btn-config');
const modsPathSpan = document.getElementById('modsPath');
const welcomeName = document.getElementById('welcomeName');
const welcomeMeta = document.getElementById('welcomeMeta');
const modpackListEl = document.getElementById('modpackList');
const newPackBtn = document.getElementById('newPackBtn');
const createPackBtn = document.getElementById('createPackBtn');
const newPackName = document.getElementById('newPackName');
const newPackMcVersion = document.getElementById('newPackMcVersion');
const newPackLoader = document.getElementById('newPackLoader');
const newPackLoaderVersion = document.getElementById('newPackLoaderVersion');
const modpackCreateView = document.getElementById('modpackCreateView');
const modpackDetailView = document.getElementById('modpackDetailView');
const selectedPackTitle = document.getElementById('selectedPackTitle');
const modSearchInput = document.getElementById('modSearchInput');
const modSearchBtn = document.getElementById('modSearchBtn');
const modSearchSort = document.getElementById('modSearchSort');
const modSearchCategory = document.getElementById('modSearchCategory');
const detailResults = document.getElementById('detailResults');
const manualModsInput = document.getElementById('manualModsInput');
const selectedModsList = document.getElementById('selectedModsList');
const installSelectedPackBtn = document.getElementById('installSelectedPackBtn');
const checkPackHealthBtn = document.getElementById('checkPackHealthBtn');
const packHealthPanel = document.getElementById('packHealthPanel');
const packHealthOutput = document.getElementById('packHealthOutput');
const versionModal = document.getElementById('versionModal');
const versionList = document.getElementById('versionList');
const versionCancel = document.getElementById('versionCancel');
const backToDashboardBtn = document.getElementById('backToDashboardBtn');
const contextMenu = document.getElementById('contextMenu');
const settingsBtn = document.getElementById('settingsBtn');
const importPackBtn = document.getElementById('importPackBtn');
const settingsModal = document.getElementById('settingsModal');
const settingsCloseBtn = document.getElementById('settingsCloseBtn');
const settingsBackBtn = document.getElementById('settingsBackBtn');
const settingsNick = document.getElementById('settingsNick');
const settingsModsPath = document.getElementById('settingsModsPath');
const settingsChooseMods = document.getElementById('settingsChooseMods');
const settingsTheme = document.getElementById('settingsTheme');
const settingsSaveBtn = document.getElementById('settingsSaveBtn');
const confirmModal = document.getElementById('confirmModal');
const confirmTitle = document.getElementById('confirmTitle');
const confirmMessage = document.getElementById('confirmMessage');
const confirmCancel = document.getElementById('confirmCancel');
const confirmAccept = document.getElementById('confirmAccept');
const splashScreen = document.getElementById('splashScreen');
const splashProgressBar = document.getElementById('splashProgressBar');

let appConfig = { minecraftNick: 'Giocatore', modpacks: [], minecraftModsPath: '' };
let currentResults = [];
let selectedPackId = null;
let contextPackId = null;
let pendingConfirmAction = null;
const FALLBACK_MINECRAFT_VERSIONS = ['1.21.1', '1.21', '1.20.4', '1.20.1', '1.19.2', '1.18.2'];

async function loadMinecraftVersionOptions() {
	const select = newPackMcVersion;
	const existing = select.value;

	try {
		const versions = await window.api.getMinecraftVersions();
		const list = Array.isArray(versions) && versions.length ? versions : FALLBACK_MINECRAFT_VERSIONS;
		const uniqueVersions = [...new Set(list.filter(Boolean))];

		select.innerHTML = uniqueVersions
			.map(version => `<option value="${version}">${version}</option>`)
			.join('');

		if (uniqueVersions.includes(existing)) {
			select.value = existing;
		} else {
			select.value = uniqueVersions[0] || '';
		}
	} catch (error) {
		select.innerHTML = FALLBACK_MINECRAFT_VERSIONS
			.map(version => `<option value="${version}">${version}</option>`)
			.join('');
		select.value = FALLBACK_MINECRAFT_VERSIONS[0];
	}
}


const COMPATIBILITY = {
	fabric: {
		'1.21.1': ['0.17.0','0.16.10','0.15.11'],
		'1.20.4': ['0.16.10','0.15.11']
	},
	forge: {
		'1.21.1': ['47.3.0','47.2.0'],
		'1.20.4': ['47.2.0']
	}
};

function updateLoaderVersions() {
	const loader = newPackLoader.value;
	const mc = newPackMcVersion.value;
	const target = (COMPATIBILITY[loader] && COMPATIBILITY[loader][mc]) || [];
	const select = newPackLoaderVersion;
	if (target.length) {
		select.innerHTML = target.map(v => `<option value="${v}">${v}</option>`).join('');
	} else {
		
		select.innerHTML = `<option value="latest">Ultima disponibile</option>`;
	}
}

newPackLoader.addEventListener('change', updateLoaderVersions);
newPackMcVersion.addEventListener('change', updateLoaderVersions);

function showToast(type, message) {
	const container = document.getElementById('toastContainer');
	if (!container) return;

	const toast = document.createElement('div');
	toast.className = `toast ${type}`;
	toast.textContent = message;

	container.appendChild(toast);

	setTimeout(() => {
		toast.style.opacity = '0';
		toast.style.transform = 'translateY(-6px)';
		setTimeout(() => toast.remove(), 180);
	}, 2600);
}

function showSplashProgress() {
	let progress = 0;
	const interval = setInterval(() => {
		progress += Math.random() * 18 + 10;
		if (progress >= 100) {
			progress = 100;
			clearInterval(interval);
			setTimeout(() => {
				splashScreen.classList.add('hidden');
			}, 180);
		}
		splashProgressBar.style.width = `${progress}%`;
	}, 110);
}

function applyTheme(theme) {
	const resolvedTheme = theme === 'dark' ? 'dark' : 'light';
	document.body.setAttribute('data-theme', resolvedTheme);
	appConfig.theme = resolvedTheme;
}

function openSettingsModal() {
	settingsNick.value = appConfig.minecraftNick || '';
	settingsModsPath.value = appConfig.minecraftModsPath || '';
	settingsTheme.value = appConfig.theme || 'light';
	settingsModal.setAttribute('aria-hidden', 'false');
}

function closeSettingsModal() {
	settingsModal.setAttribute('aria-hidden', 'true');
}

function openConfirmModal({ title = 'Conferma', message = 'Sei sicuro di voler continuare?', confirmText = 'Conferma', onConfirm = null }) {
	confirmTitle.textContent = title;
	confirmMessage.textContent = message;
	confirmAccept.textContent = confirmText;
	pendingConfirmAction = onConfirm;
	confirmModal.setAttribute('aria-hidden', 'false');
}

function closeConfirmModal() {
	confirmModal.setAttribute('aria-hidden', 'true');
	pendingConfirmAction = null;
}

settingsBtn.addEventListener('click', openSettingsModal);
settingsCloseBtn.addEventListener('click', closeSettingsModal);
settingsBackBtn.addEventListener('click', () => {
	closeSettingsModal();
	if (selectedPackId) {
		modpackCreateView.classList.remove('hidden');
		modpackDetailView.classList.add('hidden');
		selectedPackId = null;
	}
});
backToDashboardBtn.addEventListener('click', () => {
	selectedPackId = null;
	modpackCreateView.classList.remove('hidden');
	modpackDetailView.classList.add('hidden');
});
confirmCancel.addEventListener('click', closeConfirmModal);
confirmAccept.addEventListener('click', async () => {
	if (typeof pendingConfirmAction === 'function') {
		await pendingConfirmAction();
	}
	closeConfirmModal();
});
confirmModal.addEventListener('click', (event) => {
	if (event.target === confirmModal) closeConfirmModal();
});
settingsChooseMods.addEventListener('click', async () => {
	try {
		const chosen = await window.api.chooseModsFolder();
		if (chosen) {
			settingsModsPath.value = chosen;
			appConfig.minecraftModsPath = chosen;
			try { await window.api.setConfig(appConfig); } catch(e){}
		}
	} catch (e) { console.warn('chooseModsFolder failed', e); }
});
settingsSaveBtn.addEventListener('click', async () => {
	const nick = settingsNick.value.trim() || 'Giocatore';
	appConfig.minecraftNick = nick;
	appConfig.minecraftModsPath = settingsModsPath.value.trim() || appConfig.minecraftModsPath || '';
	appConfig.theme = settingsTheme.value || 'light';
	applyTheme(appConfig.theme);
	await window.api.setConfig(appConfig);
	showToast('success', 'Impostazioni salvate');
	closeSettingsModal();
	await window.api.restartApp();
});

const backupBtn = document.getElementById('backupBtn');
const restoreBtn = document.getElementById('restoreBtn');
const checkUpdatesBtn = document.getElementById('checkUpdatesBtn');

backupBtn.addEventListener('click', async () => {
	const res = await window.api.backupPack();
	if (res && res.ok) showToast('success', 'Backup creato: ' + (res.path || ''));
	else showToast('error', 'Backup fallito: ' + (res && res.message));
});

restoreBtn.addEventListener('click', async () => {
	const res = await window.api.restorePack();
	if (res && res.ok) {
		showToast('success', 'Ripristino completato');
		await loadConfig();
	} else showToast('error', 'Ripristino fallito: ' + (res && res.message));
});

checkUpdatesBtn.addEventListener('click', async () => {
	showToast('info', 'Controllo aggiornamenti...');
	const res = await window.api.triggerAppUpdateCheck();
	if (res && res.ok) {
		showToast('success', 'Controllo aggiornamenti avviato');
	} else {
		showToast('error', 'Controllo aggiornamenti fallito: ' + (res && res.message));
	}
});

function showAppView() {
	setupScreen.classList.add('hidden');
	appView.classList.remove('hidden');
}

function showSetupView() {
	appView.classList.add('hidden');
	setupScreen.classList.remove('hidden');
}

async function loadConfig() {
	appConfig = await window.api.getConfig();
	appConfig.modpacks = Array.isArray(appConfig.modpacks) ? appConfig.modpacks : [];
	appConfig.minecraftNick = appConfig.minecraftNick || 'Giocatore';
	appConfig.theme = appConfig.theme || 'light';
	applyTheme(appConfig.theme);
	modsPathSpan.textContent = appConfig.minecraftModsPath || 'non impostata';
	welcomeName.textContent = appConfig.minecraftNick;
	welcomeMeta.textContent = `Cartella mods: ${appConfig.minecraftModsPath || 'non impostata'}`;
	const nickMetric = document.getElementById('welcomeNickMetric');
	const pathMetric = document.getElementById('welcomePathMetric');
	if (nickMetric) nickMetric.textContent = appConfig.minecraftNick || 'Giocatore';
	if (pathMetric) pathMetric.textContent = appConfig.minecraftModsPath || 'Non impostata';
	renderModpackList();
}

async function initializeApp() {
	const detectedNick = await window.api.readMinecraftUser();
	appConfig = await window.api.getConfig();
	appConfig.modpacks = Array.isArray(appConfig.modpacks) ? appConfig.modpacks : [];
	appConfig.minecraftNick = appConfig.minecraftNick || detectedNick || 'Giocatore';
	appConfig.theme = appConfig.theme || 'light';
	applyTheme(appConfig.theme);
	setupMinecraftNick.value = appConfig.minecraftNick;
	setupModsPath.value = appConfig.minecraftModsPath || '';
	await loadMinecraftVersionOptions();

	if (!appConfig.setupComplete) {
		showSetupView();
	} else {
		showAppView();
		await loadConfig();
	}
}

setupChooseMods.addEventListener('click', async () => {
	const chosen = await window.api.chooseModsFolder();
	if (chosen) {
		setupModsPath.value = chosen;
		appConfig.minecraftModsPath = chosen;
	}
});

setupSave.addEventListener('click', async () => {
	const nick = setupMinecraftNick.value.trim() || 'Giocatore';
	appConfig.minecraftNick = nick;
	appConfig.minecraftModsPath = setupModsPath.value.trim() || appConfig.minecraftModsPath || '';
	appConfig.theme = appConfig.theme || 'light';
	appConfig.setupComplete = true;
	await window.api.setConfig(appConfig);
	await loadConfig();
	showAppView();
	showToast('success', 'Configurazione salvata');
});

btnConfig.addEventListener('click', async () => {
	const chosen = await window.api.chooseModsFolder();
	if (!chosen) return;
	appConfig.minecraftModsPath = chosen;
	await window.api.setConfig(appConfig);
	await loadConfig();
});

importPackBtn.addEventListener('click', async () => {
	try {
		const res = await window.api.importModpack();
		if (!res || !res.ok) {
			showToast('error', 'Importazione annullata o fallita');
			return;
		}

		const imported = res.modpack;
		if (!imported) return showToast('error', 'File non valido');

		
		if (Array.isArray(imported)) {
			imported.forEach(p => {
				p.id = p.id || Date.now().toString() + Math.floor(Math.random()*1000);
				appConfig.modpacks.push(p);
			});
		} else if (imported && typeof imported === 'object') {
			imported.id = imported.id || Date.now().toString();
			appConfig.modpacks.push(imported);
		}

		await window.api.setConfig(appConfig);
		await loadConfig();
		showToast('success', 'Modpack importato');
	} catch (e) {
		showToast('error', 'Errore: ' + e.message);
	}
});

newPackBtn.addEventListener('click', () => {
	modpackCreateView.classList.remove('hidden');
	modpackDetailView.classList.add('hidden');
	selectedPackId = null;
});

createPackBtn.addEventListener('click', async () => {
	const name = newPackName.value.trim();
	const mcVersion = newPackMcVersion.value;
	const loader = newPackLoader.value;
	const loaderVersion = newPackLoaderVersion.value;

	if (!name) {
		showToast('error', 'Inserisci il nome del modpack');
		return;
	}

	const pack = {
		id: Date.now().toString(),
		name,
		mcVersion,
		loader,
		loaderVersion,
		mods: []
	};

	appConfig.modpacks.push(pack);
	selectedPackId = pack.id;
	await window.api.setConfig(appConfig);
	await loadConfig();
	openPackDetail(pack.id);
	newPackName.value = '';
	showToast('success', 'Modpack creato');
});

function renderModpackList() {
	modpackListEl.innerHTML = '';

	if (!appConfig.modpacks || appConfig.modpacks.length === 0) {
		modpackListEl.innerHTML = '<div class="modpack-item"><strong>Nessun modpack</strong></div>';
		return;
	}

	appConfig.modpacks.forEach((pack) => {
		const item = document.createElement('div');
		item.className = 'modpack-item';

		item.addEventListener('contextmenu', (event) => {
			event.preventDefault();
			contextPackId = pack.id;
			showContextMenu(event.clientX, event.clientY);
		});

		const title = document.createElement('strong');
		title.textContent = pack.name;
		title.style.cursor = 'pointer';
		title.onclick = () => openPackDetail(pack.id);

		const meta = document.createElement('div');
		meta.textContent = `${pack.loader} ${pack.loaderVersion} • ${pack.mcVersion}`;
		meta.style.fontSize = '12px';
		meta.style.color = '#6b6680';

		const installBtn = document.createElement('button');
		installBtn.innerHTML = '<span class="material-symbols-rounded">download</span> Installa';
		installBtn.onclick = async () => {
			const res = await window.api.installModpack(pack);
			if (res.ok) {
				showToast('success', 'Modpack installato');
			} else {
				showToast('error', 'Errore: ' + (res.message || 'unknown'));
			}
		};

		item.appendChild(title);
		item.appendChild(meta);
		item.appendChild(installBtn);
		modpackListEl.appendChild(item);
	});
}

function showContextMenu(x, y) {
	contextMenu.style.left = `${x}px`;
	contextMenu.style.top = `${y}px`;
	contextMenu.classList.remove('hidden');
	contextMenu.setAttribute('aria-hidden', 'false');
}

function hideContextMenu() {
	contextMenu.classList.add('hidden');
	contextMenu.setAttribute('aria-hidden', 'true');
}

contextMenu.addEventListener('click', async (event) => {
	const button = event.target.closest('button');
	if (!button || !contextPackId) return;

	const action = button.dataset.action;
	const pack = appConfig.modpacks.find(p => p.id === contextPackId);
	if (!pack) return hideContextMenu();

	if (action === 'edit') {
		openPackDetail(pack.id);
	}

	if (action === 'delete') {
		openConfirmModal({
			title: 'Elimina modpack',
			message: `Vuoi davvero eliminare "${pack.name}"?`,
			confirmText: 'Elimina',
			onConfirm: async () => {
				appConfig.modpacks = appConfig.modpacks.filter(p => p.id !== pack.id);
				if (selectedPackId === pack.id) {
					selectedPackId = null;
					modpackCreateView.classList.remove('hidden');
					modpackDetailView.classList.add('hidden');
				}
				await window.api.setConfig(appConfig);
				await loadConfig();
				showToast('success', 'Modpack eliminato');
			}
		});
	}

	if (action === 'export') {
		try {
			const res = await window.api.exportModpack(pack);
			if (res && res.ok) {
				showToast('success', 'Modpack esportato');
			} else {
				showToast('error', 'Esportazione fallita: ' + (res && res.message));
			}
		} catch (e) {
			showToast('error', 'Errore: ' + e.message);
		}
	}

	hideContextMenu();
});

document.addEventListener('click', (event) => {
	if (!event.target.closest('.context-menu')) hideContextMenu();
});

function openPackDetail(packId) {
	const pack = appConfig.modpacks.find(p => p.id === packId);
	if (!pack) return;

	selectedPackId = packId;
	modpackCreateView.classList.add('hidden');
	modpackDetailView.classList.remove('hidden');
	selectedPackTitle.textContent = `${pack.name} • ${pack.loader} ${pack.loaderVersion} • ${pack.mcVersion}`;
	renderSelectedModsList();
}

function renderSelectedModsList() {
	const pack = appConfig.modpacks.find(p => p.id === selectedPackId);
	selectedModsList.innerHTML = '';

	if (!pack || !pack.mods.length) {
		selectedModsList.innerHTML = '<div class="selected-mod-item"><div><strong>Nessuna mod</strong></div></div>';
		return;
	}

	pack.mods.forEach((mod, index) => {
		const row = document.createElement('div');
		row.className = 'selected-mod-item';

		const info = document.createElement('div');
		info.innerHTML = `<strong>${mod.title || mod.fileName || 'Mod'}</strong><div style="font-size:12px">${mod.type === 'modrinth' ? 'Modrinth' : 'Manuale'}</div>`;

		const removeBtn = document.createElement('button');
		removeBtn.innerHTML = '<span class="material-symbols-rounded">delete</span> Rimuovi';
		removeBtn.onclick = () => {
			pack.mods.splice(index, 1);
			saveCurrentConfig();
			renderSelectedModsList();
		};

		row.appendChild(info);
		row.appendChild(removeBtn);
		selectedModsList.appendChild(row);
	});
}

async function saveCurrentConfig() {
	await window.api.setConfig(appConfig);
	await loadConfig();
}

async function renderPackHealthReport(pack) {
	if (!pack) return;

	packHealthPanel.classList.remove('hidden');
	packHealthOutput.innerHTML = '<div class="selected-mod-item"><div><strong>Controllo in corso...</strong></div></div>';

	try {
		const result = await window.api.analyzePackHealth(pack);
		if (!result || !result.ok && result.message === 'mods path not set') {
			packHealthOutput.innerHTML = '<div class="selected-mod-item"><div><strong>Cartella mods non impostata</strong></div></div>';
			return;
		}

		if (!result || !result.ok) {
			packHealthOutput.innerHTML = `<div class="selected-mod-item"><div><strong>Errore nel controllo</strong><div style="font-size:12px">${result && result.message ? result.message : 'Errore sconosciuto'}</div></div></div>`;
			return;
		}

		const { missing = [], invalidJars = [] } = result;
		if (!missing.length && !invalidJars.length) {
			packHealthOutput.innerHTML = '<div class="selected-mod-item"><div><strong>Pack OK</strong><div style="font-size:12px">Tutte le mod sono presenti e i .jar sembrano validi.</div></div></div>';
			return;
		}

		const items = [];
		if (missing.length) {
			items.push(`<div class="selected-mod-item"><div><strong>Mod mancanti</strong><div style="font-size:12px">${missing.slice(0, 8).map(m => m.title || m.expected || m.id).join(', ')}</div></div></div>`);
		}
		if (invalidJars.length) {
			items.push(`<div class="selected-mod-item"><div><strong>.jar corrotti o incompleti</strong><div style="font-size:12px">${invalidJars.slice(0, 8).join(', ')}</div></div></div>`);
		}
		packHealthOutput.innerHTML = items.join('');
	} catch (e) {
		packHealthOutput.innerHTML = `<div class="selected-mod-item"><div><strong>Errore nel controllo</strong><div style="font-size:12px">${e.message}</div></div></div>`;
	}
}

let searchDebounceTimer = null;

async function runModSearch() {
	const q = modSearchInput.value.trim();
	if (!q) {
		detailResults.innerHTML = '<div class="result-item"><div><strong>Scrivi qualcosa per cercare una mod</strong></div></div>';
		return;
	}

	detailResults.innerHTML = 'Caricamento...';

	try {
		const pack = appConfig.modpacks.find(p => p.id === selectedPackId);
		const res = await window.api.search(q, {
			sort: modSearchSort.value,
			category: modSearchCategory.value,
			version: pack ? pack.mcVersion : null,
			loader: pack ? pack.loader : null,
			projectType: 'mod',
			limit: 20
		});
		currentResults = res;
		renderSearchResults();
	} catch (e) {
		detailResults.innerHTML = 'Errore: ' + e.message;
	}
}

modSearchBtn.addEventListener('click', runModSearch);
modSearchInput.addEventListener('input', () => {
	clearTimeout(searchDebounceTimer);
	searchDebounceTimer = setTimeout(runModSearch, 300);
});
modSearchSort.addEventListener('change', runModSearch);
modSearchCategory.addEventListener('change', runModSearch);

function renderSearchResults() {
	detailResults.innerHTML = '';

	if (!currentResults.length) {
		detailResults.innerHTML = '<div class="result-item"><div><strong>Nessun risultato</strong></div></div>';
		return;
	}

	let items = [...currentResults];
	const sort = modSearchSort.value;
	if (sort === 'downloads') {
		items.sort((a, b) => (b.downloads || 0) - (a.downloads || 0));
	} else if (sort === 'follows') {
		items.sort((a, b) => (b.follows || 0) - (a.follows || 0));
	}

	if (modSearchCategory.value) {
		items = items.filter(item => {
			const tags = (item.categories || []).map(c => String(c).toLowerCase());
			return tags.includes(modSearchCategory.value.toLowerCase());
		});
	}

	const pack = appConfig.modpacks.find(p => p.id === selectedPackId);
	if (pack && pack.loader) {
		items = items.filter(item => {
			const loaders = (item.loaders || []).map(v => String(v).toLowerCase());
			return !loaders.length || loaders.includes(pack.loader.toLowerCase());
		});
	}

	if (!items.length) {
		detailResults.innerHTML = '<div class="result-item"><div><strong>Nessun risultato per questo filtro</strong></div></div>';
		return;
	}

	items.forEach((item) => {
		const row = document.createElement('div');
		row.className = 'result-item';

		const info = document.createElement('div');
		info.innerHTML = `
			<strong>${item.title}</strong>
			<div style="font-size:12px; color:#6b6680;">${item.description || 'Nessuna descrizione'}</div>
			<div class="mod-meta">
				<span>📦 ${item.categories ? item.categories.slice(0, 2).join(', ') : 'misc'}</span>
				<span>⬇ ${item.downloads || 0}</span>
			</div>
		`;

		const actions = document.createElement('div');
		actions.className = 'result-item-actions';

		const addBtn = document.createElement('button');
		addBtn.innerHTML = '<span class="material-symbols-rounded">add_circle</span> Aggiungi';
		addBtn.onclick = () => addResultModToPack(item);

		actions.appendChild(addBtn);
		row.appendChild(info);
		row.appendChild(actions);
		detailResults.appendChild(row);
	});
}

async function addResultModToPack(item) {
	const pack = appConfig.modpacks.find(p => p.id === selectedPackId);
	if (!pack) return showToast('error', 'Seleziona un modpack');

	try {
		
		if ((pack.mods || []).some(m => m.id === item.id)) {
			return showToast('error', 'Questa mod è già presente nel modpack');
		}
		const versions = await window.api.getVersions(item.id);
		const selection = await showVersionModal(item, versions);
		if (!selection) return;

		const mod = {
			id: item.id,
			title: item.title,
			type: 'modrinth',
			fileUrl: selection.fileUrl,
			fileName: selection.filename || `${item.slug || item.title}.jar`,
			versionName: selection.versionName,
			versionId: selection.versionId
		};

		pack.mods.push(mod);
		modSearchInput.value = '';
		detailResults.innerHTML = '';
		await saveCurrentConfig();
		renderSelectedModsList();
		showToast('success', 'Mod aggiunta al modpack');
	} catch (e) {
		showToast('error', 'Errore: ' + e.message);
	}
}

manualModsInput.addEventListener('change', async () => {
	const pack = appConfig.modpacks.find(p => p.id === selectedPackId);
	if (!pack) return showToast('error', 'Seleziona un modpack');

	const files = Array.from(manualModsInput.files || []);
	for (const file of files) {
		if (!file.name.toLowerCase().endsWith('.jar')) continue;
		pack.mods.push({
			id: `${file.name}-${Date.now()}`,
			title: file.name,
			type: 'manual',
			fileName: file.name,
			filePath: file.path,
			versionName: 'manuale'
		});
	}

	await saveCurrentConfig();
	renderSelectedModsList();
	manualModsInput.value = '';
	showToast('success', files.length ? `${files.length} mod caricate` : 'Mod caricate');
});

installSelectedPackBtn.addEventListener('click', async () => {
	const pack = appConfig.modpacks.find(p => p.id === selectedPackId);
	if (!pack) return showToast('error', 'Seleziona un modpack');

	
	const urls = (pack.mods || []).filter(m=>m.fileUrl).map(m=>m.fileUrl);
	if (!urls.length) return showToast('error', 'Nessuna mod scaricabile nel modpack');

	showToast('success', 'Avvio download mod...');
	const res = await window.api.downloadUrls(urls);
	if (res.ok) {
		renderPackHealthReport(pack);
		showToast('success', 'Modpack installato con successo');
	} else {
		showToast('error', 'Errore: ' + (res.message || 'errore sconosciuto'));
	}
});

checkPackHealthBtn.addEventListener('click', async () => {
	const pack = appConfig.modpacks.find(p => p.id === selectedPackId);
	if (!pack) return showToast('error', 'Seleziona un modpack');
	await renderPackHealthReport(pack);
	showToast('info', 'Controllo stato pack completato');
});

window.apiOnDownloadProgress = function(cb) {
	window.addEventListener('download-progress', (e) => cb(e.detail));
};

window.apiOnDownloadComplete = function(cb) {
	window.addEventListener('download-complete', (e) => cb(e.detail));
};


window.addEventListener('app-update-available', (e) => {
	const d = e.detail || {};
	const link = d.url || '#';
	const msg = `Aggiornamento disponibile: ${d.latestVersion}`;
	const toast = document.createElement('div');
	toast.className = 'toast success update-toast';

	let inner = `<div style="display:flex;align-items:center;gap:12px;"><div>${msg}</div>`;
	if (Array.isArray(d.assets) && d.assets.length) {
		inner += '<div style="display:flex;gap:8px;margin-left:8px">';
		d.assets.forEach((a, idx) => {
			inner += `<button class="small-btn update-asset" data-url="${a.url}">${a.name}</button>`;
		});
		inner += '</div>';
	} else {
		inner += `<div style="margin-left:8px"><button id="openUpdateBtn" class="small-btn">Apri release</button></div>`;
	}
	inner += '</div>';

	toast.innerHTML = inner;
	const container = document.getElementById('toastContainer');
	container.appendChild(toast);

	toast.querySelectorAll('.update-asset').forEach(btn => {
		btn.addEventListener('click', async (ev) => {
			const url = ev.currentTarget.getAttribute('data-url');
			if (!url) return;
			
			await window.api.openExternal(url);
		});
	});

	const openBtn = toast.querySelector('#openUpdateBtn');
	if (openBtn) openBtn.addEventListener('click', async () => { await window.api.openExternal(link); });

	setTimeout(()=>{ toast.style.opacity='0'; setTimeout(()=>toast.remove(),180); }, 20000);
});

function showVersionModal(project, versions) {
	return new Promise((resolve) => {
		versionList.innerHTML = '';

		if (!versions || versions.length === 0) {
			versionList.innerHTML = '<div>Nessuna versione disponibile</div>';
		} else {
			versions.forEach((v) => {
				const div = document.createElement('div');
				div.className = 'version-item';

				const left = document.createElement('div');
				left.innerHTML = `<div><strong>${v.name}</strong></div><div style="font-size:12px">${v.id}</div>`;

				const choose = document.createElement('div');

				if (v.files && v.files.length > 1) {
					v.files.forEach((f) => {
						const btn = document.createElement('button');
						btn.textContent = f.filename || 'file';
						btn.onclick = () => {
							closeModal();
							resolve({ versionId: v.id, versionName: v.name, fileUrl: f.url, filename: f.filename });
						};
						choose.appendChild(btn);
					});
				} else if (v.files && v.files.length === 1) {
					const f = v.files[0];
					const btn = document.createElement('button');
					btn.textContent = 'Seleziona';
					btn.onclick = () => {
						closeModal();
						resolve({ versionId: v.id, versionName: v.name, fileUrl: f.url, filename: f.filename });
					};
					choose.appendChild(btn);
				}

				div.appendChild(left);
				div.appendChild(choose);
				versionList.appendChild(div);
			});
		}

		function closeModal() {
			versionModal.setAttribute('aria-hidden', 'true');
		}

		versionCancel.onclick = () => {
			closeModal();
			resolve(null);
		};

		versionModal.setAttribute('aria-hidden', 'false');
	});
}

welcomeName.textContent = appConfig.minecraftNick || 'Giocatore';
welcomeMeta.textContent = `Cartella mods: ${appConfig.minecraftModsPath || 'non impostata'}`;
const nickMetric = document.getElementById('welcomeNickMetric');
const pathMetric = document.getElementById('welcomePathMetric');
if (nickMetric) nickMetric.textContent = appConfig.minecraftNick || 'Giocatore';
if (pathMetric) pathMetric.textContent = appConfig.minecraftModsPath || 'Non impostata';
hideContextMenu();
showSplashProgress();
initializeApp();
