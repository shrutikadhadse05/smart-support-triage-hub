const express = require('express');
const cors = require('cors');
const path = require('path');
const { triage: defaultTriage } = require('./triage');

const STATUSES = ['New', 'Reviewed', 'Resolved'];

function createApp(db, { triage = defaultTriage } = {}) {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '50kb' }));

  app.get('/api/health', (_req, res) => res.json({ ok: true, db: db.kind }));

  // validate, triage, save
  app.post('/api/inquiries', async (req, res, next) => {
    try {
      const clean = (v) => (typeof v === 'string' ? v.trim() : '');
      const name = clean(req.body?.name);
      const contact = clean(req.body?.contact);
      const message = clean(req.body?.message);
      const errors = {};
      if (!name || name.length > 100) errors.name = 'Name is required (max 100 chars)';
      const isEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact);
      const isPhone = /^\+?[\d\s\-()]{7,20}$/.test(contact);
      if (!isEmail && !isPhone) errors.contact = 'Enter a valid email or phone number';
      if (message.length < 5 || message.length > 2000) errors.message = 'Message must be 5-2000 characters';
      if (Object.keys(errors).length) return res.status(400).json({ error: 'Validation failed', fields: errors });

      const result = await triage(name, message);
      const saved = await db.insert({ name, contact, message, ...result });
      res.status(201).json(saved);
    } catch (e) { next(e); }
  });

  app.get('/api/inquiries', async (req, res, next) => {
    try {
      const { status } = req.query;
      if (status && !STATUSES.includes(status)) return res.status(400).json({ error: 'Invalid status filter' });
      res.json(await db.list(status));
    } catch (e) { next(e); }
  });

  app.patch('/api/inquiries/:id', async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      const { status } = req.body || {};
      if (!Number.isInteger(id) || id < 1) return res.status(400).json({ error: 'Invalid id' });
      if (!STATUSES.includes(status)) return res.status(400).json({ error: `status must be one of ${STATUSES.join(', ')}` });
      const row = await db.updateStatus(id, status);
      if (!row) return res.status(404).json({ error: 'Inquiry not found' });
      res.json(row);
    } catch (e) { next(e); }
  });

  app.use(express.static(path.join(__dirname, '..', 'public')));

  app.use((err, _req, res, _next) => {
    console.error(JSON.stringify({ level: 'error', event: 'unhandled', message: err.message }));
    res.status(err.type === 'entity.parse.failed' ? 400 : 500)
      .json({ error: err.type === 'entity.parse.failed' ? 'Invalid JSON body' : 'Internal server error' });
  });

  return app;
}

module.exports = { createApp, STATUSES };
