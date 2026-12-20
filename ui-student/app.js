(function () {
  const STORAGE_ID_KEY = 'print_queue_student_id';
  const STORAGE_NAME_KEY = 'print_queue_student_name';

  let maxFileSizeMB = 100;
  let studentId = getOrCreateStudentId();
  let eventSource = null;
  let currentStep = 1;
  let hasAutoSwitchedInitial = false;
  let fileCounter = 0;

  let selectedItems = [];
  let firstModifiedId = null;
  let isEditingSettings = false;

  const ICONS = {
    doc: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>',
    img: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>',
    close: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>',
    copyAll: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>',
    trash: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg>',

    // أيقونات حالات الملفات (معبرة وواضحة)
    statusPending: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 22h14M5 2h14"/><path d="M17 22v-4.172a2 2 0 0 0-.586-1.414L12 12l-4.414 4.414A2 2 0 0 0 7 17.828V22"/><path d="M7 2v4.172a2 2 0 0 0 .586 1.414L12 12l4.414-4.414A2 2 0 0 0 17 6.172V2"/></svg>',
    statusPrinting: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9V2h12v7"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8" rx="1"/></svg>',
    statusDone: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>',
    statusCancelled: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>',

    // أيقونات كبيرة لبطاقة الحالة الرئيسية (Hero)
    heroPending: '<svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M5 22h14M5 2h14"/><path d="M17 22v-4.172a2 2 0 0 0-.586-1.414L12 12l-4.414 4.414A2 2 0 0 0 7 17.828V22"/><path d="M7 2v4.172a2 2 0 0 0 .586 1.414L12 12l4.414-4.414A2 2 0 0 0 17 6.172V2"/></svg>',
    heroPrinting: '<svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9V2h12v7"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8" rx="1"/><line x1="9" y1="18" x2="15" y2="18"/></svg>',
    heroDone: '<svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>',
    heroIdle: '<svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="12" y1="18" x2="12" y2="12"/><polyline points="9 15 12 12 15 15"/></svg>'
  };

  const els = {
    shopName: document.getElementById('shopName'),
    studentShortCode: document.getElementById('studentShortCode'),
    stepNav2: document.getElementById('stepNav2'),
    stepNav3: document.getElementById('stepNav3'),
    activeJobsBadge: document.getElementById('activeJobsBadge'),
    step1Section: document.getElementById('step1Section'),
    step2Section: document.getElementById('step2Section'),
    step3Section: document.getElementById('step3Section'),
    activeOrderBanner: document.getElementById('activeOrderBanner'),
    activeBannerTitle: document.getElementById('activeBannerTitle'),
    activeBannerSub: document.getElementById('activeBannerSub'),
    goToStep3FromBanner: document.getElementById('goToStep3FromBanner'),
    studentName: document.getElementById('studentName'),
    fileInput: document.getElementById('fileInput'),
    maxSizeHint: document.getElementById('maxSizeHint'),
    selectedFilesList: document.getElementById('selectedFilesList'),
    step1Alert: document.getElementById('step1Alert'),
    toStep2Btn: document.getElementById('toStep2Btn'),
    backToStep1Btn: document.getElementById('backToStep1Btn'),
    backStepBtn: document.getElementById('backStepBtn'),
    defaultSummaryView: document.getElementById('defaultSummaryView'),
    summaryHeadingText: document.getElementById('summaryHeadingText'),
    summaryFilesCount: document.getElementById('summaryFilesCount'),
    defaultsGrid: document.getElementById('defaultsGrid'),
    summaryFilesList: document.getElementById('summaryFilesList'),
    toggleEditSettingsBtn: document.getElementById('toggleEditSettingsBtn'),
    customEditorWrap: document.getElementById('customEditorWrap'),
    collapseEditorBtn: document.getElementById('collapseEditorBtn'),
    perFileSettingsList: document.getElementById('perFileSettingsList'),
    progressWrap: document.getElementById('progressWrap'),
    progressFill: document.getElementById('progressFill'),
    progressText: document.getElementById('progressText'),
    step2Alert: document.getElementById('step2Alert'),
    submitBtn: document.getElementById('submitBtn'),
    submitBtnText: document.getElementById('submitBtnText'),
    queueHero: document.getElementById('queueHero'),
    heroIllustration: document.getElementById('heroIllustration'),
    heroTitle: document.getElementById('heroTitle'),
    heroSub: document.getElementById('heroSub'),
    heroPosition: document.getElementById('heroPosition'),
    heroEta: document.getElementById('heroEta'),
    step3Alert: document.getElementById('step3Alert'),
    refreshBtn: document.getElementById('refreshBtn'),
    jobsList: document.getElementById('jobsList'),
    newUploadBtn: document.getElementById('newUploadBtn'),
    connStatus: document.getElementById('connStatus'),
    shopQueueCount: document.getElementById('shopQueueCount'),
    toast: document.getElementById('toast')
  };

  let toastTimer = null;
  function showToast(msg) {
    els.toast.textContent = msg;
    els.toast.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => els.toast.classList.add('hidden'), 2800);
  }

  function generateUuidV4() {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') {
      return window.crypto.randomUUID();
    }
    if (window.crypto && typeof window.crypto.getRandomValues === 'function') {
      const bytes = new Uint8Array(16);
      window.crypto.getRandomValues(bytes);
      bytes[6] = (bytes[6] & 0x0f) | 0x40;
      bytes[8] = (bytes[8] & 0x3f) | 0x80;
      const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
      return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
    }
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
      const r = (Math.random() * 16) | 0;
      const v = c === 'x' ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    });
  }

  function getOrCreateStudentId() {
    let saved = null;
    try { saved = localStorage.getItem(STORAGE_ID_KEY); } catch (_) {}
    if (saved && /^stu_[a-zA-Z0-9_-]{8,60}$/.test(saved)) return saved;
    const fresh = `stu_${generateUuidV4()}`;
    try { localStorage.setItem(STORAGE_ID_KEY, fresh); } catch (_) {}
    return fresh;
  }

  function createDefaultOptions() {
    return {
      copies: 1,
      colorMode: 'color',
      sides: 'double',
      paperSize: 'A4',
      pageRange: '',
      notes: ''
    };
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

  function getFileBadge(name) {
    const lower = String(name || '').toLowerCase();
    if (lower.endsWith('.pdf')) return { cls: 'pdf', icon: ICONS.doc };
    if (/\.(png|jpe?g|webp)$/.test(lower)) return { cls: 'img', icon: ICONS.img };
    return { cls: '', icon: ICONS.doc };
  }

  function getStatusVisual(status) {
    switch (status) {
      case 'pending': return { label: 'بالانتظار', icon: ICONS.statusPending };
      case 'printing': return { label: 'قيد الطباعة', icon: ICONS.statusPrinting };
      case 'done': return { label: 'جاهز للاستلام', icon: ICONS.statusDone };
      case 'cancelled': return { label: 'ملغى', icon: ICONS.statusCancelled };
      default: return { label: status, icon: ICONS.doc };
    }
  }

  function buildJobTrackerHtml(status) {
    if (status === 'cancelled') return '';
    const s1 = status === 'pending' ? 'active' : 'done';
    const s2 = status === 'printing' ? 'active' : (status === 'done' ? 'done' : '');
    const s3 = status === 'done' ? 'done' : '';
    return `
      <div class="job-tracker" aria-label="مراحل الطباعة">
        <div class="track-step ${s1}">
          <div class="track-bar"></div>
          <span>تم الاستلام</span>
        </div>
        <div class="track-step ${s2}">
          <div class="track-bar"></div>
          <span>قيد الطباعة</span>
        </div>
        <div class="track-step ${s3}">
          <div class="track-bar"></div>
          <span>جاهز للاستلام</span>
        </div>
      </div>
    `;
  }

  function showAlert(el, msg, type = 'error') {
    el.textContent = msg;
    el.className = `alert ${type}`;
    el.classList.remove('hidden');
  }

  function hideAlerts() {
    els.step1Alert.classList.add('hidden');
    els.step2Alert.classList.add('hidden');
    els.step3Alert.classList.add('hidden');
  }

  function setStep(step) {
    if (step === 2 && selectedItems.length === 0) return;
    currentStep = step;
    hideAlerts();

    els.step1Section.classList.toggle('hidden', step !== 1);
    els.step2Section.classList.toggle('hidden', step !== 2);
    els.step3Section.classList.toggle('hidden', step !== 3);

    document.querySelectorAll('.step-pill').forEach((btn) => {
      const s = Number(btn.dataset.step);
      btn.classList.toggle('active', s === step);
    });

    if (step === 2) {
      renderStep2();
    } else if (step === 3) {
      loadStudentStatus();
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function updateStep1UI() {
    const hasFiles = selectedItems.length > 0;
    els.toStep2Btn.disabled = !hasFiles;
    els.stepNav2.disabled = !hasFiles;
    els.submitBtnText.textContent = selectedItems.length > 1
      ? `إرسال (${selectedItems.length}) ملفات للطباعة`
      : 'إرسال للطباعة';

    if (!hasFiles) {
      els.selectedFilesList.classList.add('hidden');
      els.selectedFilesList.innerHTML = '';
      firstModifiedId = null;
      return;
    }

    if (firstModifiedId && !selectedItems.some((item) => item.id === firstModifiedId)) {
      const anotherModified = selectedItems.find((item) => item.modified);
      firstModifiedId = anotherModified ? anotherModified.id : null;
    }

    els.selectedFilesList.classList.remove('hidden');
    els.selectedFilesList.innerHTML = selectedItems.map((item) => {
      const badge = getFileBadge(item.file.name);
      return `
        <li class="selected-item">
          <div class="selected-item-info">
            <div class="file-type-badge ${badge.cls}">${badge.icon}</div>
            <div class="selected-item-meta">
              <span class="selected-item-name">${escapeHtml(item.file.name)}</span>
              <span class="selected-item-size">${formatSize(item.file.size)}</span>
            </div>
          </div>
          <button type="button" class="btn-remove-file" data-remove-id="${item.id}" title="إزالة الملف">${ICONS.close}</button>
        </li>
      `;
    }).join('');
  }

  function renderStep2() {
    els.defaultSummaryView.classList.toggle('hidden', isEditingSettings);
    els.customEditorWrap.classList.toggle('hidden', !isEditingSettings);
    if (isEditingSettings) {
      renderPerFileSettings();
    } else {
      renderDefaultSummary();
    }
  }

  function renderDefaultSummary() {
    const hasAnyCustom = selectedItems.some((item) => item.modified);
    els.summaryFilesCount.textContent = `${selectedItems.length} ${selectedItems.length > 1 ? 'ملفات' : 'ملف'}`;
    els.summaryHeadingText.textContent = hasAnyCustom
      ? 'ملخص إعدادات الطباعة المخصصة'
      : 'الإعدادات الافتراضية لجميع الملفات';
    els.defaultsGrid.classList.toggle('hidden', hasAnyCustom);

    els.summaryFilesList.innerHTML = selectedItems.map((item, idx) => {
      const o = item.options;
      const shortSpecs = hasAnyCustom
        ? `${o.copies} نسخة • ${o.colorMode === 'color' ? 'ملون' : 'أبيض وأسود'} • ${o.sides === 'double' ? 'وجهين' : 'وجه'} • ${o.paperSize}`
        : formatSize(item.file.size);
      return `
        <li class="summary-file-row">
          <strong>${idx + 1}. ${escapeHtml(item.file.name)}</strong>
          <span class="summary-file-specs">${escapeHtml(shortSpecs)}</span>
        </li>
      `;
    }).join('');
  }

  function renderPerFileSettings() {
    const canShowApplyAll = selectedItems.length > 1 && firstModifiedId !== null;

    els.perFileSettingsList.innerHTML = selectedItems.map((item, idx) => {
      const badge = getFileBadge(item.file.name);
      const o = item.options;
      const showApplyBar = canShowApplyAll && item.id === firstModifiedId;

      return `
        <article class="file-config-card ${item.modified ? 'modified' : ''}" data-item-id="${item.id}">
          <div class="file-config-header">
            <div class="file-config-title">
              <div class="file-type-badge ${badge.cls}">${badge.icon}</div>
              <div style="min-width:0">
                <strong>${idx + 1}. ${escapeHtml(item.file.name)}</strong>
                <div class="selected-item-size">${formatSize(item.file.size)}</div>
              </div>
            </div>
            <button type="button" class="btn-remove-file" data-remove-id="${item.id}" title="إزالة الملف">${ICONS.close}</button>
          </div>

          <div class="file-config-body">
            ${showApplyBar ? `
              <div class="apply-all-bar">
                <span>تم تعديل إعدادات هذا الملف</span>
                <button type="button" class="btn-apply-all" data-apply-all-from="${item.id}">
                  ${ICONS.copyAll}
                  <span style="color: #fff;">تطبيق على جميع الملفات</span>
                </button>
              </div>
            ` : ''}

            <div class="grid-2">
              <div class="field">
                <label>عدد النسخ</label>
                <div class="stepper">
                  <button type="button" class="stepper-btn" data-step-copies="-1" data-item-id="${item.id}">−</button>
                  <input type="number" min="1" max="200" value="${o.copies}" data-field="copies" data-item-id="${item.id}" />
                  <button type="button" class="stepper-btn" data-step-copies="1" data-item-id="${item.id}">+</button>
                </div>
              </div>

              <div class="field">
                <label>مقاس الورق</label>
                <select data-field="paperSize" data-item-id="${item.id}">
                  <option value="A4" ${o.paperSize === 'A4' ? 'selected' : ''}>A4 (عادي)</option>
                  <option value="A3" ${o.paperSize === 'A3' ? 'selected' : ''}>A3 (كبير)</option>
                  <option value="A5" ${o.paperSize === 'A5' ? 'selected' : ''}>A5 (صغير)</option>
                </select>
              </div>
            </div>

            <div class="grid-2">
              <div class="field">
                <label>اللون</label>
                <div class="segmented">
                  <button type="button" class="seg-btn ${o.colorMode === 'bw' ? 'active' : ''}" data-seg-field="colorMode" data-seg-val="bw" data-item-id="${item.id}">أبيض وأسود</button>
                  <button type="button" class="seg-btn ${o.colorMode === 'color' ? 'active' : ''}" data-seg-field="colorMode" data-seg-val="color" data-item-id="${item.id}">ملون</button>
                </div>
              </div>

              <div class="field">
                <label>الأوجه</label>
                <div class="segmented">
                  <button type="button" class="seg-btn ${o.sides === 'single' ? 'active' : ''}" data-seg-field="sides" data-seg-val="single" data-item-id="${item.id}">وجه واحد</button>
                  <button type="button" class="seg-btn ${o.sides === 'double' ? 'active' : ''}" data-seg-field="sides" data-seg-val="double" data-item-id="${item.id}">وجهين</button>
                </div>
              </div>
            </div>

            <div class="grid-2">
              <div class="field">
                <label>نطاق الصفحات (اختياري)</label>
                <input type="text" maxlength="60" value="${escapeHtml(o.pageRange)}" placeholder="الكل، أو مثلاً: 1-12" data-field="pageRange" data-item-id="${item.id}" />
              </div>

              <div class="field">
                <label>ملاحظات (اختياري)</label>
                <input type="text" maxlength="300" value="${escapeHtml(o.notes)}" placeholder="تغليف سلك، تدبيس..." data-field="notes" data-item-id="${item.id}" />
              </div>
            </div>
          </div>
        </article>
      `;
    }).join('');
  }

  function markItemModified(item, shouldRerender = false) {
    const wasFirstNull = firstModifiedId === null;
    item.modified = true;
    if (firstModifiedId === null) firstModifiedId = item.id;
    if (shouldRerender || (wasFirstNull && selectedItems.length > 1)) {
      renderPerFileSettings();
    }
  }

  function removeSelectedItem(id) {
    selectedItems = selectedItems.filter((item) => item.id !== id);
    updateStep1UI();
    if (currentStep === 2) {
      if (selectedItems.length === 0) {
        setStep(1);
      } else {
        renderStep2();
      }
    }
  }

  function renderStudentStatus(data) {
    if (!data) return;

    els.studentShortCode.textContent = data.shortCode || studentId.replace(/^stu_/i, '').slice(-6).toUpperCase();
    els.shopQueueCount.textContent = `${data.totalActiveInShop || 0} طلبات نشطة في المكتب`;

    if (data.activeCount > 0) {
      els.activeJobsBadge.textContent = data.activeCount;
      els.activeJobsBadge.classList.remove('hidden');
      els.activeOrderBanner.classList.remove('hidden');
      els.activeBannerTitle.textContent = `لديك ${data.activeCount} ${data.activeCount > 1 ? 'ملفات' : 'ملف'} في الطابور (الدور #${data.nextPosition})`;
      els.activeBannerSub.textContent = `الوقت المتوقع: ~${data.estimatedWaitMinutes} دقيقة`;
    } else {
      els.activeJobsBadge.classList.add('hidden');
      els.activeOrderBanner.classList.add('hidden');
    }

    if (!hasAutoSwitchedInitial) {
      hasAutoSwitchedInitial = true;
      if (data.activeCount > 0) {
        setStep(3);
      }
    }

    const hasDone = (data.jobs || []).some((j) => j.status === 'done');
    if (data.nextStatus === 'printing') {
      els.queueHero.className = 'hero-card printing';
      els.heroIllustration.innerHTML = ICONS.heroPrinting;
      els.heroTitle.textContent = 'ملفك قيد الطباعة الآن!';
      els.heroSub.textContent = 'توجه إلى مكتب الطباعة لاستلام أوراقك خلال لحظات.';
      els.heroPosition.textContent = `#${data.nextPosition}`;
      els.heroEta.textContent = `~${data.estimatedWaitMinutes} د`;
    } else if (data.nextStatus === 'pending') {
      els.queueHero.className = 'hero-card pending';
      els.heroIllustration.innerHTML = ICONS.heroPending;
      els.heroTitle.textContent = `في انتظار دورك (${data.activeCount} ${data.activeCount > 1 ? 'ملفات' : 'ملف'})`;
      els.heroSub.textContent = 'يتحدث الدور والوقت المتبقي تلقائياً فور تقدم الطابور.';
      els.heroPosition.textContent = `#${data.nextPosition}`;
      els.heroEta.textContent = `~${data.estimatedWaitMinutes} دقيقة`;
    } else if (hasDone) {
      els.queueHero.className = 'hero-card done';
      els.heroIllustration.innerHTML = ICONS.heroDone;
      els.heroTitle.textContent = 'أوراقك جاهزة للاستلام!';
      els.heroSub.textContent = 'تفضل باستلام ملفاتك من مكتب الطباعة أو ارفع ملفات جديدة.';
      els.heroPosition.textContent = 'جاهز';
      els.heroEta.textContent = 'الآن';
    } else {
      els.queueHero.className = 'hero-card idle';
      els.heroIllustration.innerHTML = ICONS.heroIdle;
      els.heroTitle.textContent = 'لا توجد طلبات حالياً';
      els.heroSub.textContent = 'اختر ملفاتك من الخطوة الأولى ليتم إدراجها فوراً في الطابور.';
      els.heroPosition.textContent = '-';
      els.heroEta.textContent = '-';
    }

    const jobs = data.jobs || [];
    if (jobs.length === 0) {
      els.jobsList.innerHTML = `
        <div class="empty-jobs">
          ${ICONS.heroIdle}
          <span>لم تقم برفع أي ملفات بعد.</span>
        </div>
      `;
      return;
    }

    els.jobsList.innerHTML = jobs.map((job) => {
      const o = job.options || {};
      const vis = getStatusVisual(job.status);
      const specs = [
        `${o.copies || 1} نسخة`,
        o.colorMode === 'color' ? 'ملون' : 'أبيض وأسود',
        o.sides === 'double' ? 'وجهين' : 'وجه واحد',
        o.paperSize || 'A4'
      ];
      if (o.pageRange) specs.push(`صفحات: ${o.pageRange}`);

      let footerText = vis.label;
      if (job.status === 'pending' && job.queuePosition) {
        footerText = `الدور #${job.queuePosition} • متبقي ~${job.estimatedWaitMinutes} دقيقة`;
      } else if (job.status === 'printing') {
        footerText = 'يتم الطباعة الآن في المكتب...';
      } else if (job.status === 'done') {
        footerText = 'جاهز للاستلام من مكتب الطباعة';
      }

      const cancelBtn = job.status === 'pending'
        ? `<button type="button" class="btn-cancel" data-cancel-id="${escapeHtml(job.jobId)}">${ICONS.trash}<span>إلغاء</span></button>`
        : '';

      return `
        <article class="job-item status-${escapeHtml(job.status)}">
          <div class="job-head">
            <div class="job-title-wrap">
              <div class="job-status-icon ${escapeHtml(job.status)}">${vis.icon}</div>
              <div style="min-width:0">
                <span class="job-name">${escapeHtml(job.originalName)}</span>
                <span class="job-sub-size">${formatSize(job.size)}</span>
              </div>
            </div>
            <span class="badge badge-${escapeHtml(job.status)}">${vis.label}</span>
          </div>

          ${buildJobTrackerHtml(job.status)}

          <div class="job-specs">
            ${specs.map((s) => `<span class="job-spec-pill">${escapeHtml(s)}</span>`).join('')}
          </div>

          ${o.notes ? `<div class="job-notes-line">ملاحظة: ${escapeHtml(o.notes)}</div>` : ''}

          <div class="job-footer">
            <span>${escapeHtml(footerText)}</span>
            ${cancelBtn}
          </div>
        </article>
      `;
    }).join('');
  }

  async function loadShopInfo() {
    try {
      const res = await fetch('/api/info', { cache: 'no-store' });
      if (!res.ok) return;
      const info = await res.json();
      els.shopName.textContent = info.shopName || 'مكتب الطباعة السريع';
      document.title = info.shopName || 'إرسال ملفات الطباعة';
      maxFileSizeMB = info.maxFileSizeMB || 100;
      els.maxSizeHint.textContent = `الحد الأقصى لكل ملف: ${maxFileSizeMB} ميجابايت`;
    } catch (_) {}
  }

  async function loadStudentStatus() {
    try {
      const res = await fetch(`/api/student/${encodeURIComponent(studentId)}`, { cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json();
      renderStudentStatus(data);
      els.connStatus.textContent = 'متصل محلياً بالشبكة';
    } catch (_) {
      els.connStatus.textContent = 'انقطع الاتصال — جاري المحاولة...';
    }
  }

  function connectSse() {
    if (eventSource) {
      try { eventSource.close(); } catch (_) {}
    }
    if (typeof EventSource === 'undefined') return;

    eventSource = new EventSource('/api/events');
    eventSource.addEventListener('queue-updated', () => loadStudentStatus());
    eventSource.onerror = () => {
      els.connStatus.textContent = 'إعادة الاتصال بالشبكة المحلية...';
    };
    eventSource.onopen = () => {
      els.connStatus.textContent = 'متصل محلياً (تحديث فوري)';
    };
  }

  try {
    const savedName = localStorage.getItem(STORAGE_NAME_KEY);
    if (savedName) els.studentName.value = savedName;
  } catch (_) {}

  els.studentShortCode.textContent = studentId.replace(/^stu_/i, '').slice(-6).toUpperCase();
  els.heroIllustration.innerHTML = ICONS.heroIdle;

  els.studentName.addEventListener('change', () => {
    try { localStorage.setItem(STORAGE_NAME_KEY, els.studentName.value.trim()); } catch (_) {}
  });

  document.querySelectorAll('.step-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      const s = Number(btn.dataset.step);
      if (s === 2 && selectedItems.length === 0) return;
      setStep(s);
    });
  });

  els.goToStep3FromBanner.addEventListener('click', () => setStep(3));
  els.toStep2Btn.addEventListener('click', () => {
    isEditingSettings = false;
    setStep(2);
  });
  els.toggleEditSettingsBtn.addEventListener('click', () => {
    isEditingSettings = true;
    renderStep2();
  });
  els.collapseEditorBtn.addEventListener('click', () => {
    isEditingSettings = false;
    renderStep2();
  });
  els.backToStep1Btn.addEventListener('click', () => setStep(1));
  els.backStepBtn.addEventListener('click', () => setStep(1));
  els.newUploadBtn.addEventListener('click', () => {
    isEditingSettings = false;
    setStep(1);
  });

  els.fileInput.addEventListener('change', () => {
    hideAlerts();
    const picked = Array.from(els.fileInput.files || []);
    els.fileInput.value = '';
    if (picked.length === 0) return;

    const maxBytes = maxFileSizeMB * 1024 * 1024;
    for (const file of picked) {
      if (file.size > maxBytes) {
        showAlert(els.step1Alert, `الملف "${file.name}" أكبر من الحد المسموح (${maxFileSizeMB} ميجابايت).`, 'error');
        continue;
      }
      if (selectedItems.length >= 15) {
        showAlert(els.step1Alert, 'الحد الأقصى 15 ملفاً في الدفعة الواحدة.', 'error');
        break;
      }
      selectedItems.push({
        id: `f_${++fileCounter}`,
        file,
        modified: false,
        options: createDefaultOptions()
      });
    }
    updateStep1UI();
  });

  els.selectedFilesList.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-remove-id]');
    if (!btn) return;
    removeSelectedItem(btn.dataset.removeId);
  });

  els.perFileSettingsList.addEventListener('click', (e) => {
    const removeBtn = e.target.closest('button[data-remove-id]');
    if (removeBtn) {
      removeSelectedItem(removeBtn.dataset.removeId);
      return;
    }

    const applyAllBtn = e.target.closest('button[data-apply-all-from]');
    if (applyAllBtn) {
      const source = selectedItems.find((i) => i.id === applyAllBtn.dataset.applyAllFrom);
      if (!source) return;
      selectedItems.forEach((item) => {
        if (item.id !== source.id) {
          item.options = { ...source.options };
          item.modified = true;
        }
      });
      renderPerFileSettings();
      showToast('تم تطبيق الإعدادات على جميع الملفات');
      return;
    }

    const stepBtn = e.target.closest('button[data-step-copies]');
    if (stepBtn) {
      const item = selectedItems.find((i) => i.id === stepBtn.dataset.itemId);
      if (!item) return;
      const delta = Number(stepBtn.dataset.stepCopies);
      item.options.copies = Math.min(200, Math.max(1, (Number(item.options.copies) || 1) + delta));
      markItemModified(item, true);
      return;
    }

    const segBtn = e.target.closest('button[data-seg-field]');
    if (segBtn) {
      const item = selectedItems.find((i) => i.id === segBtn.dataset.itemId);
      if (!item) return;
      item.options[segBtn.dataset.segField] = segBtn.dataset.segVal;
      markItemModified(item, true);
    }
  });

  els.perFileSettingsList.addEventListener('input', (e) => {
    const target = e.target;
    const field = target.dataset.field;
    const itemId = target.dataset.itemId;
    if (!field || !itemId) return;
    const item = selectedItems.find((i) => i.id === itemId);
    if (!item) return;

    if (field === 'copies') {
      item.options.copies = Math.min(200, Math.max(1, parseInt(target.value, 10) || 1));
    } else {
      item.options[field] = target.value;
    }

    const needShowApplyBar = firstModifiedId === null && selectedItems.length > 1;
    item.modified = true;
    if (firstModifiedId === null) firstModifiedId = item.id;
    if (needShowApplyBar) {
      const card = target.closest('.file-config-card');
      const body = card && card.querySelector('.file-config-body');
      if (body && !body.querySelector('.apply-all-bar')) {
        card.classList.add('modified');
        const bar = document.createElement('div');
        bar.className = 'apply-all-bar';
        bar.innerHTML = `
          <span>تم تعديل إعدادات هذا الملف</span>
          <button type="button" class="btn-apply-all" data-apply-all-from="${item.id}">
            ${ICONS.copyAll}
            <span>تطبيق على جميع الملفات</span>
          </button>
        `;
        body.prepend(bar);
      }
    }
  });

  els.perFileSettingsList.addEventListener('change', (e) => {
    const target = e.target;
    if (target.tagName === 'SELECT' && target.dataset.field && target.dataset.itemId) {
      const item = selectedItems.find((i) => i.id === target.dataset.itemId);
      if (!item) return;
      item.options[target.dataset.field] = target.value;
      markItemModified(item, true);
    }
  });

  els.submitBtn.addEventListener('click', () => {
    hideAlerts();
    if (selectedItems.length === 0) {
      setStep(1);
      return;
    }

    const formData = new FormData();
    formData.append('studentId', studentId);
    formData.append('studentName', els.studentName.value.trim());
    formData.append('fileOptions', JSON.stringify(selectedItems.map((i) => i.options)));
    selectedItems.forEach((item) => formData.append('files', item.file));

    try { localStorage.setItem(STORAGE_NAME_KEY, els.studentName.value.trim()); } catch (_) {}

    els.submitBtn.disabled = true;
    els.backStepBtn.disabled = true;
    els.progressWrap.classList.remove('hidden');
    els.progressFill.style.width = '0%';
    els.progressText.textContent = 'جاري الرفع 0%';

    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/upload', true);
    xhr.setRequestHeader('X-Student-Id', studentId);

    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable) {
        const pct = Math.round((ev.loaded / ev.total) * 100);
        els.progressFill.style.width = `${pct}%`;
        els.progressText.textContent = `جاري الرفع ${pct}%`;
      }
    };

    xhr.onload = () => {
      els.submitBtn.disabled = false;
      els.backStepBtn.disabled = false;
      els.progressWrap.classList.add('hidden');

      let json = {};
      try { json = JSON.parse(xhr.responseText || '{}'); } catch (_) {}

      if (xhr.status >= 200 && xhr.status < 300) {
        const count = json.uploadedCount || selectedItems.length;
        selectedItems = [];
        firstModifiedId = null;
        isEditingSettings = false;
        updateStep1UI();
        if (json.status) renderStudentStatus(json.status);
        setStep(3);
        showAlert(els.step3Alert, `تم استلام ${count} ${count > 1 ? 'ملفات' : 'ملف'} بنجاح وإدراجها في الطابور.`, 'success');
      } else {
        showAlert(els.step2Alert, json.error || 'حدث خطأ أثناء رفع الملفات.', 'error');
      }
    };

    xhr.onerror = () => {
      els.submitBtn.disabled = false;
      els.backStepBtn.disabled = false;
      els.progressWrap.classList.add('hidden');
      showAlert(els.step2Alert, 'تعذر الاتصال بالمكتب. تأكد أنك متصل بشبكة نقطة الاتصال (Hotspot).', 'error');
    };

    xhr.send(formData);
  });

  els.refreshBtn.addEventListener('click', () => {
    loadShopInfo();
    loadStudentStatus();
    showToast('تم تحديث الحالة');
  });

  els.jobsList.addEventListener('click', async (e) => {
    const btn = e.target.closest('button[data-cancel-id]');
    if (!btn) return;
    if (!confirm('هل تريد إلغاء هذا الطلب وحذف الملف؟')) return;
    const jobId = btn.dataset.cancelId;
    try {
      const res = await fetch(`/api/student/${encodeURIComponent(studentId)}/jobs/${encodeURIComponent(jobId)}`, {
        method: 'DELETE'
      });
      const json = await res.json();
      if (!res.ok) {
        showAlert(els.step3Alert, json.error || 'تعذر إلغاء الطلب', 'error');
      } else {
        loadStudentStatus();
        showToast('تم إلغاء الطلب');
      }
    } catch (_) {
      showAlert(els.step3Alert, 'تعذر الاتصال بالخادم المحلي', 'error');
    }
  });

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) loadStudentStatus();
  });

  loadShopInfo();
  loadStudentStatus();
  connectSse();
  setInterval(loadStudentStatus, 6000);
})();
