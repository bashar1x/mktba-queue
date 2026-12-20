const { app, BrowserWindow, Tray, Menu, ipcMain, dialog, shell, nativeImage, Notification } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const http = require('http');
const QRCode = require('qrcode');
const { QueueStore } = require('./server/store');
const { createExpressServer } = require('./server/app');

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
}

let mainWindow = null;
let tray = null;
let isQuitting = false;
let httpServer = null;
let expressHandle = null;
let store = null;
let ipMonitorTimer = null;

let settings = {
  configVersion: 2,
  baseDir: '',
  port: 3000,
  maxFileSizeMB: 100,
  avgMinutesPerJob: 2,
  shopName: 'مكتب الطباعة السريع',
  preferredIp: 'auto'
};

function buildLocalUrl(ip, port) {
  return `http:${'//'}'`.slice(0, 7) + `${ip}:${port}`;
}

let currentNetwork = {
  selectedIp: '127.0.0.1',
  preferredIp: 'auto',
  interfaces: [],
  port: 3000,
  url: buildLocalUrl('127.0.0.1', 3000),
  qrDataUrl: '',
  serverRunning: false,
  lastError: null
};

function getAppIconPath() {
  const unpackedPath = path.join(process.resourcesPath || '', 'app.asar.unpacked', 'assets', 'icon.ico');
  if (app.isPackaged && fs.existsSync(unpackedPath)) {
    return unpackedPath;
  }
  return path.join(__dirname, 'assets', 'icon.ico');
}

function getAppIcon() {
  return nativeImage.createFromPath(getAppIconPath());
}

function getConfigPath() {
  return path.join(app.getPath('userData'), 'config.json');
}

function loadSettings() {
  const defaultBaseDir = path.join(app.getPath('documents'), 'PrintQueueFiles');
  settings.baseDir = defaultBaseDir;

  const cfgPath = getConfigPath();
  if (fs.existsSync(cfgPath)) {
    try {
      const saved = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
      const migratedMaxSize = !saved.configVersion && saved.maxFileSizeMB === 50 ? 100 : saved.maxFileSizeMB;
      settings = {
        ...settings,
        ...saved,
        configVersion: 2,
        port: Math.min(65535, Math.max(1024, parseInt(saved.port, 10) || 3000)),
        maxFileSizeMB: Math.min(500, Math.max(1, parseInt(migratedMaxSize, 10) || 100)),
        avgMinutesPerJob: Math.min(60, Math.max(1, parseInt(saved.avgMinutesPerJob, 10) || 2))
      };
      if (!saved.configVersion) saveSettings();
    } catch (err) {
      console.error('[Config] Failed to load config:', err);
    }
  }

  if (!settings.baseDir) {
    settings.baseDir = defaultBaseDir;
  }
  fs.mkdirSync(settings.baseDir, { recursive: true });
}

function saveSettings() {
  try {
    fs.writeFileSync(getConfigPath(), JSON.stringify(settings, null, 2), 'utf8');
  } catch (err) {
    console.error('[Config] Failed to save config:', err);
  }
}

function scoreInterface(name, address) {
  const lower = name.toLowerCase();
  let score = 0;

  if (address === '192.168.137.1') {
    score += 120;
  } else if (address.startsWith('192.168.137.')) {
    score += 100;
  } else if (address.startsWith('192.168.')) {
    score += 65;
  } else if (address.startsWith('10.')) {
    score += 55;
  } else if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(address)) {
    score += 45;
  }

  if (lower.includes('local area connection*')) score += 35;
  if (lower.includes('wi-fi') || lower.includes('wifi') || lower.includes('wlan') || lower.includes('wireless')) {
    score += 25;
  }
  if (lower.includes('ethernet')) score += 15;

  const virtualKeywords = ['wsl', 'hyper-v', 'vethernet', 'docker', 'vmware', 'virtualbox', 'vbox', 'tailscale', 'zerotier', 'hamachi', 'radmin', 'loopback', 'bluetooth'];
  if (virtualKeywords.some((k) => lower.includes(k))) {
    score -= 90;
  }

  return score;
}

function detectNetworkInterfaces() {
  const nets = os.networkInterfaces();
  const list = [];

  for (const [name, entries] of Object.entries(nets)) {
    if (!entries) continue;
    for (const net of entries) {
      const isIPv4 = net.family === 'IPv4' || net.family === 4;
      if (!isIPv4 || net.internal) continue;
      list.push({
        name,
        address: net.address,
        score: scoreInterface(name, net.address),
        isHotspot: net.address.startsWith('192.168.137.') || name.toLowerCase().includes('local area connection*')
      });
    }
  }

  list.sort((a, b) => b.score - a.score);
  return list;
}

