const state = {
  settings: null,
  network: null,
  queue: null,
  activeTab: 'queue',
  drawerOpen: false,
  drawerTab: 'qr',
  searchQuery: ''
};

const ICONS = {
  open: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>',
  play: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="5 3 19 12 5 21 5 3"/></svg>',
  check: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>',
  trash: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/></svg>',
  folder: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>',
  user: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>',
  inbox: '<svg width="42" height="42" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="22 12 16 12 14 15 10 15 8 12 2 12"/><path d="M5.45 5.11L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/></svg>'
};

const els = {
  shopTitle: document.getElementById('shopTitle'),
  qrShopNamePreview: document.getElementById('qrShopNamePreview'),
  serverDot: document.getElementById('serverDot'),
  serverStatusText: document.getElementById('serverStatusText'),
  openQrDrawerBtn: document.getElementById('openQrDrawerBtn'),
  openSettingsDrawerBtn: document.getElementById('openSettingsDrawerBtn'),
  drawerBackdrop: document.getElementById('drawerBackdrop'),
  settingsDrawer: document.getElementById('settingsDrawer'),
  closeDrawerBtn: document.getElementById('closeDrawerBtn'),
  drawerQrSection: document.getElementById('drawerQrSection'),
  drawerSettingsSection: document.getElementById('drawerSettingsSection'),
  qrImage: document.getElementById('qrImage'),
  qrPlaceholder: document.getElementById('qrPlaceholder'),
  serverUrl: document.getElementById('serverUrl'),
  copyUrlBtn: document.getElementById('copyUrlBtn'),
  refreshNetBtn: document.getElementById('refreshNetBtn'),
  printQrBtn: document.getElementById('printQrBtn'),
  ipSelect: document.getElementById('ipSelect'),
  networkError: document.getElementById('networkError'),
  baseDirPath: document.getElementById('baseDirPath'),
  chooseDirBtn: document.getElementById('chooseDirBtn'),
  openDirBtn: document.getElementById('openDirBtn'),
  syncStoreBtn: document.getElementById('syncStoreBtn'),
  settingsForm: document.getElementById('settingsForm'),
  shopNameInput: document.getElementById('shopNameInput'),
  portInput: document.getElementById('portInput'),
  maxSizeInput: document.getElementById('maxSizeInput'),
  avgMinInput: document.getElementById('avgMinInput'),
  statPending: document.getElementById('statPending'),
  statPrinting: document.getElementById('statPrinting'),
  statDone: document.getElementById('statDone'),
  statStudents: document.getElementById('statStudents'),
  tabQueueCount: document.getElementById('tabQueueCount'),
  tabStudentsCount: document.getElementById('tabStudentsCount'),
  tabCompletedCount: document.getElementById('tabCompletedCount'),
  searchInput: document.getElementById('searchInput'),
  clearCompletedBtn: document.getElementById('clearCompletedBtn'),
  viewQueue: document.getElementById('viewQueue'),
  viewStudents: document.getElementById('viewStudents'),
  viewCompleted: document.getElementById('viewCompleted'),
  toast: document.getElementById('toast')
};

let toastTimer = null;
function showToast(message) {
  els.toast.textContent = message;
  els.toast.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    els.toast.classList.add('hidden');
  }, 3000);
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatSize(bytes) {
  if (!bytes || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatTime(iso) {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' });
  } catch (_) {
    return '';
  }
}

function statusLabel(status) {
  switch (status) {
    case 'pending': return 'بالانتظار';
    case 'printing': return 'قيد الطباعة';
    case 'done': return 'تمت الطباعة';
    case 'cancelled': return 'ملغى';
    default: return status;
  }
}

function openDrawer(tab = 'qr') {
  state.drawerOpen = true;
  setDrawerTab(tab);
  els.drawerBackdrop.classList.remove('hidden');
  els.settingsDrawer.classList.remove('hidden');
  els.settingsDrawer.setAttribute('aria-hidden', 'false');
}

function closeDrawer() {
  state.drawerOpen = false;
  els.drawerBackdrop.classList.add('hidden');
  els.settingsDrawer.classList.add('hidden');
  els.settingsDrawer.setAttribute('aria-hidden', 'true');
}

function setDrawerTab(tab) {
  state.drawerTab = tab;
  document.querySelectorAll('.drawer-tab').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.drawerTab === tab);
  });
  els.drawerQrSection.classList.toggle('hidden', tab !== 'qr');
  els.drawerSettingsSection.classList.toggle('hidden', tab !== 'settings');
}

