const test = require('node:test');
const assert = require('node:assert/strict');
const { createProtect } = require('../middleware/authMiddleware');
const { resolveFirebaseUser } = require('./firebaseAuthService');
const { createMigrate } = require('../controllers/firebaseAuthController');

const response = () => ({ statusCode: 200, status(code) { this.statusCode = code; return this; }, json(payload) { this.payload = payload; return this; } });

test('rejects missing bearer tokens and legacy JWT cookies', async () => {
  const res = response(); let verified = false;
  await createProtect({ getAuth: () => { verified = true; } })({ headers: {}, cookies: { token: 'legacy' } }, res, () => assert.fail('must not authorize'));
  assert.equal(res.statusCode, 401); assert.equal(verified, false);
});

test('verifies revocation and maps Firebase UID to the existing MongoDB user id', async () => {
  const req = { headers: { authorization: 'Bearer signed-id-token' } }; let next = false;
  await createProtect({ getAuth: () => ({ verifyIdToken: async (token, revoked) => { assert.equal(token, 'signed-id-token'); assert.equal(revoked, true); return { uid: 'firebase-1' }; } }), resolveUser: async (claims) => { assert.equal(claims.uid, 'firebase-1'); return { _id: 'mongo-1' }; } })(req, response(), () => { next = true; });
  assert.equal(next, true); assert.deepEqual(req.user, { id: 'mongo-1', firebaseUid: 'firebase-1' });
});

for (const code of ['auth/id-token-expired', 'auth/id-token-revoked', 'auth/argument-error', 'auth/user-disabled']) {
  test(`rejects ${code}`, async () => {
    const res = response();
    await createProtect({ getAuth: () => ({ verifyIdToken: async () => { throw Object.assign(new Error('private verifier details'), { code }); } }) })({ headers: { authorization: 'Bearer bad' } }, res, () => assert.fail('must not authorize'));
    assert.equal(res.statusCode, 401); assert.doesNotMatch(res.payload.message, /private verifier/);
  });
}

test('never links a different Firebase UID to an existing account by matching email', async () => {
  const queries = [];
  const Users = { findOne: async (query) => { queries.push(query); return query.email ? { _id: 'victim' } : null; }, create: () => assert.fail('must not create or link') };
  await assert.rejects(resolveFirebaseUser({ uid: 'attacker', email: 'victim@example.com' }, Users), { status: 409 });
  assert.deepEqual(queries[0], { firebaseUid: 'attacker' });
});

test('provisions new Firebase users without storing a password', async () => {
  let created;
  const Users = { findOne: async () => null, create: async (value) => { created = value; return { _id: 'new-id', ...value }; } };
  const user = await resolveFirebaseUser({ uid: 'new', email: 'QA@EXAMPLE.COM', name: 'QA Tester' }, Users);
  assert.equal(user._id, 'new-id'); assert.equal(created.email, 'qa@example.com'); assert.equal(created.password, undefined);
});

test('simultaneous provisioning recovers the UID winner, never a different email owner', async () => {
  let calls = 0;
  const Users = { findOne: async () => ++calls === 3 ? { _id: 'winner' } : null, create: async () => { throw Object.assign(new Error(), { code: 11000 }); } };
  assert.equal((await resolveFirebaseUser({ uid: 'new', email: 'new@example.com' }, Users))._id, 'winner');
});

test('migration rejects a wrong legacy password without creating a Firebase user', async () => {
  let error;
  await createMigrate({ getAuth: () => ({ createUser: () => assert.fail('must not create') }), Users: { findOne: async () => ({ _id: 'old', password: 'hash' }) }, comparePassword: async () => false })({ body: { email: 'old@example.com', password: 'wrong-password' } }, response(), (err) => { error = err; });
  assert.equal(error.status, 401);
});

test('migration preserves MongoDB id and removes the legacy hash after binding Firebase', async () => {
  let update;
  const auth = { getUserByEmail: async () => { throw Object.assign(new Error(), { code: 'auth/user-not-found' }); }, createUser: async (user) => { assert.equal(user.uid, 'aura-legacy-old'); return user; } };
  const Users = { findOne: async () => ({ _id: 'old', name: 'Old User', password: 'hash' }), updateOne: async (...args) => { update = args; } };
  const res = response();
  await createMigrate({ getAuth: () => auth, Users, comparePassword: async () => true })({ body: { email: 'old@example.com', password: 'valid-password' } }, res, (err) => { throw err; });
  assert.equal(res.payload.success, true); assert.equal(update[0]._id, 'old'); assert.equal(update[1].$set.firebaseUid, 'aura-legacy-old'); assert.deepEqual(update[1].$unset, { password: '' });
});

test('migration refuses to overwrite another Firebase identity sharing the email', async () => {
  let error;
  await createMigrate({ getAuth: () => ({ getUserByEmail: async () => ({ uid: 'other' }), createUser: () => assert.fail('must not overwrite') }), Users: { findOne: async () => ({ _id: 'old', password: 'hash' }), updateOne: () => assert.fail('must not link') }, comparePassword: async () => true })({ body: { email: 'old@example.com', password: 'valid-password' } }, response(), (err) => { error = err; });
  assert.equal(error.status, 409);
});
