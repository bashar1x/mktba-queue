const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const crypto = require('crypto');

const VALID_STATUSES = new Set(['pending', 'printing', 'done', 'cancelled']);

function sanitizeStudentId(rawId) {
  if (!rawId || typeof rawId !== 'string') return '';
  return rawId.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
}

function getShortCode(studentId) {
  const clean = studentId.replace(/^stu_/i, '');
  return clean.slice(-6).toUpperCase() || studentId.slice(0, 6).toUpperCase();
}

function normalizePrintOptions(raw) {
  const opt = raw && typeof raw === 'object' ? raw : {};
  return {
    copies: Math.min(200, Math.max(1, parseInt(opt.copies, 10) || 1)),
    colorMode: opt.colorMode === 'bw' ? 'bw' : 'color',
    sides: opt.sides === 'single' ? 'single' : 'double',
    paperSize: ['A4', 'A3', 'A5'].includes(opt.paperSize) ? opt.paperSize : 'A4',
    pageRange: String(opt.pageRange || '').trim().slice(0, 60),
    notes: String(opt.notes || '').trim().slice(0, 300)
  };
}

function estimateJobMinutes(job, avgMinutesPerJob) {
  const base = Number(avgMinutesPerJob) > 0 ? Number(avgMinutesPerJob) : 2;
  const copies = Math.max(1, Number(job?.options?.copies) || 1);
  const multiplier = copies <= 1 ? 1 : 1 + Math.min(copies - 1, 10) * 0.25;
  return Math.max(1, Math.round(base * multiplier));
}

class QueueStore {
  constructor(baseDir, onChange) {
    this.baseDir = null;
    this.onChange = typeof onChange === 'function' ? onChange : () => {};
    this._writeChain = Promise.resolve();
    this.data = {
      version: 1,
      updatedAt: new Date().toISOString(),
      students: {},
      jobs: []
    };
    if (baseDir) {
      this.initSync(baseDir);
    }
  }

  get queueFilePath() {
    return path.join(this.baseDir, 'queue.json');
  }

  get studentsRootDir() {
    return path.join(this.baseDir, 'students');
  }

  initSync(baseDir) {
    this.baseDir = path.resolve(baseDir);
    fs.mkdirSync(this.studentsRootDir, { recursive: true });

    if (fs.existsSync(this.queueFilePath)) {
      try {
        const raw = fs.readFileSync(this.queueFilePath, 'utf8');
        const parsed = JSON.parse(raw);
        this.data = {
          version: 1,
          updatedAt: parsed.updatedAt || new Date().toISOString(),
          students: parsed.students && typeof parsed.students === 'object' ? parsed.students : {},
          jobs: Array.isArray(parsed.jobs) ? parsed.jobs : []
        };
      } catch (err) {
        const backupPath = `${this.queueFilePath}.corrupt.${Date.now()}.bak`;
        try {
          fs.copyFileSync(this.queueFilePath, backupPath);
        } catch (_) {}
        this.data = {
          version: 1,
          updatedAt: new Date().toISOString(),
          students: {},
          jobs: []
        };
        this._writeFileSyncAtomic();
      }
    } else {
      this.data = {
        version: 1,
        updatedAt: new Date().toISOString(),
        students: {},
        jobs: []
      };
      this._writeFileSyncAtomic();
    }
  }

  async setBaseDir(newBaseDir) {
    await this._writeChain;
    this.initSync(newBaseDir);
    await this.syncWithDisk();
    this._notify();
    return this.baseDir;
  }

  ensureStudentDirSync(rawStudentId) {
    const studentId = sanitizeStudentId(rawStudentId);
    if (!studentId) {
      throw new Error('معرف الطالب غير صالح');
    }
    const dir = path.join(this.studentsRootDir, studentId);
    fs.mkdirSync(dir, { recursive: true });
    return { studentId, dir };
  }

  getStudentDir(rawStudentId) {
    const studentId = sanitizeStudentId(rawStudentId);
    if (!studentId) return null;
    return path.join(this.studentsRootDir, studentId);
  }

  getJobAbsolutePath(job) {
    if (!job || !this.baseDir) return null;
    if (job.relativePath) {
      return path.resolve(this.baseDir, job.relativePath);
    }
    if (job.studentId && job.storedName) {
      return path.join(this.studentsRootDir, sanitizeStudentId(job.studentId), job.storedName);
    }
    return null;
  }