function renderSettings(s) {
  if (!s) return;
  state.settings = s;
  const title = s.shopName || 'مكتب الطباعة السريع';
  els.shopTitle.textContent = title;
  els.qrShopNamePreview.textContent = title;
  els.shopNameInput.value = title;
  els.portInput.value = s.port || 3000;
  els.maxSizeInput.value = s.maxFileSizeMB || 100;
  els.avgMinInput.value = s.avgMinutesPerJob || 2;
  els.baseDirPath.textContent = s.baseDir || '-';
  els.baseDirPath.title = s.baseDir || '';
}

function renderNetwork(net) {
  if (!net) return;
  state.network = net;
  els.serverUrl.textContent = net.url || '-';

  if (net.serverRunning) {
    els.serverDot.classList.remove('error');
    els.serverStatusText.textContent = `الخادم يعمل • ${net.selectedIp}:${net.port}`;
  } else {
    els.serverDot.classList.add('error');
    els.serverStatusText.textContent = 'الخادم متوقف';
  }

  if (net.lastError) {
    els.networkError.textContent = net.lastError;
    els.networkError.classList.remove('hidden');
  } else {
    els.networkError.classList.add('hidden');
  }

  if (net.qrDataUrl) {
    els.qrImage.src = net.qrDataUrl;
    els.qrImage.classList.remove('hidden');
    els.qrPlaceholder.classList.add('hidden');
  } else {
    els.qrImage.classList.add('hidden');
    els.qrPlaceholder.classList.remove('hidden');
  }

  const currentPref = net.preferredIp || 'auto';
  const options = [`<option value="auto" ${currentPref === 'auto' ? 'selected' : ''}>تلقائي (${escapeHtml(net.selectedIp)})</option>`];
  for (const iface of net.interfaces || []) {
    const tag = iface.isHotspot ? ' [نقطة اتصال]' : '';
    const selected = currentPref === iface.address ? 'selected' : '';
    options.push(`<option value="${escapeHtml(iface.address)}" ${selected}>${escapeHtml(iface.address)} — ${escapeHtml(iface.name)}${tag}</option>`);
  }
  els.ipSelect.innerHTML = options.join('');
}

function buildSpecsHtml(job) {
  const o = job.options || {};
  const chips = [
    `<span class="spec-chip">${o.copies || 1} نسخة</span>`,
    `<span class="spec-chip ${o.colorMode === 'color' ? 'color-chip' : ''}">${o.colorMode === 'color' ? 'ملون' : 'أبيض وأسود'}</span>`,
    `<span class="spec-chip">${o.sides === 'double' ? 'وجهين' : 'وجه واحد'}</span>`,
    `<span class="spec-chip">${escapeHtml(o.paperSize || 'A4')}</span>`
  ];
  if (o.pageRange) {
    chips.push(`<span class="spec-chip">صفحات: ${escapeHtml(o.pageRange)}</span>`);
  }
  return chips.join('');
}

