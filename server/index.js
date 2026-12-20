require('dotenv').config();
const { createDb } = require('./db');
const { createApp } = require('./app');

(async () => {
  const db = await createDb();
  const app = createApp(db);
  const port = process.env.PORT || 3000;
  app.listen(port, () => {
    console.log(`Triage Hub running on port ${port} (db: ${db.kind}, llm key: ${process.env.GROQ_API_KEY ? 'set' : 'MISSING - fallback mode'})`);
  });
})().catch((e) => {
  console.error('Failed to start:', e);
  process.exit(1);
});