  _writeFileSyncAtomic() {
    this.data.updatedAt = new Date().toISOString();
    const tmpPath = `${this.queueFilePath}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(this.data, null, 2), 'utf8');
    fs.renameSync(tmpPath, this.queueFilePath);
  }

  async _persist() {
    this.data.updatedAt = new Date().toISOString();
    const payload = JSON.stringify(this.data, null, 2);
    const target = this.queueFilePath;
    const tmpPath = `${target}.${process.pid}.${Date.now()}.tmp`;

    this._writeChain = this._writeChain.then(async () => {
      await fsp.mkdir(this.baseDir, { recursive: true });
      await fsp.writeFile(tmpPath, payload, 'utf8');
      try {
        await fsp.rename(tmpPath, target);
      } catch (err) {
        await fsp.writeFile(target, payload, 'utf8');
        await fsp.unlink(tmpPath).catch(() => {});
      }
    }).catch((err) => {
      console.error('[QueueStore] Persist error:', err);
    });

    await this._writeChain;
  }

  _notify() {
    try {
      this.onChange();
    } catch (err) {
      console.error('[QueueStore] onChange callback error:', err);
    }
  }

  async addJobs({ studentId: rawStudentId, studentName, files, options, fileOptions }) {
    const studentId = sanitizeStudentId(rawStudentId);
    if (!studentId) {
      throw new Error('معرف الطالب مطلوب');
    }
    if (!Array.isArray(files) || files.length === 0) {
      throw new Error('لم يتم استلام أي ملفات');
    }

    const now = new Date().toISOString();
    const existingStudent = this.data.students[studentId];
    const cleanName = (studentName || '').trim().slice(0, 60);

    this.data.students[studentId] = {
      studentId,
      shortCode: getShortCode(studentId),
      name: cleanName || (existingStudent && existingStudent.name) || `طالب #${getShortCode(studentId)}`,
      createdAt: (existingStudent && existingStudent.createdAt) || now,
      lastSeenAt: now
    };

    const fallbackOptions = normalizePrintOptions(options);
    const perFileList = Array.isArray(fileOptions) ? fileOptions : [];

    const createdJobs = files.map((f, index) => {
      const jobId = `job_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`;
      const relativePath = path.relative(this.baseDir, f.path);
      const jobOptions = perFileList[index]
        ? normalizePrintOptions(perFileList[index])
        : { ...fallbackOptions };

      const job = {
        jobId,
        studentId,
        originalName: f.decodedOriginalName || f.originalname,
        storedName: f.filename,
        relativePath,
        size: f.size,
        mimeType: f.mimetype || 'application/octet-stream',
        options: jobOptions,
        status: 'pending',
        createdAt: now,
        updatedAt: now,
        startedAt: null,
        completedAt: null
      };
      this.data.jobs.push(job);
      return job;
    });