async function refreshNetworkState(forceEmit = false) {
  const interfaces = detectNetworkInterfaces();
  let chosenIp = '127.0.0.1';

  if (settings.preferredIp && settings.preferredIp !== 'auto') {
    const exists = interfaces.find((i) => i.address === settings.preferredIp);
    if (exists) {
      chosenIp = exists.address;
    } else if (interfaces.length > 0) {
      chosenIp = interfaces[0].address;
    }
  } else if (interfaces.length > 0) {
    chosenIp = interfaces[0].address;
  }

  const url = buildLocalUrl(chosenIp, settings.port);
  const changed =
    forceEmit ||
    url !== currentNetwork.url ||
    chosenIp !== currentNetwork.selectedIp ||
    interfaces.length !== currentNetwork.interfaces.length ||
    !currentNetwork.qrDataUrl;

  if (!changed) return currentNetwork;

  let qrDataUrl = '';
  try {
    qrDataUrl = await QRCode.toDataURL(url, {
      width: 320,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#0f172a',
        light: '#ffffff'
      }
    });
  } catch (err) {
    console.error('[QR] Generation failed:', err);
  }

  currentNetwork = {
    selectedIp: chosenIp,
    preferredIp: settings.preferredIp,
    interfaces,
    port: settings.port,
    url,
    qrDataUrl,
    serverRunning: Boolean(httpServer && httpServer.listening),
    lastError: currentNetwork.lastError
  };

  if (tray) {
    tray.setToolTip(`طابور الطباعة — ${url}`);
  }
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('event:network-updated', currentNetwork);
  }
  return currentNetwork;
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

async function printQrFullPage() {
  await refreshNetworkState(false);
  const highResQr = await QRCode.toDataURL(currentNetwork.url, {
    width: 720,
    margin: 2,
    errorCorrectionLevel: 'H',
    color: { dark: '#0f172a', light: '#ffffff' }
  });

  const shopName = escapeHtml(settings.shopName || 'مكتب الطباعة السريع');
  const urlText = escapeHtml(currentNetwork.url);

  const html = `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <style>
    @page { size: A4 portrait; margin: 14mm; }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: "Segoe UI", Tahoma, Arial, sans-serif;
      color: #0f172a;
      background: #ffffff;
      height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      text-align: center;
    }
    .poster {
      width: 100%;
      max-width: 175mm;
      border: 3px solid #e2e8f0;
      border-radius: 24px;
      padding: 18mm 14mm;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 10mm;
    }
    .eyebrow {
      font-size: 16pt;
      font-weight: 700;
      color: #2563eb;
      background: #eff6ff;
      padding: 4mm 10mm;
      border-radius: 999px;
    }
    .qr-frame {
      padding: 7mm;
      border: 2px solid #cbd5e1;
      border-radius: 20px;
      background: #ffffff;
    }
    .qr-frame img {
      width: 112mm;
      height: 112mm;
      display: block;
    }
    .shop-name {
      font-size: 30pt;
      font-weight: 800;
      color: #0f172a;
      line-height: 1.3;
    }
    .instructions {
      font-size: 14pt;
      color: #475569;
      line-height: 1.7;
    }
    .url-box {
      font-family: Consolas, monospace;
      font-size: 14pt;
      color: #1d4ed8;
      background: #f8fafc;
      border: 1px solid #cbd5e1;
      border-radius: 10px;
      padding: 3mm 8mm;
      direction: ltr;
    }
  </style>
</head>
<body>
  <div class="poster">
    <div class="eyebrow">امسح الرمز لإرسال ملفاتك للطباعة</div>
    <div class="qr-frame">
      <img src="${highResQr}" alt="QR" />
    </div>
    <div class="shop-name">${shopName}</div>
    <div class="instructions">
      1. اتصل بشبكة الواي فاي المحلية للمكتب<br />
      2. امسح الرمز بكاميرا الهاتف لرفع ملفاتك ومتابعة دورك مباشرة
    </div>
    <div class="url-box">${urlText}</div>
  </div>
</body>
</html>`;

  return new Promise((resolve) => {
    const printWin = new BrowserWindow({
      show: false,
      width: 800,
      height: 700,
      webPreferences: {
        nodeIntegration: false,
        contextIsolation: true
      }
    });

    printWin.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
    printWin.webContents.once('did-finish-load', () => {
      printWin.webContents.print(
        { silent: false, printBackground: true, pageSize: 'A4' },
        (success, failureReason) => {
          if (!printWin.isDestroyed()) printWin.close();
          resolve(success ? { ok: true } : { ok: false, error: failureReason || 'تم إلغاء الطباعة' });
        }
      );
    });
  });
}

