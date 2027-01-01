import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { harness, makeReq, makeRes } from './helpers.js';
import { handleDelivery } from '../../lib/delivery/api.js';
import {
  activate, clientRecord, composeFollowup, composeSummary, getClient, logUpdate, nextDue, pause, runFollowups,
  saveClient, scheduleSummary, setFollowupMailerForTests, verifyEmail,
} from '../../lib/delivery/followups.js';

let db, outbox, fail;
beforeEach(async () => {
  process.env.FOLLOWUP_SMTP_PASS = 'test';
  db = (await harness()).db; outbox = []; fail = null;
  setFollowupMailerForTests(async (m) => { if (fail) { const e = fail(m); if (e) throw e; } outbox.push(m); return { messageId: 'm1' }; });
});
afterEach(() => { setFollowupMailerForTests(null); delete process.env.CRON_SECRET; delete process.env.FOLLOWUP_SMTP_PASS; });

const D = '2027-01-08';
async function add(id, over = {}) {
  await saveClient(db, id, { name: `${id[0].toUpperCase()}${id.slice(1)} Test`, email: `${id}@example.com`, focus: `Focus of ${id}.`, next_due_on: D, ...over });
  await verifyEmail(db, id, 'test');
  await activate(db, id, '2027-01-01');
}

test('nobody is emailed until switched on, and an unverified address cannot be switched on', async () => {
  await saveClient(db, 'ann', { name: 'Ann Test', email: 'ann@example.com', focus: 'x', next_due_on: D });
  await runFollowups(db, { today: D });
  assert.equal(outbox.length, 0);
  await assert.rejects(activate(db, 'ann'), /not been verified/);
  await verifyEmail(db, 'ann', 'replied');
  await activate(db, 'ann', D);
  await saveClient(db, 'ann', { email: 'new@example.com' });
  assert.equal((await getClient(db, 'ann')).status, 'off', 'a changed address switches them off until verified');
});

test('one email per due date: repeated, simultaneous and late runs never duplicate', async () => {
  await add('ann');
  await Promise.all([runFollowups(db, { today: D }), runFollowups(db, { today: D })]);
  await runFollowups(db, { today: D });
  assert.equal(outbox.length, 1);
  assert.equal(outbox[0].from, 'samuel@asovix.com');
  assert.equal(outbox[0].replyTo, 'samuel@asovix.com');
  assert.equal((await getClient(db, 'ann')).next_due_on, '2027-01-15');
  await runFollowups(db, { today: '2027-01-14' });
  assert.equal(outbox.length, 1);
  await saveClient(db, 'ann', { next_due_on: '2027-01-09' });
  await runFollowups(db, { today: '2027-01-09' });
  assert.equal(outbox.length, 1, 'moving the date does not cause a second email days later');
  assert.equal(nextDue(D, 7, '2027-02-01'), '2027-02-05', 'missed weeks are skipped, not sent in a burst');
});

test('pause stops emails; a dated pause resumes itself', async () => {
  await add('ann');
  await pause(db, 'ann', '2027-01-20');
  await runFollowups(db, { today: D });
  await runFollowups(db, { today: '2027-01-19' });
  assert.equal(outbox.length, 0);
  await runFollowups(db, { today: '2027-01-22' });
  assert.equal(outbox.length, 1);
  await pause(db, 'ann');
  await runFollowups(db, { today: '2027-03-30' });
  assert.equal(outbox.length, 1, 'an open-ended pause stays paused');
});

test('clients are separate: each email and record holds only that client; private obstacles are not emailed', async () => {
  await add('ann'); await add('bob');
  await logUpdate(db, 'ann', { source: 'whatsapp', applications: 7, responses: 1, obstacles: 'SECRET-ANN', on: '2027-01-02' });
  await logUpdate(db, 'bob', { source: 'email', applications: 3, on: '2027-01-02' });
  await runFollowups(db, { today: D });
  const [a, b] = ['ann', 'bob'].map((x) => outbox.find((m) => m.to === `${x}@example.com`));
  assert.match(a.text, /7 applications, 1 employer reply/);
  assert.match(b.text, /3 applications/);
  assert.ok(!/bob/i.test(a.subject + a.text) && !/ann/i.test(b.subject + b.text));
  assert.ok(!a.text.includes('SECRET-ANN'));
  assert.ok(!JSON.stringify(await clientRecord(db, 'bob')).includes('SECRET-ANN'));
  await assert.rejects(saveClient(db, 'cat', { name: 'Cat', email: 'ANN@example.com' }), undefined, 'two clients cannot share an address');
});