    await this._persist();
    this._notify();
    return createdJobs;
  }

  async updateJobStatus(jobId, newStatus) {
    if (!VALID_STATUSES.has(newStatus)) {
      throw new Error('حالة الطلب غير صالحة');
    }
    const job = this.data.jobs.find((j) => j.jobId === jobId);
    if (!job) {
      throw new Error('الطلب غير موجود');
    }

    const now = new Date().toISOString();
    job.status = newStatus;
    job.updatedAt = now;
    if (newStatus === 'printing' && !job.startedAt) {
      job.startedAt = now;
    }
    if (newStatus === 'done' || newStatus === 'cancelled') {
      job.completedAt = now;
    } else {
      job.completedAt = null;
    }

    await this._persist();
    this._notify();
    return job;
  }

  async deleteJob(jobId, { deleteFile = true, onlyIfPending = false, requireStudentId = null } = {}) {
    const idx = this.data.jobs.findIndex((j) => j.jobId === jobId);
    if (idx === -1) {
      throw new Error('الطلب غير موجود');
    }
    const job = this.data.jobs[idx];

    if (requireStudentId && job.studentId !== sanitizeStudentId(requireStudentId)) {
      throw new Error('غير مصرح بحذف هذا الطلب');
    }
    if (onlyIfPending && job.status !== 'pending') {
      throw new Error('لا يمكن إلغاء الطلب بعد بدء الطباعة أو اكتمالها');
    }

    const absPath = this.getJobAbsolutePath(job);
    this.data.jobs.splice(idx, 1);

    if (deleteFile && absPath) {
      await fsp.unlink(absPath).catch(() => {});
    }

    await this._persist();
    this._notify();
    return job;
  }

  async deleteStudent(rawStudentId, { deleteFiles = true } = {}) {
    const studentId = sanitizeStudentId(rawStudentId);
    if (!studentId) return;

    this.data.jobs = this.data.jobs.filter((j) => j.studentId !== studentId);
    delete this.data.students[studentId];

    if (deleteFiles) {
      const dir = this.getStudentDir(studentId);
      if (dir && fs.existsSync(dir)) {
        await fsp.rm(dir, { recursive: true, force: true }).catch(() => {});
      }
    }

    await this._persist();
    this._notify();
  }

  async clearCompleted({ deleteFiles = false } = {}) {
    const toRemove = this.data.jobs.filter((j) => j.status === 'done' || j.status === 'cancelled');
    if (deleteFiles) {
      for (const job of toRemove) {
        const absPath = this.getJobAbsolutePath(job);
        if (absPath) {
          await fsp.unlink(absPath).catch(() => {});
        }
      }
    }
    this.data.jobs = this.data.jobs.filter((j) => j.status !== 'done' && j.status !== 'cancelled');
    await this._persist();
    this._notify();
    return toRemove.length;
  }

  async syncWithDisk() {
    let changed = false;
    for (const job of this.data.jobs) {
      const absPath = this.getJobAbsolutePath(job);
      const exists = Boolean(absPath && fs.existsSync(absPath));
      if (job.fileExists !== exists) {
        job.fileExists = exists;
        changed = true;
      }
    }

    if (fs.existsSync(this.studentsRootDir)) {
      const entries = await fsp.readdir(this.studentsRootDir, { withFileTypes: true }).catch(() => []);
      for (const entry of entries) {
        if (!entry.isDirectory()) continue;
        const sid = sanitizeStudentId(entry.name);
        if (!sid) continue;
        if (!this.data.students[sid]) {
          this.data.students[sid] = {
            studentId: sid,
            shortCode: getShortCode(sid),
            name: `طالب #${getShortCode(sid)}`,
            createdAt: new Date().toISOString(),
            lastSeenAt: new Date().toISOString()
          };
          changed = true;
        }
      }
    }

    if (changed) {
      await this._persist();
      this._notify();
    }
    return this.getQueueSnapshot();
  }

  getQueueSnapshot(avgMinutesPerJob = 2) {
    const activeJobs = this.data.jobs
      .filter((j) => j.status === 'printing' || j.status === 'pending')
      .sort((a, b) => {
        if (a.status !== b.status) {
          return a.status === 'printing' ? -1 : 1;
        }
        return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
      });

    const queueMetaByJobId = new Map();
    let cumulativeMinutes = 0;

    activeJobs.forEach((job, index) => {
      const jobDuration = estimateJobMinutes(job, avgMinutesPerJob);
      const position = index + 1;
      const estimatedWaitMinutes = job.status === 'printing' ? Math.max(1, Math.ceil(jobDuration / 2)) : cumulativeMinutes + jobDuration;
      queueMetaByJobId.set(job.jobId, {
        queuePosition: position,
        estimatedWaitMinutes
      });
      cumulativeMinutes += job.status === 'printing' ? Math.max(1, Math.ceil(jobDuration / 2)) : jobDuration;
    });

    const enrichedJobs = this.data.jobs.map((job) => {
      const meta = queueMetaByJobId.get(job.jobId) || {
        queuePosition: null,
        estimatedWaitMinutes: 0
      };
      const student = this.data.students[job.studentId] || {
        studentId: job.studentId,
        shortCode: getShortCode(job.studentId),
        name: `طالب #${getShortCode(job.studentId)}`
      };
      const absPath = this.getJobAbsolutePath(job);
      return {
        ...job,
        studentName: student.name,
        studentShortCode: student.shortCode,
        filePath: absPath,
        fileExists: absPath ? fs.existsSync(absPath) : false,
        queuePosition: meta.queuePosition,
        estimatedWaitMinutes: meta.estimatedWaitMinutes
      };
    });

    const orderedQueue = enrichedJobs
      .filter((j) => j.status === 'printing' || j.status === 'pending')
      .sort((a, b) => (a.queuePosition || 9999) - (b.queuePosition || 9999));

    const completedJobs = enrichedJobs
      .filter((j) => j.status === 'done' || j.status === 'cancelled')
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());

    const studentsMapObj = new Map();
    for (const sid of Object.keys(this.data.students)) {
      const s = this.data.students[sid];
      studentsMapObj.set(sid, {
        studentId: sid,
        shortCode: s.shortCode || getShortCode(sid),
        name: s.name || `طالب #${getShortCode(sid)}`,
        createdAt: s.createdAt,
        lastSeenAt: s.lastSeenAt,
        folderPath: this.getStudentDir(sid),
        jobs: [],
        pendingCount: 0,
        printingCount: 0,
        doneCount: 0,
        totalCopies: 0,
        earliestPosition: null,
        earliestEtaMinutes: null
      });
    }

    for (const job of enrichedJobs) {
      if (!studentsMapObj.has(job.studentId)) {
        studentsMapObj.set(job.studentId, {
          studentId: job.studentId,
          shortCode: job.studentShortCode,
          name: job.studentName,
          createdAt: job.createdAt,
          lastSeenAt: job.updatedAt,
          folderPath: this.getStudentDir(job.studentId),
          jobs: [],
          pendingCount: 0,
          printingCount: 0,
          doneCount: 0,
          totalCopies: 0,
          earliestPosition: null,
          earliestEtaMinutes: null
        });
      }
      const group = studentsMapObj.get(job.studentId);
      group.jobs.push(job);
      if (job.status === 'pending') group.pendingCount += 1;
      if (job.status === 'printing') group.printingCount += 1;
      if (job.status === 'done') group.doneCount += 1;
      if (job.status !== 'cancelled') {
        group.totalCopies += Number(job.options?.copies) || 1;
      }
      if (job.queuePosition !== null) {
        if (group.earliestPosition === null || job.queuePosition < group.earliestPosition) {
          group.earliestPosition = job.queuePosition;
          group.earliestEtaMinutes = job.estimatedWaitMinutes;
        }
      }
    }

    const studentsMap = Array.from(studentsMapObj.values())
      .map((s) => ({
        ...s,
        jobs: s.jobs.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      }))
      .sort((a, b) => {
        const aActive = a.earliestPosition !== null;
        const bActive = b.earliestPosition !== null;
        if (aActive && bActive) return a.earliestPosition - b.earliestPosition;
        if (aActive) return -1;
        if (bActive) return 1;
        return new Date(b.lastSeenAt || 0).getTime() - new Date(a.lastSeenAt || 0).getTime();
      });

    const stats = {
      pending: enrichedJobs.filter((j) => j.status === 'pending').length,
      printing: enrichedJobs.filter((j) => j.status === 'printing').length,
      done: enrichedJobs.filter((j) => j.status === 'done').length,
      cancelled: enrichedJobs.filter((j) => j.status === 'cancelled').length,
      totalActiveJobs: orderedQueue.length,
      totalStudents: studentsMap.length,
      estimatedTotalQueueMinutes: cumulativeMinutes
    };

    return {
      baseDir: this.baseDir,
      updatedAt: this.data.updatedAt,
      stats,
      orderedQueue,
      completedJobs,
      studentsMap
    };
  }

  getStudentStatus(rawStudentId, avgMinutesPerJob = 2) {
    const studentId = sanitizeStudentId(rawStudentId);
    const snapshot = this.getQueueSnapshot(avgMinutesPerJob);
    const studentGroup = snapshot.studentsMap.find((s) => s.studentId === studentId);

    const jobs = studentGroup ? studentGroup.jobs : [];
    const activeJobs = jobs
      .filter((j) => j.status === 'printing' || j.status === 'pending')
      .sort((a, b) => (a.queuePosition || 9999) - (b.queuePosition || 9999));

    const nextActive = activeJobs[0] || null;

    return {
      studentId,
      shortCode: studentGroup ? studentGroup.shortCode : (studentId ? getShortCode(studentId) : ''),
      name: studentGroup ? studentGroup.name : '',
      nextPosition: nextActive ? nextActive.queuePosition : null,
      nextStatus: nextActive ? nextActive.status : null,
      estimatedWaitMinutes: nextActive ? nextActive.estimatedWaitMinutes : 0,
      activeCount: activeJobs.length,
      totalActiveInShop: snapshot.stats.totalActiveJobs,
      jobs: jobs.map((j) => ({
        jobId: j.jobId,
        originalName: j.originalName,
        size: j.size,
        options: j.options,
        status: j.status,
        queuePosition: j.queuePosition,
        estimatedWaitMinutes: j.estimatedWaitMinutes,
        createdAt: j.createdAt,
        updatedAt: j.updatedAt
      }))
    };
  }
}

module.exports = {
  QueueStore,
  sanitizeStudentId,
  getShortCode
};
