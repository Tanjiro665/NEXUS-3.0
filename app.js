/**
 * NEXUS OS Kernel v1.0.0
 * Window Manager, Virtual Desktops, Dock, Start Menu, Spotlight Search,
 * Notifications, Quick Settings, Widgets, Persistence & PWA Integration.
 */
(function () {
  'use strict';

  const DEFAULT_PREFS = {
    mode: 'dark',
    accent: '#E05A3A',
    wallpaper: 'atelier',
    dockPos: 'bottom',
    winStyle: 'glass',
    iconStyle: 'squircle',
    showWidgets: true,
    animations: true,
    showDesktopIcons: true,
    dockApps: ['notes', 'tasks', 'calendar', 'studio', 'paint', 'code-editor', 'files', 'music', 'terminal', 'settings'],
    fontMode: 'sans',
    iconPack: 'atelier',
    winAlpha: 0.88,
    sound: true,
    lockPin: '',
    favApps: ['studio', 'notes', 'music'],
    uninstalledApps: [],
    desktopApps: ['studio', 'notes', 'weather', 'files', 'music', 'terminal']
  };

  const store = {
    get(key, fallback) {
      try {
        const raw = localStorage.getItem('nexus_' + key);
        return raw !== null ? JSON.parse(raw) : fallback;
      } catch {
        return fallback;
      }
    },
    set(key, val) {
      try {
        localStorage.setItem('nexus_' + key, JSON.stringify(val));
      } catch {}
    }
  };

  let prefs = { ...DEFAULT_PREFS, ...store.get('prefs', {}) };
  let activeWorkspace = 0;
  let windows = []; // { id, appId, ws, el, minimized, maximized, z }
  let topZ = 10;
  let notifications = store.get('notifications', []);
  let deferredInstallPrompt = null;
  let audioEl = null;
  let audioCtx = null;

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));

  // --- Virtual Filesystem ---
  function getFS() {
    return store.get('fs', {
      '/home': { type: 'dir' },
      '/home/nexus': { type: 'dir' },
      '/home/nexus/Documents': { type: 'dir' },
      '/home/nexus/Projects': { type: 'dir' },
      '/home/nexus/Downloads': { type: 'dir' },
      '/home/nexus/readme.txt': { type: 'file', content: 'Welcome to NEXUS OS Atelier Edition.\nUse Terminal or File Manager to manage files.' }
    });
  }
  function saveFS(fs) { store.set('fs', fs); }

  // --- Audio & Download Helpers ---
  function getAudioElement() {
    if (!audioEl) audioEl = new Audio();
    return audioEl;
  }
  function getAudioCtx() {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    return audioCtx;
  }
  function playChime() {
    try {
      const ctx = getAudioCtx();
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(587.33, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.18);
      g.gain.setValueAtTime(0.15, ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.55);
      osc.connect(g); g.connect(ctx.destination);
      osc.start(); osc.stop(ctx.currentTime + 0.55);
    } catch {}
  }

  function recordDownload(name, sizeStr) {
    const dls = store.get('downloads', []);
    dls.unshift({ name, size: sizeStr, time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) });
    store.set('downloads', dls.slice(0, 40));
  }

  function downloadBlob(filename, blob) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    recordDownload(filename, Math.max(1, Math.round(blob.size / 1024)) + ' KB');
  }

  function downloadText(filename, text) {
    downloadBlob(filename, new Blob([text], { type: 'text/plain;charset=utf-8' }));
  }

  function printHTML(title, bodyHtml) {
    const w = window.open('', '_blank');
    if (!w) return notify('Print', 'Popup blocked — allow popups to print/export PDF.');
    w.document.write(`<!doctype html><html><head><title>${esc(title)}</title><style>body{font-family:Georgia,serif;margin:24px;color:#14171f}@media print{body{margin:0}}</style></head><body>${bodyHtml}</body></html>`);
    w.document.close();
    setTimeout(() => { w.focus(); w.print(); }, 250);
  }

  // --- Notifications ---
  function notify(title, body) {
    const item = { id: 'nt_' + Date.now(), title, body, time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }), unread: true };
    notifications.unshift(item);
    notifications = notifications.slice(0, 30);
    store.set('notifications', notifications);
    renderNotifications();

    const toasts = document.getElementById('nx-toasts');
    const t = document.createElement('div');
    t.className = 'nx-toast';
    t.innerHTML = `<div class="nx-toast-t">${esc(title)}</div><div class="nx-toast-b">${esc(body)}</div>`;
    toasts.appendChild(t);
    setTimeout(() => t.remove(), 3800);
  }

  function renderNotifications() {
    const unread = notifications.filter(n => n.unread).length;
    const badge = document.getElementById('nx-notif-badge');
    badge.textContent = unread;
    badge.classList.toggle('hidden', unread === 0);

    const list = document.getElementById('nx-notif-list');
    list.innerHTML = notifications.map(n => `
      <div class="nx-list-item">
        <div class="nx-list-title">${esc(n.title)}</div>
        <div class="nx-muted" style="font-size:12px">${esc(n.body)}</div>
        <div class="nx-list-sub"><span>${esc(n.time)}</span></div>
      </div>
    `).join('') || '<div class="nx-empty">All caught up</div>';
  }

  // --- Preferences & Theme Application ---
  function applyPrefs() {
    document.body.classList.toggle('nx-light', prefs.mode === 'light');
    document.body.classList.toggle('nx-dark', prefs.mode !== 'light');
    document.body.classList.toggle('nx-anim-on', !!prefs.animations);
    document.body.classList.remove('nx-win-glass', 'nx-win-solid', 'nx-win-editorial');
    document.body.classList.add('nx-win-' + (prefs.winStyle || 'glass'));
    document.body.classList.remove('nx-ico-squircle', 'nx-ico-circle', 'nx-ico-sharp');
    document.body.classList.add('nx-ico-' + (prefs.iconStyle || 'squircle'));
    document.body.classList.remove('nx-dock-bottom', 'nx-dock-top', 'nx-dock-left');
    document.body.classList.add('nx-dock-' + (prefs.dockPos || 'bottom'));
    document.documentElement.style.setProperty('--accent', prefs.accent || '#E05A3A');

    document.body.classList.remove('nx-font-sans', 'nx-font-serif', 'nx-font-mono');
    document.body.classList.add('nx-font-' + (prefs.fontMode || 'sans'));
    document.body.classList.remove('nx-ipack-atelier', 'nx-ipack-mono', 'nx-ipack-warm');
    document.body.classList.add('nx-ipack-' + (prefs.iconPack || 'atelier'));
    document.documentElement.style.setProperty('--win-alpha', prefs.winAlpha ?? 0.88);
    const wp = document.getElementById('nx-wallpaper');
    wp.className = 'nx-wallpaper wp-' + (prefs.wallpaper || 'atelier');

    document.getElementById('nx-desktop-icons').classList.toggle('hidden', !prefs.showDesktopIcons);
    document.getElementById('nx-widgets').classList.toggle('hidden', !prefs.showWidgets);

    document.getElementById('qs-theme-lbl').textContent = prefs.mode === 'light' ? 'Light' : 'Dark';
    document.getElementById('qs-anim-lbl').textContent = prefs.animations ? 'Fluid' : 'Reduced';
    document.getElementById('qs-wid-lbl').textContent = prefs.showWidgets ? 'On' : 'Off';

    renderDesktopIcons();
    renderDock();
  }

  function updatePrefs(patch) {
    prefs = { ...prefs, ...patch };
    store.set('prefs', prefs);
    applyPrefs();
  }

  function resetPrefs() {
    prefs = { ...DEFAULT_PREFS };
    store.set('prefs', prefs);
    applyPrefs();
  }

  function toggleDockPin(appId) {
    const idx = prefs.dockApps.indexOf(appId);
    if (idx >= 0) prefs.dockApps.splice(idx, 1);
    else prefs.dockApps.push(appId);
    updatePrefs({ dockApps: [...prefs.dockApps] });
  }

  function toggleDesktopPin(appId) {
    const idx = prefs.desktopApps.indexOf(appId);
    if (idx >= 0) prefs.desktopApps.splice(idx, 1);
    else prefs.desktopApps.push(appId);
    updatePrefs({ desktopApps: [...prefs.desktopApps] });
  }

  // --- Desktop Icons & Widgets ---
  function renderDesktopIcons() {
    const wrap = document.getElementById('nx-desktop-icons');
    wrap.innerHTML = prefs.desktopApps.map(id => {
      const app = window.NexusRegistry.getApp(id);
      if (!app) return '';
      return `<div class="nx-desk-ico" draggable="true" data-app="${app.id}">${app.icon}<span>${esc(app.name)}</span></div>`;
    }).join('');
    let dragId = null;
    wrap.querySelectorAll('.nx-desk-ico').forEach(el => {
      el.ondblclick = () => openApp(el.dataset.app);
      el.onclick = (e) => { if (window.innerWidth <= 768 || e.detail === 2) openApp(el.dataset.app); };
      el.ondragstart = () => { dragId = el.dataset.app; };
      el.ondragover = (e) => e.preventDefault();
      el.ondrop = (e) => {
        e.preventDefault();
        if (!dragId || dragId === el.dataset.app) return;
        const list = [...prefs.desktopApps];
        const from = list.indexOf(dragId), to = list.indexOf(el.dataset.app);
        if (from >= 0 && to >= 0) {
          list.splice(from, 1); list.splice(to, 0, dragId);
          updatePrefs({ desktopApps: list });
        }
      };
    });
  }

  function renderWidgets() {
    const wrap = document.getElementById('nx-widgets');
    const scratch = store.get('widget_scratch', 'Quick studio notes...');
    const now = new Date();
    const tasks = store.get('tasks', []);
    const done = tasks.filter(t => t.status === 'done').length;

    wrap.innerHTML = `
      <div class="nx-widget">
        <div class="nx-widget-time" id="wd-time">${now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })}</div>
        <div class="nx-widget-date">${now.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })}</div>
      </div>
      <div class="nx-widget">
        <div style="font-size:11px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:var(--ink-muted)">Scratchpad</div>
        <textarea id="wd-scratch" rows="3">${esc(scratch)}</textarea>
      </div>
      <div class="nx-widget" style="cursor:pointer" id="wd-tasks">
        <div style="display:flex;justify-content:space-between;font-size:12px"><strong>Tasks</strong><span>${done}/${tasks.length}</span></div>
        <div class="nx-progress-bar" style="margin-top:8px"><div style="width:${tasks.length ? Math.round((done / tasks.length) * 100) : 0}%"></div></div>
      </div>
    `;
    wrap.querySelector('#wd-scratch').oninput = (e) => store.set('widget_scratch', e.target.value);
    wrap.querySelector('#wd-tasks').onclick = () => openApp('tasks');
  }

  // --- Dock ---
  function renderDock() {
    const wrap = document.getElementById('nx-dock-apps');
    const runningIds = [...new Set(windows.map(w => w.appId))];
    const allIds = [...new Set([...prefs.dockApps, ...runningIds])];

    wrap.innerHTML = allIds.map(id => {
      const app = window.NexusRegistry.getApp(id);
      if (!app) return '';
      const isRunning = runningIds.includes(id);
      return `<button class="nx-dock-btn ${isRunning ? 'running' : ''}" data-app="${app.id}" title="${esc(app.name)}">${app.icon}</button>`;
    }).join('');

    wrap.querySelectorAll('.nx-dock-btn').forEach(btn => {
      btn.onclick = () => {
        const existing = windows.find(w => w.appId === btn.dataset.app);
        if (existing) {
          if (existing.ws !== activeWorkspace) switchWorkspace(existing.ws);
          if (existing.minimized) { existing.minimized = false; existing.el.classList.remove('minimized'); }
          focusWindow(existing.id);
        } else {
          openApp(btn.dataset.app);
        }
      };
    });
  }

  // --- Virtual Desktops ---
  function switchWorkspace(ws) {
    activeWorkspace = ws;
    document.querySelectorAll('.nx-ws-btn').forEach(b => b.classList.toggle('active', Number(b.dataset.ws) === ws));
    windows.forEach(w => {
      w.el.classList.toggle('hidden', w.ws !== activeWorkspace);
    });
  }

  // --- Window Manager ---
  function focusWindow(winId) {
    topZ++;
    windows.forEach(w => {
      const isTarget = w.id === winId;
      w.el.classList.toggle('focused', isTarget);
      if (isTarget) { w.z = topZ; w.el.style.zIndex = topZ; }
    });
  }

  function openApp(appId) {
    closePopovers();
    const app = window.NexusRegistry.getApp(appId);
    if (!app) return;

    // If already open on current workspace, focus/restore
    const existing = windows.find(w => w.appId === appId && w.ws === activeWorkspace);
    if (existing) {
      existing.minimized = false;
      existing.el.classList.remove('minimized');
      focusWindow(existing.id);
      return;
    }

    const id = 'win_' + Date.now() + '_' + Math.floor(Math.random() * 100);
    const vw = window.innerWidth, vh = window.innerHeight;
    const savedPos = store.get('win_positions', {})[appId];
    const w = Math.min(savedPos?.w || app.w || 700, vw - 24);
    const h = Math.min(savedPos?.h || app.h || 500, vh - 90);
    const offset = (windows.filter(x => x.ws === activeWorkspace).length % 5) * 26;
    const left = savedPos ? Math.max(8, Math.min(vw - 120, savedPos.left)) : Math.max(12, Math.round((vw - w) / 2) + offset - 30);
    const top = savedPos ? Math.max(8, Math.min(vh - 120, savedPos.top)) : Math.max(12, Math.round((vh - h - 70) / 2) + offset - 20);

    const winEl = document.createElement('section');
    winEl.className = 'nx-window nx-launching';
    winEl.style.width = w + 'px';
    winEl.style.height = h + 'px';
    winEl.style.left = left + 'px';
    winEl.style.top = top + 'px';

    winEl.innerHTML = `
      <header class="nx-win-head">
        <div class="nx-win-ico">${app.icon}</div>
        <div class="nx-win-title">${esc(app.name)}</div>
        <div class="nx-win-ctrls">
          <button class="nx-wbtn" data-act="snap-l" title="Snap Left">&#9680;</button>
          <button class="nx-wbtn" data-act="snap-r" title="Snap Right">&#9681;</button>
          <button class="nx-wbtn" data-act="min" title="Minimize">&minus;</button>
          <button class="nx-wbtn" data-act="max" title="Maximize / Restore">&#9633;</button>
          <button class="nx-wbtn close" data-act="close" title="Close">&times;</button>
        </div>
      </header>
      <div class="nx-win-body"></div>
      <div class="nx-resize-se"></div>
    `;

    const winObj = { id, appId, ws: activeWorkspace, el: winEl, minimized: false, maximized: false, z: ++topZ };
    windows.push(winObj);
    document.getElementById('nx-windows').appendChild(winEl);
    focusWindow(id);
    renderDock();

    // Mount app content
    const body = winEl.querySelector('.nx-win-body');
    const handler =
      window.NexusAppsProductivity?.[appId] ||
      window.NexusAppsCreative?.[appId] ||
      window.NexusAppsUtilities?.[appId] ||
      window.NexusAppsMedia?.[appId] ||
      window.NexusAppsSystem?.[appId] ||
      window.NexusAppsExtra?.[appId];

    if (handler) handler(body, OS_API);
    else body.innerHTML = `<div class="nx-empty-center">App module "${esc(appId)}" not found.</div>`;

    winEl.onmousedown = () => focusWindow(id);

    // Controls
    winEl.querySelectorAll('.nx-wbtn').forEach(btn => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const act = btn.dataset.act;
        if (act === 'close') {
          winEl.remove();
          windows = windows.filter(x => x.id !== id);
          renderDock();
        } else if (act === 'min') {
          winObj.minimized = true;
          winEl.classList.add('minimized');
        } else if (act === 'max') {
          winObj.maximized = !winObj.maximized;
          winEl.classList.toggle('maximized', winObj.maximized);
        } else if (act === 'snap-l') {
          winObj.maximized = false; winEl.classList.remove('maximized');
          winEl.style.left = '8px'; winEl.style.top = '8px';
          winEl.style.width = Math.round(window.innerWidth / 2 - 12) + 'px';
          winEl.style.height = (window.innerHeight - 82) + 'px';
        } else if (act === 'snap-r') {
          winObj.maximized = false; winEl.classList.remove('maximized');
          winEl.style.left = Math.round(window.innerWidth / 2 + 4) + 'px'; winEl.style.top = '8px';
          winEl.style.width = Math.round(window.innerWidth / 2 - 12) + 'px';
          winEl.style.height = (window.innerHeight - 82) + 'px';
        }
      };
    });

    // Dragging + Edge Snapping
    const head = winEl.querySelector('.nx-win-head');
    const snapPreview = document.getElementById('nx-snap-preview');
    head.onmousedown = (e) => {
      if (e.target.closest('.nx-wbtn')) return;
      if (winObj.maximized) return;
      const sx = e.clientX, sy = e.clientY;
      const ox = winEl.offsetLeft, oy = winEl.offsetTop;
      let snapMode = null;

      const onMove = (ev) => {
        const nx = Math.max(0, Math.min(window.innerWidth - 100, ox + (ev.clientX - sx)));
        const ny = Math.max(0, Math.min(window.innerHeight - 100, oy + (ev.clientY - sy)));
        winEl.style.left = nx + 'px';
        winEl.style.top = ny + 'px';

        if (ev.clientX < 18) {
          snapMode = 'left';
          snapPreview.style.cssText = `display:block;left:8px;top:8px;width:${window.innerWidth / 2 - 12}px;height:${window.innerHeight - 82}px`;
        } else if (ev.clientX > window.innerWidth - 18) {
          snapMode = 'right';
          snapPreview.style.cssText = `display:block;left:${window.innerWidth / 2 + 4}px;top:8px;width:${window.innerWidth / 2 - 12}px;height:${window.innerHeight - 82}px`;
        } else if (ev.clientY < 16) {
          snapMode = 'max';
          snapPreview.style.cssText = `display:block;left:8px;top:8px;width:${window.innerWidth - 16}px;height:${window.innerHeight - 82}px`;
        } else {
          snapMode = null;
          snapPreview.style.display = 'none';
        }
      };
      const onUp = () => {
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
        snapPreview.style.display = 'none';
        if (snapMode === 'left') winEl.querySelector('[data-act="snap-l"]').click();
        if (snapMode === 'right') winEl.querySelector('[data-act="snap-r"]').click();
        if (snapMode === 'max') { winObj.maximized = true; winEl.classList.add('maximized'); }
        const wp = store.get('win_positions', {});
        wp[appId] = { left: winEl.offsetLeft, top: winEl.offsetTop, w: winEl.offsetWidth, h: winEl.offsetHeight };
        store.set('win_positions', wp);
      };
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    };

    // Resizing (SE handle)
    const resSE = winEl.querySelector('.nx-resize-se');
    resSE.onmousedown = (e) => {
      e.stopPropagation();
      const sx = e.clientX, sy = e.clientY;
      const ow = winEl.offsetWidth, oh = winEl.offsetHeight;
      const onMove = (ev) => {
        winEl.style.width = Math.max(320, ow + (ev.clientX - sx)) + 'px';
        winEl.style.height = Math.max(240, oh + (ev.clientY - sy)) + 'px';
      };
      const onUp = () => {
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
      };
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    };
  }

  // --- Start Menu, Spotlight, Quick Settings, Context Menu ---
  function closePopovers() {
    ['nx-start-menu', 'nx-quick-settings', 'nx-notif-drawer', 'nx-spotlight', 'nx-ctx-menu'].forEach(id => {
      document.getElementById(id).classList.add('hidden');
    });
  }

  function renderStartMenu(cat = 'All', query = '') {
    const cats = ['All', 'Productivity', 'Creative', 'Developer', 'Utilities', 'Media', 'System'];
    document.getElementById('nx-start-cats').innerHTML = cats.map(c =>
      `<button class="nx-btn ${c === cat ? 'nx-btn-primary' : ''}" data-smcat="${c}">${c}</button>`
    ).join('');

    const uninst = prefs.uninstalledApps || [];
    const apps = window.NexusRegistry.APPS.filter(a =>
      !uninst.includes(a.id) &&
      (cat === 'All' || a.category === cat) &&
      (!query || a.name.toLowerCase().includes(query) || a.category.toLowerCase().includes(query))
    );
    document.getElementById('nx-start-grid').innerHTML = apps.map(a => `
      <div class="nx-start-item" data-app="${a.id}">${a.icon}<span>${esc(a.name)}</span></div>
    `).join('');

    document.querySelectorAll('[data-smcat]').forEach(b => {
      b.onclick = () => renderStartMenu(b.dataset.smcat, document.getElementById('nx-start-search').value.toLowerCase());
    });
    document.querySelectorAll('.nx-start-item').forEach(el => {
      el.onclick = () => openApp(el.dataset.app);
    });
  }

  function renderSpotlight(query) {
    const res = document.getElementById('nx-spot-res');
    const q = query.trim().toLowerCase();
    if (!q) {
      res.innerHTML = `<div class="nx-muted" style="padding:10px">Type an app name, note, task, or math expression...</div>`;
      return;
    }
    const items = [];
    // Inline math
    if (/^[0-9+\-*/().\s]+$/.test(q)) {
      try {
        const val = Function('"use strict";return (' + q + ')')();
        if (typeof val === 'number' && isFinite(val)) {
          items.push(`<div class="nx-list-row"><strong>= ${val}</strong><span class="nx-muted">Calculator</span></div>`);
        }
      } catch {}
    }
    window.NexusRegistry.APPS.filter(a => a.name.toLowerCase().includes(q)).slice(0, 6).forEach(a => {
      items.push(`<div class="nx-list-row" style="cursor:pointer" data-spot-app="${a.id}"><div class="nx-app-ico-sm">${a.icon}</div><strong>${esc(a.name)}</strong><span class="nx-muted">${a.category}</span></div>`);
    });
    store.get('notes', []).filter(n => n.title.toLowerCase().includes(q)).slice(0, 3).forEach(n => {
      items.push(`<div class="nx-list-row" style="cursor:pointer" data-spot-app="notes"><strong>Note: ${esc(n.title)}</strong></div>`);
    });
    res.innerHTML = items.join('') || '<div class="nx-empty">No results</div>';
    res.querySelectorAll('[data-spot-app]').forEach(el => {
      el.onclick = () => openApp(el.dataset.spotApp);
    });
  }

  const OS_API = {
    store,
    getPrefs: () => prefs,
    updatePrefs,
    resetPrefs,
    toggleDockPin,
    toggleDesktopPin,
    openApp,
    notify,
    getFS,
    saveFS,
    getAudioElement,
    getAudioCtx,
    playChime,
    downloadBlob,
    downloadText,
    printHTML,
    lockScreen: () => {
      const lock = document.getElementById('nx-lock');
      lock.classList.remove('hidden');
      const pinInp = document.getElementById('nx-lock-pin');
      pinInp.value = ''; pinInp.focus();
      document.getElementById('nx-lock-err').textContent = '';
    },
    idb: {
      set(k, v) {
        return new Promise((res) => {
          try {
            const req = indexedDB.open('nexus_db', 1);
            req.onupgradeneeded = () => req.result.createObjectStore('kv');
            req.onsuccess = () => {
              const tx = req.result.transaction('kv', 'readwrite');
              tx.objectStore('kv').put(v, k);
              tx.oncomplete = () => res(true);
            };
            req.onerror = () => res(false);
          } catch { res(false); }
        });
      }
    },
    musicVolume: 0.7
  };
  window.NexusOS = OS_API;

  // --- Initialization ---
  window.addEventListener('DOMContentLoaded', () => {
    applyPrefs();
    renderWidgets();
    renderNotifications();
    renderStartMenu();

    // Clock tick
    const updateClocks = () => {
      const now = new Date();
      const t = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
      document.getElementById('nx-clock-tray').textContent = t;
      const wt = document.getElementById('wd-time');
      if (wt) wt.textContent = t;
    };
    updateClocks();
    setInterval(updateClocks, 10000);

    // Boot splash dismissal
    setTimeout(() => document.getElementById('nx-boot').classList.add('done'), 650);
    document.getElementById('nx-lock-btn').onclick = () => {
      const entered = document.getElementById('nx-lock-pin').value.trim();
      if (!prefs.lockPin || entered === prefs.lockPin) {
        document.getElementById('nx-lock').classList.add('hidden');
      } else {
        document.getElementById('nx-lock-err').textContent = 'Incorrect PIN';
      }
    };
    document.getElementById('nx-boot').onclick = () => document.getElementById('nx-boot').classList.add('done');

    // Dock & Popover triggers
    document.getElementById('nx-start-btn').onclick = (e) => {
      e.stopPropagation();
      const sm = document.getElementById('nx-start-menu');
      const wasHidden = sm.classList.contains('hidden');
      closePopovers();
      if (wasHidden) { sm.classList.remove('hidden'); document.getElementById('nx-start-search').focus(); }
    };
    document.getElementById('nx-start-search').oninput = (e) => renderStartMenu('All', e.target.value.toLowerCase());
    document.getElementById('nx-sm-settings').onclick = () => openApp('settings');
    document.getElementById('nx-sm-studio').onclick = () => openApp('studio');

    document.getElementById('nx-qs-btn').onclick = (e) => {
      e.stopPropagation();
      const qs = document.getElementById('nx-quick-settings');
      const wasHidden = qs.classList.contains('hidden');
      closePopovers();
      if (wasHidden) {
        document.getElementById('qs-net').textContent = navigator.onLine ? 'Online' : 'Offline';
        qs.classList.remove('hidden');
      }
    };
    document.getElementById('qs-theme').onclick = () => updatePrefs({ mode: prefs.mode === 'dark' ? 'light' : 'dark' });
    document.getElementById('qs-anim').onclick = () => updatePrefs({ animations: !prefs.animations });
    document.getElementById('qs-widgets').onclick = () => updatePrefs({ showWidgets: !prefs.showWidgets });
    document.getElementById('qs-wp').onclick = () => {
      const list = ['atelier', 'topo', 'bauhaus', 'celestial', 'minimal'];
      const next = list[(list.indexOf(prefs.wallpaper) + 1) % list.length];
      updatePrefs({ wallpaper: next });
    };
    document.getElementById('qs-all-set').onclick = () => openApp('settings');

    document.getElementById('nx-notif-btn').onclick = (e) => {
      e.stopPropagation();
      const nd = document.getElementById('nx-notif-drawer');
      const wasHidden = nd.classList.contains('hidden');
      closePopovers();
      if (wasHidden) {
        notifications.forEach(n => n.unread = false);
        store.set('notifications', notifications);
        renderNotifications();
        nd.classList.remove('hidden');
      }
    };
    document.getElementById('nx-notif-clear').onclick = () => {
      notifications = []; store.set('notifications', []); renderNotifications();
    };

    document.getElementById('nx-search-btn').onclick = (e) => {
      e.stopPropagation();
      closePopovers();
      document.getElementById('nx-spotlight').classList.remove('hidden');
      const inp = document.getElementById('nx-spot-in');
      inp.value = ''; renderSpotlight(''); inp.focus();
    };
    document.getElementById('nx-spot-in').oninput = (e) => renderSpotlight(e.target.value);
    document.getElementById('nx-clock-tray').onclick = () => openApp('clock');

    // Workspaces
    document.querySelectorAll('.nx-ws-btn').forEach(b => {
      b.onclick = () => switchWorkspace(Number(b.dataset.ws));
    });

    // Desktop right-click context menu
    document.getElementById('nx-desktop').oncontextmenu = (e) => {
      if (e.target.closest('.nx-window')) return;
      e.preventDefault();
      closePopovers();
      const menu = document.getElementById('nx-ctx-menu');
      menu.innerHTML = `
        <div class="nx-ctx-item" data-act="studio">Open Projects Studio</div>
        <div class="nx-ctx-item" data-act="notes">New Note</div>
        <div class="nx-ctx-item" data-act="terminal">Open Terminal</div>
        <div class="nx-ctx-item" data-act="wp">Cycle Wallpaper</div>
        <div class="nx-ctx-item" data-act="widgets">Toggle Widgets</div>
        <div class="nx-ctx-item" data-act="settings">Personalize NEXUS</div>
      `;
      menu.style.left = Math.min(e.clientX, window.innerWidth - 200) + 'px';
      menu.style.top = Math.min(e.clientY, window.innerHeight - 220) + 'px';
      menu.classList.remove('hidden');
      menu.querySelectorAll('.nx-ctx-item').forEach(it => {
        it.onclick = () => {
          const a = it.dataset.act;
          if (a === 'wp') document.getElementById('qs-wp').click();
          else if (a === 'widgets') updatePrefs({ showWidgets: !prefs.showWidgets });
          else openApp(a);
          closePopovers();
        };
      });
    };

    // Global click & keyboard shortcuts
    document.addEventListener('click', (e) => {
      if (!e.target.closest('.nx-popover, .nx-dock, .nx-ctx-menu, .nx-spot-box')) closePopovers();
    });
    document.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        document.getElementById('nx-search-btn').click();
      }
      if (e.key === 'Escape') closePopovers();
    });

    // PWA Service Worker & Install Prompt
    if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      deferredInstallPrompt = e;
      const btn = document.getElementById('nx-sm-install');
      btn.style.display = 'inline-block';
      btn.onclick = async () => {
        if (!deferredInstallPrompt) return;
        deferredInstallPrompt.prompt();
        await deferredInstallPrompt.userChoice;
        deferredInstallPrompt = null;
        btn.style.display = 'none';
      };
    });
  });
})();
