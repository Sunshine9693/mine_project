// Disposable local QA database. Never reuse production accounts or a cloud URI.
const { MongoMemoryServer } = require('mongodb-memory-server');
(async () => {
  const database = await MongoMemoryServer.create();
  process.env.NODE_ENV = 'development';
  process.env.MONGO_URI = database.getUri();
  process.env.FIREBASE_PROJECT_ID = 'demo-aura-qa';
  process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099';
  process.env.CLIENT_URL = 'http://localhost:5173';
  const mongoose = require('mongoose');
  const app = require('../server');
  await mongoose.connection.asPromise();
  const bcrypt = require('bcrypt');
  const User = require('../models/User');
  const Note = require('../models/Note');
  const legacy = await User.create({ name: 'Legacy QA', email: 'legacy@example.com', password: await bcrypt.hash('LegacyQA2026!', 10) });
  await Note.create({ userId: legacy._id, title: 'Legacy note to preserve', content: 'Existing account data.' });
  const server = app.listen(5002, '127.0.0.1', () => console.log('Disposable QA API ready at http://127.0.0.1:5002'));
  const shutdown = async () => { server.close(); await mongoose.disconnect(); await database.stop(); process.exit(0); };
  process.on('SIGINT', shutdown); process.on('SIGTERM', shutdown);
})().catch((error) => { console.error(error.message); process.exit(1); });
