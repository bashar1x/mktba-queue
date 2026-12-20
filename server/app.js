const express = require('express');
const multer = require('multer');
const path = require('path');
const crypto = require('crypto');
const { sanitizeStudentId } = require('./store');

const ALLOWED_EXTENSIONS = new Set([
  '.pdf',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.doc',
  '.docx',
  '.ppt',
  '.pptx',
  '.xls',
  '.xlsx',
  '.txt',
  '.rtf'
]);

function decodeFilename(rawName) {
  if (!rawName || typeof rawName !== 'string') return 'file';
  try {
    const decoded = Buffer.from(rawName, 'latin1').toString('utf8');
    if (!decoded.includes('\uFFFD')) {
      return decoded;
    }
  } catch (_) {}
  return rawName;
}

function makeSafeStoredFilename(originalName) {
  const ext = path.extname(originalName).toLowerCase().slice(0, 12);
  const base = path
    .basename(originalName, path.extname(originalName))
    .replace(/[^\u0600-\u06FFa-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40) || 'doc';
  const stamp = Date.now().toString(36);
  const rand = crypto.randomBytes(2).toString('hex');
  return `${stamp}_${rand}_${base}${ext}`;
}

function createExpressServer({ store, getSettings, uiStudentDir, onNewUpload }) {
  const app = express();
  const sseClients = new Set();

  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true }));

  app.use(express.static(uiStudentDir, { etag: false, maxAge: 0 }));

  function broadcastUpdate(eventName = 'queue-updated') {
    const payload = `event: ${eventName}\ndata: ${JSON.stringify({ ts: Date.now() })}\n\n`;
    for (const res of sseClients) {
      try {
        res.write(payload);
      } catch (_) {
        sseClients.delete(res);
      }
    }
  }

  app.get('/api/info', (req, res) => {
    const settings = getSettings();
    const snapshot = store.getQueueSnapshot(settings.avgMinutesPerJob);
    res.json({
      shopName: settings.shopName || 'مكتب الطباعة السريع',
      maxFileSizeMB: settings.maxFileSizeMB || 100,
      avgMinutesPerJob: settings.avgMinutesPerJob || 2,
      allowedExtensions: Array.from(ALLOWED_EXTENSIONS),
      totalActiveJobs: snapshot.stats.totalActiveJobs,
      estimatedTotalQueueMinutes: snapshot.stats.estimatedTotalQueueMinutes
    });
  });

  app.get('/api/events', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    res.write(`event: connected\ndata: ${JSON.stringify({ ok: true })}\n\n`);
    sseClients.add(res);

    const keepAlive = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch (_) {
        clearInterval(keepAlive);
        sseClients.delete(res);
      }
    }, 25000);

    req.on('close', () => {
      clearInterval(keepAlive);
      sseClients.delete(res);
    });
  });

  app.get('/api/student/:studentId', (req, res) => {
    const studentId = sanitizeStudentId(req.params.studentId);
    if (!studentId) {
      return res.status(400).json({ error: 'معرف الطالب غير صالح' });
    }
    const settings = getSettings();
    const status = store.getStudentStatus(studentId, settings.avgMinutesPerJob);
    res.json(status);
  });

  app.delete('/api/student/:studentId/jobs/:jobId', async (req, res) => {
    try {
      const studentId = sanitizeStudentId(req.params.studentId);
      const { jobId } = req.params;
      await store.deleteJob(jobId, {
        deleteFile: true,
        onlyIfPending: true,
        requireStudentId: studentId
      });
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: err.message || 'تعذر إلغاء الطلب' });
    }
  });

  app.post('/api/upload', (req, res) => {
    const settings = getSettings();
    const maxFileSizeMB = Math.max(1, Number(settings.maxFileSizeMB) || 100);
    const maxFileSizeBytes = maxFileSizeMB * 1024 * 1024;

    const storage = multer.diskStorage({
      destination: (reqObj, file, cb) => {
        try {
          const rawId = reqObj.headers['x-student-id'] || reqObj.body?.studentId;
          const { dir } = store.ensureStudentDirSync(rawId);
          cb(null, dir);
        } catch (err) {
          cb(err);
        }
      },
      filename: (reqObj, file, cb) => {
        const decoded = decodeFilename(file.originalname);
        file.decodedOriginalName = decoded;
        cb(null, makeSafeStoredFilename(decoded));
      }
    });

    const upload = multer({
      storage,
      limits: {
        fileSize: maxFileSizeBytes,
        files: 15
      },
      fileFilter: (reqObj, file, cb) => {
        const decoded = decodeFilename(file.originalname);
        const ext = path.extname(decoded).toLowerCase();
        if (!ALLOWED_EXTENSIONS.has(ext)) {
          return cb(new Error(`نوع الملف غير مدعوم (${ext || 'غير معروف'}). الأنواع المسموحة: PDF، الصور، ومستندات الأوفيس.`));
        }
        cb(null, true);
      }
    }).array('files', 15);

    upload(req, res, async (err) => {
      if (err) {
        if (err instanceof multer.MulterError) {
          if (err.code === 'LIMIT_FILE_SIZE') {
            return res.status(413).json({
              error: `حجم الملف يتجاوز الحد الأقصى المسموح (${maxFileSizeMB} ميجابايت).`
            });
          }
          if (err.code === 'LIMIT_FILE_COUNT') {
            return res.status(400).json({ error: 'يمكنك رفع 15 ملفاً كحد أقصى في الدفعة الواحدة.' });
          }
        }
        return res.status(400).json({ error: err.message || 'حدث خطأ أثناء رفع الملف.' });
      }

      try {
        const studentId = sanitizeStudentId(req.headers['x-student-id'] || req.body?.studentId);
        if (!studentId) {
          return res.status(400).json({ error: 'معرف الطالب مفقود. أعد تحميل الصفحة.' });
        }
        if (!req.files || req.files.length === 0) {
          return res.status(400).json({ error: 'الرجاء اختيار ملف واحد على الأقل للطباعة.' });
        }

        let parsedFileOptions = null;
        if (req.body?.fileOptions) {
          try {
            const parsed = JSON.parse(req.body.fileOptions);
            if (Array.isArray(parsed)) parsedFileOptions = parsed;
          } catch (_) {}
        }

        const createdJobs = await store.addJobs({
          studentId,
          studentName: req.body?.studentName,
          files: req.files,
          fileOptions: parsedFileOptions,
          options: {
            copies: req.body?.copies,
            colorMode: req.body?.colorMode,
            sides: req.body?.sides,
            paperSize: req.body?.paperSize,
            pageRange: req.body?.pageRange,
            notes: req.body?.notes
          }
        });

        if (typeof onNewUpload === 'function') {
          onNewUpload({
            studentId,
            studentName: req.body?.studentName || '',
            count: createdJobs.length
          });
        }

        const status = store.getStudentStatus(studentId, settings.avgMinutesPerJob);
        res.status(201).json({
          ok: true,
          uploadedCount: createdJobs.length,
          status
        });
      } catch (saveErr) {
        res.status(500).json({ error: saveErr.message || 'تعذر حفظ بيانات الطلب.' });
      }
    });
  });

  app.get('*', (req, res) => {
    res.sendFile(path.join(uiStudentDir, 'index.html'));
  });

  return {
    app,
    broadcastUpdate,
    closeSse: () => {
      for (const res of sseClients) {
        try {
          res.end();
        } catch (_) {}
      }
      sseClients.clear();
    }
  };
}

module.exports = {
  createExpressServer,
  ALLOWED_EXTENSIONS
};
