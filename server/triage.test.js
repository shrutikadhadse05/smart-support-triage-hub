const test = require('node:test');
const assert = require('node:assert');
const { parseTriage, triage } = require('./triage');
const { createApp } = require('./app');
const { createDb } = require('./db');

const good = { category: 'Billing', urgency: 'high', summary: 'Double charged.', suggested_reply: 'Sorry, we will refund you.' };

test('parseTriage accepts valid JSON and normalises case', () => {
  const r = parseTriage(JSON.stringify(good));
  assert.equal(r.category, 'Billing');
  assert.equal(r.urgency, 'High');
});

test('parseTriage handles ```json fences', () => {
  assert.equal(parseTriage('```json\n' + JSON.stringify(good) + '\n```').category, 'Billing');
});

test('parseTriage rejects malformed / invalid output', () => {
  assert.throws(() => parseTriage('not json at all'));
  assert.throws(() => parseTriage(JSON.stringify({ ...good, category: 'Weather' })));
  assert.throws(() => parseTriage(JSON.stringify({ ...good, urgency: 'Critical' })));
  assert.throws(() => parseTriage(JSON.stringify({ ...good, summary: '' })));
  assert.throws(() => parseTriage(''));
});

test('triage falls back on rate limit, timeout, malformed JSON and missing key', async () => {
  process.env.GROQ_API_KEY = 'test';
  const origErr = console.error; console.error = () => {};
  try {
    const rate = await triage('A', 'hello', { fetchImpl: async () => ({ status: 429, ok: false }) });
    assert.equal(rate.category, 'Needs Manual Review');
    assert.equal(rate.urgency, 'Medium');
    assert.equal(rate.triage_source, 'fallback');

    const timeout = await triage('A', 'hello', { fetchImpl: async () => { const e = new Error('t'); e.name = 'TimeoutError'; throw e; } });
    assert.equal(timeout.error_note, 'LLM timeout');

    const bad = await triage('A', 'hello', {
      fetchImpl: async () => ({ status: 200, ok: true, json: async () => ({ choices: [{ message: { content: 'oops {' } }] }) }),
    });
    assert.equal(bad.category, 'Needs Manual Review');

    delete process.env.GROQ_API_KEY;
    const nokey = await triage('A', 'hello');
    assert.equal(nokey.triage_source, 'fallback');
  } finally { console.error = origErr; }
});

test('API: create, list, filter, update, validation', async () => {
  delete process.env.DATABASE_URL;
  process.env.SQLITE_PATH = ':memory:';
  const db = await createDb();
  const app = createApp(db, { triage: async () => ({ ...good, category: 'Billing', urgency: 'High', triage_source: 'llm', error_note: null }) });
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  const j = (p, o) => fetch(base + p, { headers: { 'Content-Type': 'application/json' }, ...o });
  try {
    const bad = await j('/api/inquiries', { method: 'POST', body: JSON.stringify({ name: '', contact: 'x', message: 'hi' }) });
    assert.equal(bad.status, 400);

    const created = await j('/api/inquiries', { method: 'POST', body: JSON.stringify({ name: 'Asha', contact: 'asha@example.com', message: 'I was charged twice!' }) });
    assert.equal(created.status, 201);
    const row = await created.json();
    assert.equal(row.status, 'New');
    assert.equal(row.category, 'Billing');

    const upd = await j(`/api/inquiries/${row.id}`, { method: 'PATCH', body: JSON.stringify({ status: 'Resolved' }) });
    assert.equal((await upd.json()).status, 'Resolved');

    assert.equal((await (await j('/api/inquiries?status=New')).json()).length, 0);
    assert.equal((await (await j('/api/inquiries?status=Resolved')).json()).length, 1);
    assert.equal((await j('/api/inquiries/999', { method: 'PATCH', body: JSON.stringify({ status: 'Reviewed' }) })).status, 404);
    assert.equal((await j(`/api/inquiries/${row.id}`, { method: 'PATCH', body: JSON.stringify({ status: 'Nope' }) })).status, 400);
    assert.equal((await j('/api/inquiries', { method: 'POST', body: '{bad json' })).status, 400);
  } finally { server.close(); await db.close(); }
});