function sendQueueToRenderer() {
  if (!store) return;
  const snapshot = store.getQueueSnapshot(settings.avgMinutesPerJob);
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('event:queue-updated', snapshot);
  }
  if (expressHandle) {
    expressHandle.broadcastUpdate('queue-updated');
  }
  updateTrayMenu();
}

async function startHttpServer() {
  if (httpServer) {
    await stopHttpServer();
  }

  expressHandle = createExpressServer({
    store,
    getSettings: () => settings,
    uiStudentDir: path.join(__dirname, 'ui-student'),
    onNewUpload: (info) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('event:new-upload', info);
      }
      if (Notification.isSupported()) {
        const n = new Notification({
          title: 'ملف جديد للطباعة',
          body: `رفع ${info.studentName || 'طالب'} (${info.count}) ${info.count > 1 ? 'ملفات' : 'ملف'} للطباعة.`
        });
        n.on('click', () => showMainWindow());
        n.show();
      }
    }
  });

  return new Promise((resolve) => {
    const server = http.createServer(expressHandle.app);
    server.on('error', async (err) => {
      console.error('[HTTP] Server error:', err);
      currentNetwork.serverRunning = false;
      currentNetwork.lastError = err.code === 'EADDRINUSE'
        ? `المنفذ ${settings.port} مستخدم حالياً من برنامج آخر. غيّر المنفذ من الإعدادات.`
        : `تعذر تشغيل الخادم: ${err.message}`;
      await refreshNetworkState(true);
      resolve(false);
    });

    server.listen(settings.port, '0.0.0.0', async () => {
      httpServer = server;
      currentNetwork.serverRunning = true;
      currentNetwork.lastError = null;
      await refreshNetworkState(true);
      resolve(true);
    });
  });
}

async function stopHttpServer() {
  if (expressHandle) {
    expressHandle.closeSse();
  }
  if (!httpServer) return;
  const srv = httpServer;
  httpServer = null;
  await new Promise((resolve) => {
    srv.close(() => resolve());
  });
}

function showMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createMainWindow();
    return;
  }
  if (mainWindow.isMinimized()) {
    mainWindow.restore();
  }
  mainWindow.show();
  mainWindow.focus();
}

function updateTrayMenu() {
  if (!tray) return;
  const stats = store ? store.getQueueSnapshot(settings.avgMinutesPerJob).stats : { totalActiveJobs: 0 };
  const contextMenu = Menu.buildFromTemplate([
    {
      label: `فتح لوحة الطباعة (${stats.totalActiveJobs} بالانتظار)`,
      click: () => showMainWindow()
    },
    {
      label: `الرابط الحالي: ${currentNetwork.url}`,
      enabled: false
    },
    { type: 'separator' },
    {
      label: 'تحديث عنوان IP و QR',
      click: () => refreshNetworkState(true)
    },
    {
      label: 'فتح مجلد الملفات',
      click: () => {
        if (settings.baseDir) shell.openPath(settings.baseDir);
      }
    },
    { type: 'separator' },
    {
      label: 'إغلاق التطبيق نهائياً',
      click: () => {
        isQuitting = true;
        app.quit();
      }
    }
  ]);
  tray.setContextMenu(contextMenu);
}

function createTray() {
  tray = new Tray(getAppIcon());
  tray.setToolTip('نظام طابور الطباعة المحلي');
  tray.on('click', () => {
    if (mainWindow && mainWindow.isVisible()) {
      mainWindow.hide();
    } else {
      showMainWindow();
    }
  });
  updateTrayMenu();
}

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1000,
    height: 700,
    minWidth: 900,
    minHeight: 620,
    title: 'نظام طابور الطباعة المحلي',
    icon: getAppIconPath(),
    backgroundColor: '#f4f6fb',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  mainWindow.setMenuBarVisibility(false);
  mainWindow.loadFile(path.join(__dirname, 'ui-host', 'index.html'));

  mainWindow.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault();
      mainWindow.hide();
    }
  });
}