test('a refused email is retried next day; an unclear one is never resent; others still go out', async () => {
  await add('ann'); await add('bob');
  fail = (m) => (m.to.startsWith('ann') ? Object.assign(new Error('rejected'), { responseCode: 451 }) : null);
  assert.deepEqual(await runFollowups(db, { today: D }), { sent: 1, problems: 1, summary: false });
  fail = null;
  await runFollowups(db, { today: '2027-01-09' });
  assert.equal(outbox.filter((m) => m.to.startsWith('ann')).length, 1);
  await add('cat');
  fail = () => new Error('connection dropped');
  await runFollowups(db, { today: D });
  fail = null;
  await runFollowups(db, { today: '2027-01-09' });
  assert.equal(outbox.filter((m) => m.to.startsWith('cat')).length, 0);
  assert.match((await composeSummary(db, '2027-01-11')).text, /Cat Test: the 2027-01-08 email may not have arrived/);
});

test('if the database drops right after an email goes out, it is not sent again', async () => {
  await add('ann');
  const flaky = { ...db, query: (sql, p) => (/SET status = 'sent'/.test(sql) ? Promise.reject(Object.assign(new Error('db gone'), { code: 'ECONNREFUSED' })) : db.query(sql, p)) };
  await runFollowups(flaky, { today: D });
  await runFollowups(db, { today: '2027-01-09' });
  assert.equal(outbox.length, 1);
});

test('without the sender password, or if it is refused, check-ins go from the usual address and replies still reach Samuel', async () => {
  await add('ann'); await add('bob', { next_due_on: '2027-01-09' });
  delete process.env.FOLLOWUP_SMTP_PASS;
  assert.equal((await runFollowups(db, { today: D })).sent, 1);
  process.env.FOLLOWUP_SMTP_PASS = 'wrong';
  fail = (m) => (m.from ? Object.assign(new Error('bad login'), { code: 'EAUTH', responseCode: 535 }) : null);
  assert.equal((await runFollowups(db, { today: '2027-01-09' })).sent, 1);
  await runFollowups(db, { today: '2027-01-09' });
  assert.equal(outbox.length, 2);
  for (const m of outbox) { assert.equal(m.from, undefined); assert.equal(m.replyTo, 'samuel@asovix.com'); }
});

test('updates add up, the same reply is not counted twice, and the summary shows what needs Samuel', async () => {
  await add('ann'); await add('bob');
  await runFollowups(db, { today: D });
  await logUpdate(db, 'ann', { source: 'email', applications: 5, responses: 2, interviews: 1, offers: 0, obstacles: 'No replies from recruiters', ref: 'msg-1', on: '2027-01-09' });
  assert.equal(await logUpdate(db, 'ann', { source: 'email', applications: 5, ref: 'msg-1', on: '2027-01-09' }), false);
  await logUpdate(db, 'ann', { source: 'whatsapp', applications: 4, on: '2027-01-10' });
  const r = await clientRecord(db, 'ann');
  assert.deepEqual(r.totals, { applications: 9, responses: 2, interviews: 1, offers: 0 });
  assert.equal(r.client.last_contact_on, '2027-01-10');
  await scheduleSummary(db, '2027-01-11');
  await runFollowups(db, { today: '2027-01-11' });
  await runFollowups(db, { today: '2027-01-11' });
  const s = outbox.filter((m) => /Weekly client summary/.test(m.subject));
  assert.equal(s.length, 1);
  assert.equal(s[0].to, 'samuel@asovix.com');
  assert.match(s[0].text, /9 applications, 2 employer replies, 1 interview, 0 offers/);
  assert.match(s[0].text, /Bob Test: no update recorded since/);
  assert.match(s[0].text, /No replies from recruiters/);
});

test('the daily website run sends follow-ups, and only with the secret', async () => {
  await add('ann', { next_due_on: '2027-01-01' });
  await saveClient(db, 'ann', { next_due_on: '2020-01-01' });
  process.env.CRON_SECRET = 's3cret';
  const call = async (auth) => { const res = makeRes(); await handleDelivery(makeReq({ path: ['cron', 'reminders'], headers: auth ? { authorization: auth } : {} }), res); return res; };
  assert.equal((await call()).statusCode, 401);
  assert.equal(outbox.length, 0);
  const ok = await call('Bearer s3cret');
  assert.equal(ok.statusCode, 200);
  assert.equal(ok.body.followups.sent, 1);
  assert.match((await composeFollowup(db, 'ann')).text, /https:\/\/wa\.me\/353834284320/);
});

test('a finished client (no next date, switched off) is not chased in the summary', async () => {
  await saveClient(db, 'ann', { name: 'Ann Test', email: 'ann@example.com', next_due_on: D });
  assert.match((await composeSummary(db, D)).text, /still needs confirming/);
  await saveClient(db, 'ann', { next_due_on: null });
  assert.doesNotMatch((await composeSummary(db, D)).text, /still needs confirming/);
});
