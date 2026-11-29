const assert = require('node:assert/strict');
const base = 'http://127.0.0.1:5002/api';
const emulator = 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1';
const password = 'EmulatorQA2026!';
let checks = 0;
const request = async (url, method = 'GET', body, token) => {
  const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  return { status: res.status, body: await res.json() };
};
const check = (condition, name) => { assert.ok(condition, name); checks++; console.log(`PASS ${name}`); };
const identity = async (action, email, pass = password) => request(`${emulator}/accounts:${action}?key=demo-test-key`, 'POST', { email, password: pass, returnSecureToken: true });

(async () => {
  const suffix = Date.now();
  const email = `integration-${suffix}@example.com`;
  const first = await identity('signUp', email);
  check(first.status === 200, 'Firebase emulator signup'); const token = first.body.idToken;
  check((await identity('signUp', email)).status === 400, 'Firebase rejects duplicate account');
  check((await identity('signInWithPassword', email, 'wrong-password')).status === 400, 'Firebase rejects wrong password');
  const me = await request(`${base}/auth/me`, 'GET', null, token);
  check(me.status === 200 && me.body.user.email === email && !me.body.user.password, 'verified Firebase token provisions safe app profile');
  check((await request(`${base}/auth/me`)).status === 401, 'unauthenticated API access denied');
  check((await request(`${base}/auth/me`, 'GET', null, 'invalid-token')).status === 401, 'forged token denied');
  const note = await request(`${base}/notes`, 'POST', { title: `Private ${suffix}`, content: 'Hindi: नमस्ते', tags: ['qa'] }, token);
  check(note.status === 201, 'authenticated note saved');
  const searched = await request(`${base}/records/search?q=${suffix}`, 'GET', null, token);
  check(searched.status === 200 && searched.body.results.some((row) => row.title === `Private ${suffix}`), 'real global search finds saved note');
  const second = await identity('signUp', `isolated-${suffix}@example.com`); const otherToken = second.body.idToken;
  const otherNotes = await request(`${base}/notes`, 'GET', null, otherToken);
  check(otherNotes.status === 200 && !otherNotes.body.notes.length, 'second account cannot list first account notes');
  const otherSearch = await request(`${base}/records/search?q=${suffix}`, 'GET', null, otherToken);
  check(otherSearch.status === 200 && !otherSearch.body.results.length, 'search isolates account data');
  check((await request(`${base}/notes/${note.body.note._id}`, 'GET', null, otherToken)).status === 404, 'direct cross-account note access denied');
  const missingSchedule = await request(`${base}/reminders`, 'POST', { title: 'Missing schedule', enabled: true }, token);
  check(missingSchedule.status === 400, 'API rejects active reminder without date/time');
  const reminder = await request(`${base}/reminders`, 'POST', { title: 'Valid schedule', date: '2026-12-20', time: '10:30', enabled: true }, token);
  check(reminder.status === 201, 'API accepts valid reminder schedule');
  const invalidUpdate = await request(`${base}/reminders/${reminder.body.reminder._id}`, 'PUT', { date: '' }, token);
  check(invalidUpdate.status === 400, 'editing cannot erase an active reminder schedule');
  const calc = await request(`${base}/utilities/calculate`, 'POST', { expression: '1 / 0' }, token);
  check(calc.status === 400 && /divide by zero/.test(calc.body.message), 'calculator has useful divide-by-zero error');
  check((await request(`${base}/auth/login`, 'POST', { email, password })).status === 410, 'old password/JWT login endpoint retired');
  // Local fixture may already have been migrated in the browser. Either way,
  // its original password must lead to its original saved data.
  let legacy = await identity('signInWithPassword', 'legacy@example.com', 'LegacyQA2026!');
  if (legacy.status !== 200) {
    check((await request(`${base}/auth/migrate`, 'POST', { email: 'legacy@example.com', password: 'wrong-password' })).status === 401, 'legacy migration rejects wrong password');
    check((await request(`${base}/auth/migrate`, 'POST', { email: 'legacy@example.com', password: 'LegacyQA2026!' })).status === 200, 'legacy password migrates account');
    legacy = await identity('signInWithPassword', 'legacy@example.com', 'LegacyQA2026!');
  }
  check(legacy.status === 200, 'legacy account signs in through Firebase');
  const legacyNotes = await request(`${base}/notes`, 'GET', null, legacy.body.idToken);
  check(legacyNotes.body.notes.some((row) => row.title === 'Legacy note to preserve'), 'migration preserves existing notes');
  const logout = await request(`${base}/auth/logout`, 'POST');
  check(logout.status === 200, 'logout cleanup endpoint succeeds');
  console.log(`Integration checks passed: ${checks}`);
})().catch((error) => { console.error(error.message); process.exitCode = 1; });
