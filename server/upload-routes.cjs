const express = require('express');
const core = require('../print-core.js');
const { idPattern } = require('./order-validation.cjs');
module.exports = function registerUploads(app, { db, bucket, inspectDocument = require('./document-inspection.cjs').inspectDocument }) {
  const fail = (status, message) => Object.assign(new Error(message), { httpStatus: status });
  app.post('/api/uploads/:orderId/:fileId', (req, res, next) => {
    if (!idPattern.test(req.params.orderId) || !idPattern.test(req.params.fileId)) return next(fail(400, 'Invalid upload identifier.'));
    const size = Number(req.get('x-file-size'));
    let name=req.query.name; // Older clients sent it in the URL.
    if(req.get('x-document-name')){
      try{name=decodeURIComponent(req.get('x-document-name'));}catch{return next(fail(400,'Check the filename.'));}
    }
    if (typeof name !== 'string' || name.length > 240 || !Number.isInteger(size)) return next(fail(400, 'Choose a PDF or PNG up to 25 MB.'));
    const formatError = core.shopFileError({ name, size });
    if (formatError) return next(fail(400, formatError));
    req.document = { name, size, path: `student-uploads/${req.student.uid}/${req.params.orderId}/${req.params.fileId}.${name.split('.').pop().toLowerCase()}` };
    next();
  }, express.raw({ type: 'application/octet-stream', limit: '25mb' }), async (req, res) => {
    const file = req.document;
    if (!Buffer.isBuffer(req.body) || req.body.length !== file.size) throw fail(400, 'Upload size does not match the document.');
    const session = db.collection('uploadSessions').doc(req.params.orderId);
    const quota = db.collection('uploadQuotas').doc(req.student.uid + '-' + new Date().toISOString().slice(0, 10));
    await db.runTransaction(async tx => {
      require('./shop-settings.cjs').requireOpen((await tx.get(db.collection('settings').doc('shop'))).data());
      const s = (await tx.get(session)).data();
      if (s && (s.uid !== req.student.uid || s.state !== 'open' || Date.now() - s.createdMs >= 24 * 3600000)) throw fail(409, 'This upload session is closed. Start a new order.');
      const files = s?.files || {};
      const isNewFile = !files[req.params.fileId];
      const allowance = (await tx.get(quota)).data() || { count: 0, bytes: 0 };
      const nextBytes = (allowance.bytes || 0) + (isNewFile ? file.size : 0);
      if (nextBytes > 100 * 1024 * 1024) throw fail(429, 'Your daily upload allowance is 100 MB. Contact the shop if you need more.');
      if (files[req.params.fileId] && ['name', 'size', 'path'].some(k => files[req.params.fileId][k] !== file[k])) throw fail(409, 'Document changed. Start a new order.');
      files[req.params.fileId] = file;
      if (Object.keys(files).length > 10 || Object.values(files).reduce((n, f) => n + f.size, 0) > 100 * 1024 * 1024) throw fail(400, 'An order allows 10 files and 100 MB total.');
      if (!s) {
        const count = allowance.count || 0;
        if (count >= 30) throw fail(429, 'Daily upload limit reached.');
      }
      tx.set(quota, { count: (allowance.count || 0) + (s ? 0 : 1), bytes: nextBytes });
      tx.set(session, { uid: req.student.uid, state: 'open', createdMs: s?.createdMs || Date.now(), files });
    });
    const pages = await inspectDocument(req.body, file.name);
    await bucket.upload(file.path, req.body);
    try {
    await db.runTransaction(async tx => {
      const latest = (await tx.get(session)).data();
      if (latest?.state !== 'open' || latest.uid !== req.student.uid) throw fail(409, 'Upload session closed. Refresh your order.');
      tx.set(session, { ...latest, files: { ...latest.files, [req.params.fileId]: { ...file, sha256: require('node:crypto').createHash('sha256').update(req.body).digest('hex'), pages, pageCountSource: pages === null ? 'manual' : 'automatic' } } });
    });
    } catch (error) {
      // Cleanup may finish while the storage upload is in flight. Do not orphan that object.
      const latest = (await session.get()).data();
      if (['deleting', 'deleted'].includes(latest?.state)) {
        try { await bucket.remove([file.path]); }
        catch { await db.runTransaction(async tx => { const current = (await tx.get(session)).data(); if (current && ['deleted', 'deleting'].includes(current.state)) tx.set(session, { ...current, state: 'deleting' }); }); }
      }
      throw error;
    }
    const current = (await session.get()).data();
    if (current.state !== 'open') { if (current.state === 'deleting' || current.state === 'deleted') await bucket.remove([file.path]); throw fail(409, 'Upload session closed. Refresh your order.'); }
    res.status(201).json({ path: file.path, pages, pageCountSource: pages === null ? 'manual' : 'automatic' });
  });
};