function registerIpcHandlers() {
  ipcMain.handle('host:get-initial-state', async () => {
    await refreshNetworkState(false);
    return {
      settings,
      network: currentNetwork,
      queue: store.getQueueSnapshot(settings.avgMinutesPerJob)
    };
  });

  ipcMain.handle('host:select-base-dir', async () => {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'اختر مجلد حفظ ملفات الطلاب وفهرس الطابور',
      defaultPath: settings.baseDir,
      properties: ['openDirectory', 'createDirectory']
    });
    if (result.canceled || !result.filePaths.length) {
      return { canceled: true };
    }
    const newDir = result.filePaths[0];
    settings.baseDir = newDir;
    saveSettings();
    await store.setBaseDir(newDir);
    return {
      canceled: false,
      baseDir: newDir,
      queue: store.getQueueSnapshot(settings.avgMinutesPerJob)
    };
  });

  ipcMain.handle('host:open-base-dir', async () => {
    if (settings.baseDir) {
      await shell.openPath(settings.baseDir);
    }
    return { ok: true };
  });

  ipcMain.handle('host:open-file', async (_event, filePath) => {
    if (!filePath || !fs.existsSync(filePath)) {
      return { ok: false, error: 'الملف غير موجود على القرص' };
    }
    const errMsg = await shell.openPath(filePath);
    return errMsg ? { ok: false, error: errMsg } : { ok: true };
  });

  ipcMain.handle('host:open-folder', async (_event, folderPath) => {
    if (!folderPath || !fs.existsSync(folderPath)) {
      return { ok: false, error: 'المجلد غير موجود' };
    }
    const errMsg = await shell.openPath(folderPath);
    return errMsg ? { ok: false, error: errMsg } : { ok: true };
  });

  ipcMain.handle('host:sync-store', async () => {
    return store.syncWithDisk();
  });

  ipcMain.handle('host:refresh-network', async () => {
    return refreshNetworkState(true);
  });

  ipcMain.handle('host:select-ip', async (_event, ip) => {
    settings.preferredIp = ip || 'auto';
    saveSettings();
    return refreshNetworkState(true);
  });

  ipcMain.handle('host:print-qr-page', async () => {
    return printQrFullPage();
  });

  ipcMain.handle('host:update-settings', async (_event, partial) => {
    const oldPort = settings.port;
    if (typeof partial.shopName === 'string' && partial.shopName.trim()) {
      settings.shopName = partial.shopName.trim().slice(0, 80);
    }
    if (partial.maxFileSizeMB !== undefined) {
      settings.maxFileSizeMB = Math.min(500, Math.max(1, parseInt(partial.maxFileSizeMB, 10) || 100));
    }
    if (partial.avgMinutesPerJob !== undefined) {
      settings.avgMinutesPerJob = Math.min(60, Math.max(1, parseInt(partial.avgMinutesPerJob, 10) || 2));
    }
    if (partial.port !== undefined) {
      settings.port = Math.min(65535, Math.max(1024, parseInt(partial.port, 10) || 3000));
    }

    saveSettings();

    if (settings.port !== oldPort) {
      await startHttpServer();
    } else {
      sendQueueToRenderer();
    }

    return {
      settings,
      network: currentNetwork,
      queue: store.getQueueSnapshot(settings.avgMinutesPerJob)
    };
  });

  ipcMain.handle('host:update-job-status', async (_event, { jobId, status }) => {
    await store.updateJobStatus(jobId, status);
    return store.getQueueSnapshot(settings.avgMinutesPerJob);
  });

  ipcMain.handle('host:delete-job', async (_event, { jobId, deleteFile }) => {
    await store.deleteJob(jobId, { deleteFile });
    return store.getQueueSnapshot(settings.avgMinutesPerJob);
  });

  ipcMain.handle('host:delete-student', async (_event, { studentId, deleteFiles }) => {
    await store.deleteStudent(studentId, { deleteFiles });
    return store.getQueueSnapshot(settings.avgMinutesPerJob);
  });

  ipcMain.handle('host:clear-completed', async (_event, { deleteFiles }) => {
    await store.clearCompleted({ deleteFiles });
    return store.getQueueSnapshot(settings.avgMinutesPerJob);
  });
}

app.on('second-instance', () => {
  showMainWindow();
});

app.whenReady().then(async () => {
  loadSettings();
  store = new QueueStore(settings.baseDir, () => sendQueueToRenderer());
  registerIpcHandlers();
  createTray();
  createMainWindow();
  await startHttpServer();

  ipMonitorTimer = setInterval(() => {
    refreshNetworkState(false).catch(() => {});
  }, 4000);
});

app.on('before-quit', async () => {
  isQuitting = true;
  if (ipMonitorTimer) clearInterval(ipMonitorTimer);
  await stopHttpServer();
});

app.on('window-all-closed', () => {});