function renderJobCard(job) {
  const missingBadge = !job.fileExists ? `<span class="status-badge badge-missing">الملف مفقود</span>` : '';
  const posBadge = job.queuePosition ? `<span class="queue-pos">#${job.queuePosition}</span>` : '';
  const notesHtml = job.options?.notes ? `<div class="job-notes">ملاحظة: ${escapeHtml(job.options.notes)}</div>` : '';

  const actionBtns = [];
  actionBtns.push(`<button class="btn btn-gradient btn-sm" data-action="open-file" data-path="${escapeHtml(job.filePath || '')}">${ICONS.open}<span>فتح للطباعة</span></button>`);

  if (job.status === 'pending') {
    actionBtns.push(`<button class="btn btn-warning btn-sm" data-action="status" data-id="${escapeHtml(job.jobId)}" data-status="printing">${ICONS.play}<span>بدء</span></button>`);
    actionBtns.push(`<button class="btn btn-success btn-sm" data-action="status" data-id="${escapeHtml(job.jobId)}" data-status="done">${ICONS.check}<span>تمت</span></button>`);
  } else if (job.status === 'printing') {
    actionBtns.push(`<button class="btn btn-success btn-sm" data-action="status" data-id="${escapeHtml(job.jobId)}" data-status="done">${ICONS.check}<span>اكتملت</span></button>`);
  } else {
    actionBtns.push(`<button class="btn btn-outline btn-sm" data-action="status" data-id="${escapeHtml(job.jobId)}" data-status="pending">إعادة للطابور</button>`);
  }

  actionBtns.push(`<button class="btn btn-danger-soft btn-sm" data-action="delete-job" data-id="${escapeHtml(job.jobId)}" title="حذف الطلب وملفه">${ICONS.trash}</button>`);

  return `
    <article class="job-card status-${escapeHtml(job.status)}">
      <div class="job-main">
        <div class="job-top">
          ${posBadge}
          <span class="file-title">${escapeHtml(job.originalName)}</span>
          <span class="status-badge badge-${escapeHtml(job.status)}">${statusLabel(job.status)}</span>
          ${missingBadge}
        </div>
        <div class="job-meta">
          <span style="display:inline-flex;align-items:center;gap:4px">${ICONS.user} <strong>${escapeHtml(job.studentName)}</strong> (${escapeHtml(job.studentShortCode)})</span>
          <span>• ${formatSize(job.size)}</span>
          <span>• ${formatTime(job.createdAt)}</span>
          ${buildSpecsHtml(job)}
        </div>
        ${notesHtml}
      </div>
      <div class="job-actions">
        ${actionBtns.join('')}
      </div>
    </article>
  `;
}

function matchesSearch(text) {
  const q = state.searchQuery.trim().toLowerCase();
  if (!q) return true;
  return String(text || '').toLowerCase().includes(q);
}

