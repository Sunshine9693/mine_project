const test = require('node:test');
const assert = require('node:assert/strict');
const { getFirebaseAuth } = require('./firebaseAuthService');

test('missing Firebase project fails closed with a configuration error', (t) => {
  const project = process.env.FIREBASE_PROJECT_ID;
  delete process.env.FIREBASE_PROJECT_ID;
  t.after(() => { if (project !== undefined) process.env.FIREBASE_PROJECT_ID = project; });
  assert.throws(() => getFirebaseAuth(), { status: 503 });
});
test('production refuses the insecure local authentication emulator', (t) => {
  const previous = { project: process.env.FIREBASE_PROJECT_ID, mode: process.env.NODE_ENV, emulator: process.env.FIREBASE_AUTH_EMULATOR_HOST };
  process.env.FIREBASE_PROJECT_ID = 'test-project'; process.env.NODE_ENV = 'production'; process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099';
  t.after(() => { for (const [key, value] of [['FIREBASE_PROJECT_ID', previous.project], ['NODE_ENV', previous.mode], ['FIREBASE_AUTH_EMULATOR_HOST', previous.emulator]]) { if (value === undefined) delete process.env[key]; else process.env[key] = value; } });
  assert.throws(() => getFirebaseAuth(), { status: 503 });
});