function renderQueueViews() {
  const q = state.queue;
  if (!q) return;

  els.statPending.textContent = q.stats.pending;
  els.statPrinting.textContent = q.stats.printing;
  els.statDone.textContent = q.stats.done;
  els.statStudents.textContent = q.stats.totalStudents;

  els.tabQueueCount.textContent = q.orderedQueue.length;
  els.tabStudentsCount.textContent = q.studentsMap.length;
  els.tabCompletedCount.textContent = q.completedJobs.length;

  els.clearCompletedBtn.classList.toggle('hidden', state.activeTab !== 'completed' || q.completedJobs.length === 0);

  // 1. طابور الطباعة
  const filteredQueue = q.orderedQueue.filter((job) =>
    matchesSearch(`${job.studentName} ${job.studentShortCode} ${job.studentId} ${job.originalName} ${job.options?.notes || ''}`)
  );
  if (filteredQueue.length === 0) {
    els.viewQueue.innerHTML = `
      <div class="empty-state">
        ${ICONS.inbox}
        <strong>لا توجد ملفات بالانتظار حالياً</strong>
        <span>اضغط على زر "رمز QR" بالأعلى لعرضه أو طباعته للطلاب، وستظهر الطلبات هنا فوراً.</span>
      </div>
    `;
  } else {
    els.viewQueue.innerHTML = filteredQueue.map(renderJobCard).join('');
  }

  // 2. خريطة الطلاب
  const filteredStudents = q.studentsMap.filter((st) => {
    const joinedFiles = st.jobs.map((j) => j.originalName).join(' ');
    return matchesSearch(`${st.name} ${st.shortCode} ${st.studentId} ${joinedFiles}`);
  });
  if (filteredStudents.length === 0) {
    els.viewStudents.innerHTML = `
      <div class="empty-state">
        ${ICONS.inbox}
        <strong>لا يوجد طلاب مسجلون في الفهرس بعد</strong>
        <span>سيتم تجميع ملفات كل طالب تلقائياً تحت مجلده الخاص.</span>
      </div>
    `;
  } else {
    els.viewStudents.innerHTML = filteredStudents.map((st) => {
      const posInfo = st.earliestPosition ? `أقرب دور: #${st.earliestPosition} (~${st.earliestEtaMinutes} د)` : 'لا توجد طلبات نشطة';
      const rows = st.jobs.map((job) => `
        <div class="student-job-row">
          <div class="job-main">
            <div class="job-top">
              ${job.queuePosition ? `<span class="queue-pos">#${job.queuePosition}</span>` : ''}
              <strong>${escapeHtml(job.originalName)}</strong>
              <span class="status-badge badge-${escapeHtml(job.status)}">${statusLabel(job.status)}</span>
            </div>
            <div class="job-meta">
              <span>${formatSize(job.size)}</span>
              ${buildSpecsHtml(job)}
            </div>
          </div>
          <div class="job-actions">
            <button class="btn btn-gradient btn-sm" data-action="open-file" data-path="${escapeHtml(job.filePath || '')}">${ICONS.open}<span>فتح</span></button>
            ${job.status !== 'done'
              ? `<button class="btn btn-success btn-sm" data-action="status" data-id="${escapeHtml(job.jobId)}" data-status="done">${ICONS.check}<span>تمت</span></button>`
              : ''}
            <button class="btn btn-danger-soft btn-sm" data-action="delete-job" data-id="${escapeHtml(job.jobId)}">${ICONS.trash}</button>
          </div>
        </div>
      `).join('');

      return `
        <section class="student-card">
          <div class="student-header">
            <div class="student-title">
              <div class="student-avatar">${escapeHtml(st.shortCode.slice(0, 2))}</div>
              <div>
                <strong>${escapeHtml(st.name)}</strong>
                <div class="student-sub">
                  الرمز: <code>${escapeHtml(st.shortCode)}</code> • ${st.jobs.length} ملف • ${st.totalCopies} نسخة • ${posInfo}
                </div>
              </div>
            </div>
            <div class="job-actions">
              <button class="btn btn-outline btn-sm" data-action="open-folder" data-path="${escapeHtml(st.folderPath || '')}">${ICONS.folder}<span>مجلد الطالب</span></button>
              <button class="btn btn-danger-soft btn-sm" data-action="delete-student" data-id="${escapeHtml(st.studentId)}">${ICONS.trash}<span>حذف</span></button>
            </div>
          </div>
          <div class="student-jobs">
            ${rows || '<span class="student-sub">لا توجد ملفات حالياً</span>'}
          </div>
        </section>
      `;
    }).join('');
  }

  // 3. المكتملة
  const filteredCompleted = q.completedJobs.filter((job) =>
    matchesSearch(`${job.studentName} ${job.studentShortCode} ${job.originalName}`)
  );
  if (filteredCompleted.length === 0) {
    els.viewCompleted.innerHTML = `
      <div class="empty-state">
        ${ICONS.inbox}
        <strong>لا توجد طلبات مكتملة بعد</strong>
      </div>
    `;
  } else {
    els.viewCompleted.innerHTML = filteredCompleted.map(renderJobCard).join('');
  }
}

function setActiveTab(tab) {
  state.activeTab = tab;
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tab === tab);
  });
  els.viewQueue.classList.toggle('hidden', tab !== 'queue');
  els.viewStudents.classList.toggle('hidden', tab !== 'students');
  els.viewCompleted.classList.toggle('hidden', tab !== 'completed');
  renderQueueViews();
}

// أحداث الدرج والتبويبات
els.openQrDrawerBtn.addEventListener('click', () => openDrawer('qr'));
els.openSettingsDrawerBtn.addEventListener('click', () => openDrawer('settings'));
els.closeDrawerBtn.addEventListener('click', closeDrawer);
els.drawerBackdrop.addEventListener('click', closeDrawer);
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && state.drawerOpen) closeDrawer();
});

document.querySelectorAll('.drawer-tab').forEach((btn) => {
  btn.addEventListener('click', () => setDrawerTab(btn.dataset.drawerTab));
});

document.querySelectorAll('.tab-btn').forEach((btn) => {
  btn.addEventListener('click', () => setActiveTab(btn.dataset.tab));
});

els.searchInput.addEventListener('input', (e) => {
  state.searchQuery = e.target.value;
  renderQueueViews();
});

els.copyUrlBtn.addEventListener('click', async () => {
  if (!state.network?.url) return;
  try {
    await navigator.clipboard.writeText(state.network.url);
    showToast('تم نسخ رابط الشبكة المحلية');
  } catch (_) {
    showToast('تعذر النسخ التلقائي');
  }
});

els.refreshNetBtn.addEventListener('click', async () => {
  const net = await window.printHostAPI.refreshNetwork();
  renderNetwork(net);
  showToast('تم تحديث عنوان IP ورمز QR');
});

els.printQrBtn.addEventListener('click', async () => {
  els.printQrBtn.disabled = true;
  try {
    const res = await window.printHostAPI.printQrPage();
    if (res.ok) {
      showToast('تم إرسال صفحة رمز QR للطباعة');
    } else if (res.error && res.error !== 'cancelled') {
      showToast(res.error);
    }
  } finally {
    els.printQrBtn.disabled = false;
  }
});

els.ipSelect.addEventListener('change', async (e) => {
  const net = await window.printHostAPI.selectIp(e.target.value);
  renderNetwork(net);
  showToast('تم تحديث بطاقة الشبكة المختارة');
});

els.chooseDirBtn.addEventListener('click', async () => {
  const res = await window.printHostAPI.selectBaseDir();
  if (!res.canceled) {
    state.settings.baseDir = res.baseDir;
    renderSettings(state.settings);
    state.queue = res.queue;
    renderQueueViews();
    showToast('تم تغيير مجلد الحفظ ومزامنة الفهرس');
  }
});

els.openDirBtn.addEventListener('click', () => {
  window.printHostAPI.openBaseDir();
});

els.syncStoreBtn.addEventListener('click', async () => {
  state.queue = await window.printHostAPI.syncStore();
  renderQueueViews();
  showToast('تمت مزامنة queue.json مع الملفات على القرص');
});

els.settingsForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const res = await window.printHostAPI.updateSettings({
    shopName: els.shopNameInput.value,
    port: els.portInput.value,
    maxFileSizeMB: els.maxSizeInput.value,
    avgMinutesPerJob: els.avgMinInput.value
  });
  renderSettings(res.settings);
  renderNetwork(res.network);
  state.queue = res.queue;
  renderQueueViews();
  showToast('تم حفظ الإعدادات بنجاح');
});

els.clearCompletedBtn.addEventListener('click', async () => {
  if (!confirm('هل تريد مسح سجل الطلبات المكتملة من الطابور؟ (تبقى الملفات في مجلداتها)')) return;
  state.queue = await window.printHostAPI.clearCompleted(false);
  renderQueueViews();
  showToast('تم تنظيف قائمة المكتملة');
});

document.querySelector('.main-content').addEventListener('click', async (e) => {
  const btn = e.target.closest('button[data-action]');
  if (!btn) return;
  const action = btn.dataset.action;

  if (action === 'open-file') {
    const res = await window.printHostAPI.openFile(btn.dataset.path);
    if (!res.ok) showToast(res.error || 'تعذر فتح الملف');
  } else if (action === 'open-folder') {
    const res = await window.printHostAPI.openFolder(btn.dataset.path);
    if (!res.ok) showToast(res.error || 'تعذر فتح المجلد');
  } else if (action === 'status') {
    state.queue = await window.printHostAPI.updateJobStatus(btn.dataset.id, btn.dataset.status);
    renderQueueViews();
  } else if (action === 'delete-job') {
    if (!confirm('حذف هذا الطلب وملفه من القرص؟')) return;
    state.queue = await window.printHostAPI.deleteJob(btn.dataset.id, true);
    renderQueueViews();
    showToast('تم حذف الطلب');
  } else if (action === 'delete-student') {
    if (!confirm('حذف سجل هذا الطالب وجميع ملفاته من القرص؟')) return;
    state.queue = await window.printHostAPI.deleteStudent(btn.dataset.id, true);
    renderQueueViews();
    showToast('تم حذف مجلد وسجل الطالب');
  }
});

window.printHostAPI.onQueueUpdated((snapshot) => {
  state.queue = snapshot;
  renderQueueViews();
});

window.printHostAPI.onNetworkUpdated((net) => {
  renderNetwork(net);
});

window.printHostAPI.onNewUpload((info) => {
  showToast(`طلب جديد من ${info.studentName || 'طالب'} (${info.count} ملف)`);
});

(async function init() {
  const initial = await window.printHostAPI.getInitialState();
  renderSettings(initial.settings);
  renderNetwork(initial.network);
  state.queue = initial.queue;
  renderQueueViews();
})();
