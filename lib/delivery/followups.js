// ── Weekly client follow-ups ──
//
// Runs inside the existing daily cron (/api/delivery/cron/reminders). Three tables, no screens:
//   followup_clients  one row per client: verified email, plan, frequency, last contact
//   followup_updates  what each client reported (applications, responses, interviews, offers, obstacles)
//   followup_emails   every send, keyed by client + due date, so the same email can never go out twice
//
// A client gets nothing until they are switched on, and they cannot be switched on without a verified address.
// Every client email is built from that client's own rows only. Obstacles and notes are for Samuel and are
// never quoted back in a client email. Managed with scripts/followups.mjs.
import { randomUUID } from 'node:crypto';
import { mailReady, sendDeliveryEmail } from './mail.js';

const FROM = () => process.env.FOLLOWUP_FROM || 'samuel@asovix.com';
const SUMMARY_TO = () => process.env.FOLLOWUP_SUMMARY_TO || 'samuel@asovix.com';
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const WHATSAPP = 'https://wa.me/353834284320'; // same number as the website
const COUNTS = ['applications', 'responses', 'interviews', 'offers'];
const MAX_ATTEMPTS = 3;

let mailer = sendDeliveryEmail;
let ready = mailReady;
/** Client emails go from FROM once its own mailbox password is set. Until then they go from the site's
 *  usual address (SMTP_USER). Replies go to FROM either way. */
const ownSender = () => (FROM() !== process.env.SMTP_USER && process.env.FOLLOWUP_SMTP_PASS ? FROM() : undefined);
/** Tests capture outgoing mail. Pass null to restore. */
export function setFollowupMailerForTests(fn) { mailer = fn || sendDeliveryEmail; ready = fn ? () => true : mailReady; }

export const dublinToday = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Dublin', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
export function addDays(day, n) {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
const between = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
/** The next date after `today` on the client's own rhythm, so a late run never causes a burst of catch-up emails. */
export function nextDue(due, every, today) {
  let d = addDays(due, every);
  while (d <= today) d = addDays(d, every);
  return d;
}

const FIELDS = `id, name, email, email_verified_at, email_verified_how, plan, focus, weekly_target, frequency_days, status,
  paused_until::text AS paused_until, next_due_on::text AS next_due_on, last_contact_on::text AS last_contact_on`;

export async function getClient(db, id) {
  const c = (await db.query(`SELECT ${FIELDS} FROM followup_clients WHERE id = $1`, [id]))[0];
  if (!c) throw new Error(`No client called "${id}".`);
  return c;
}
export const listClients = (db) => db.query(`SELECT ${FIELDS} FROM followup_clients ORDER BY name`);

/** Create a client, or change the given fields. New clients start switched off. A changed address must be verified again. */
export async function saveClient(db, id, f) {
  if (!/^[a-z0-9-]{2,40}$/.test(id || '')) throw new Error('Use a short id such as "baldwin".');
  if (f.email !== undefined && !EMAIL.test(f.email)) throw new Error('That email address does not look right.');
  if (f.frequency_days !== undefined && !(Number.isInteger(f.frequency_days) && f.frequency_days >= 2 && f.frequency_days <= 60)) throw new Error('Frequency must be 2 to 60 days.');
  for (const k of ['next_due_on', 'last_contact_on']) if (f[k] && !DAY.test(f[k])) throw new Error(`${k} must look like 2027-01-08.`);
  const had = (await db.query('SELECT email FROM followup_clients WHERE id = $1', [id]))[0];
  if (!had) {
    if (!f.name || !f.email) throw new Error('A new client needs a name and an email address.');
    await db.query('INSERT INTO followup_clients (id, name, email) VALUES ($1,$2,$3)', [id, f.name, f.email]);
  } else if (f.email !== undefined && f.email.toLowerCase() !== had.email.toLowerCase()) {
    await db.query("UPDATE followup_clients SET email_verified_at = NULL, email_verified_how = NULL, status = 'off' WHERE id = $1", [id]);
  }
  for (const k of ['name', 'email', 'plan', 'focus', 'weekly_target', 'frequency_days', 'next_due_on', 'last_contact_on']) {
    if (f[k] !== undefined) await db.query(`UPDATE followup_clients SET ${k} = $2, updated_at = now() WHERE id = $1`, [id, f[k]]);
  }
  return getClient(db, id);
}

export async function verifyEmail(db, id, how) {
  if (!String(how || '').trim()) throw new Error('Say how the address was verified.');
  await getClient(db, id);
  await db.query('UPDATE followup_clients SET email_verified_at = now(), email_verified_how = $2, updated_at = now() WHERE id = $1', [id, how]);
}

/** Switch on, or resume after a pause. A due date already in the past moves forward on the same rhythm. */
export async function activate(db, id, today = dublinToday()) {
  const c = await getClient(db, id);
  if (!c.email_verified_at) throw new Error(`${c.name}'s email address has not been verified, so follow-ups stay off.`);
  if (!c.focus.trim()) throw new Error(`${c.name} has no plan written yet, so follow-ups stay off.`);
  const due = !c.next_due_on ? addDays(today, c.frequency_days) : c.next_due_on < today ? nextDue(c.next_due_on, c.frequency_days, addDays(today, -1)) : c.next_due_on;
  await db.query("UPDATE followup_clients SET status = 'active', paused_until = NULL, next_due_on = $2, updated_at = now() WHERE id = $1", [id, due]);
  return due;
}

export async function pause(db, id, until = null) {
  if (until && !DAY.test(until)) throw new Error('The date must look like 2027-01-08.');
  const c = await getClient(db, id);
  if (c.status === 'off') throw new Error(`${c.name}'s follow-ups are not switched on.`);
  await db.query("UPDATE followup_clients SET status = 'paused', paused_until = $2, updated_at = now() WHERE id = $1", [id, until]);
}

/** Record what a client told Samuel. Counts are for the period since their last update, not running totals. */
export async function logUpdate(db, id, u) {
  await getClient(db, id);
  if (!['email', 'whatsapp', 'call', 'other'].includes(u.source)) throw new Error('Source must be email, whatsapp, call or other.');
  const on = u.on || dublinToday();
  if (!DAY.test(on)) throw new Error('The date must look like 2027-01-08.');
  const n = COUNTS.map((k) => {
    if (u[k] === undefined || u[k] === null) return null;
    if (!Number.isInteger(u[k]) || u[k] < 0) throw new Error(`${k} must be a whole number.`);
    return u[k];
  });
  if (n.every((x) => x === null) && !u.obstacles && !u.note) throw new Error('There is nothing to record.');
  // `ref` (for example an email's message id) stops the same reply being counted twice.
  const row = await db.query(`INSERT INTO followup_updates (id, client_id, reported_on, source, applications, responses, interviews, offers, obstacles, note, ref)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) ON CONFLICT (client_id, ref) DO NOTHING RETURNING id`,
  [randomUUID(), id, on, u.source, ...n, u.obstacles || null, u.note || null, u.ref || null]);
  if (!row.length) return false;
  await db.query('UPDATE followup_clients SET last_contact_on = GREATEST(last_contact_on, $2::date), updated_at = now() WHERE id = $1', [id, on]);
  return true;
}

const updatesFor = (db, id) => db.query(`SELECT reported_on::text AS reported_on, source, applications, responses, interviews, offers, obstacles, note
  FROM followup_updates WHERE client_id = $1 ORDER BY reported_on DESC, created_at DESC`, [id]);

export async function clientRecord(db, id) {
  const [client, updates, emails] = [await getClient(db, id), await updatesFor(db, id),
    await db.query("SELECT due_on::text AS due_on, sent_to, status, sent_at, error FROM followup_emails WHERE client_id = $1 ORDER BY due_on DESC", [id])];
  return { client, totals: totals(updates), updates, emails };
}
const totals = (ups) => Object.fromEntries(COUNTS.map((k) => [k, ups.reduce((s, u) => s + (u[k] || 0), 0)]));

const WORDS = { applications: ['application', 'applications'], responses: ['employer reply', 'employer replies'], interviews: ['interview', 'interviews'], offers: ['offer', 'offers'] };
const say = (u) => COUNTS.filter((k) => u[k] !== null && u[k] !== undefined).map((k) => `${u[k]} ${WORDS[k][u[k] === 1 ? 0 : 1]}`).join(', ');

export async function composeFollowup(db, id) {
  const c = await getClient(db, id);
  const last = (await updatesFor(db, id)).find((u) => say(u));
  const first = c.name.trim().split(/\s+/)[0];
  const parts = [
    `Hi ${first},`,
    'Just checking in on your job search.',
    c.focus.trim(),
    c.weekly_target.trim(),
    last ? `Last time you told me: ${say(last)}.` : '',
    'How did this week go? Just reply to this email. Rough numbers are fine:',
    '1. Applications sent\n2. Replies from employers\n3. Interviews\n4. Offers\n5. Anything getting in your way',
    `Easier on WhatsApp? Tap here to message me or send a voice note: ${WHATSAPP}`,
    "If it was a quiet week, tell me that too. And if you'd like a break from these emails, just say so.",
    'Samuel\nAsovix',
  ];
  return { to: c.email, subject: `${first}, how did your job search go this week?`, text: parts.filter(Boolean).join('\n\n') };
}

export async function composeSummary(db, today = dublinToday()) {
  const clients = await listClients(db);
  const attention = [];
  const blocks = [];
  for (const c of clients) {
    const ups = await updatesFor(db, c.id);
    const week = ups.filter((u) => u.reported_on > addDays(today, -7) && u.reported_on <= today);
    const t = totals(ups);
    const w = totals(week);
    const mail = (await db.query("SELECT due_on::text AS due_on, status FROM followup_emails WHERE client_id = $1 ORDER BY due_on DESC LIMIT 1", [c.id]))[0];
    const state = c.status === 'active' ? `on, next email ${c.next_due_on}` : c.status === 'paused' ? `paused${c.paused_until ? ` until ${c.paused_until}` : ''}` : 'not switched on';
    const lines = [c.name.toUpperCase(), `Follow-ups: ${state}`,
      week.length ? `This week: ${say(w)}` : 'This week: no update recorded',
      `Total so far: ${say(t)}`,
      `Last contact: ${c.last_contact_on ? `${c.last_contact_on} (${between(c.last_contact_on, today)} days ago)` : 'not recorded'}`];
    const stuck = week.map((u) => u.obstacles).filter(Boolean);
    if (stuck.length) lines.push(`Obstacles: ${stuck.join('; ')}`);
    blocks.push(lines.join('\n'));
    if (w.offers) attention.push(`${c.name}: reported an offer`);
    if (w.interviews) attention.push(`${c.name}: reported an interview, check whether they need prep`);
    if (stuck.length) attention.push(`${c.name}: is stuck on something (see below)`);
    if (c.status === 'active' && mail && mail.status === 'sent' && !ups.some((u) => u.reported_on >= mail.due_on)) attention.push(`${c.name}: no update recorded since the last check-in email`);
    if (mail && mail.status !== 'sent') attention.push(`${c.name}: the ${mail.due_on} email may not have arrived, check with them`);
    if (!c.email_verified_at && c.next_due_on) attention.push(`${c.name}: email address still needs confirming`);
  }
  const text = [`Client follow-ups, week to ${today}`,
    attention.length ? `NEEDS YOU\n${attention.map((a) => `- ${a}`).join('\n')}` : 'Nothing needs you this week.',
    ...blocks].join('\n\n');
  return { to: SUMMARY_TO(), subject: `Weekly client summary, ${today}${attention.length ? ` (${attention.length} to look at)` : ''}`, text };
}

export const scheduleSummary = (db, day) => {
  if (!DAY.test(day || '')) throw new Error('The date must look like 2027-01-08.');
  return db.query('INSERT INTO followup_settings (id, next_summary_on) VALUES (1, $1) ON CONFLICT (id) DO UPDATE SET next_summary_on = $1', [day]);
};

// The server definitely refused it, or was never reached: safe to try again tomorrow.
// Anything else (such as a dropped connection mid-send) may have been delivered, so it is never retried.
const notDelivered = (e) => !!e && ((e.responseCode >= 400 && e.responseCode < 600) || ['EAUTH', 'EDNS', 'ENOTFOUND', 'ECONNREFUSED', 'EENVELOPE'].includes(e.code));

/**
 * Send one email under a unique key. The key is claimed in the database BEFORE sending.
 * Returns 'sent' | 'retry' (try tomorrow) | 'stopped' (do not try again) | 'busy' (another run has it).
 */
async function sendOnce(db, { key, clientId, dueOn, compose, from, replyTo }) {
  const claimed = await db.query(`INSERT INTO followup_emails (key, client_id, due_on, status, attempts) VALUES ($1,$2,$3,'sending',1)
    ON CONFLICT (key) DO UPDATE SET status = 'sending', attempts = followup_emails.attempts + 1, claimed_at = now()
      WHERE followup_emails.status = 'failed' AND followup_emails.attempts < ${MAX_ATTEMPTS} RETURNING attempts`, [key, clientId, dueOn]);
  if (!claimed.length) {
    // Already handled. A claim left over from a crashed run is marked uncertain rather than sent again.
    await db.query("UPDATE followup_emails SET status = 'uncertain', error = 'The run stopped midway.' WHERE key = $1 AND status = 'sending' AND claimed_at < now() - interval '15 minutes'", [key]);
    const s = (await db.query('SELECT status FROM followup_emails WHERE key = $1', [key]))[0];
    return s && s.status === 'sending' ? 'busy' : 'stopped';
  }
  let msg;
  let r;
  try {
    msg = await compose();
    const mail = { ...msg, ...(replyTo ? { replyTo } : {}) };
    try {
      r = await mailer({ ...mail, ...(from ? { from } : {}) });
    } catch (e) {
      // A refused sign-in means nothing was sent, so the usual address can safely send it instead.
      if (!from || !e || e.code !== 'EAUTH') throw e;
      console.error('follow-up sender sign-in refused, using the usual address:', key);
      r = await mailer(mail);
    }
  } catch (e) {
    const retry = !msg || notDelivered(e);
    await db.query('UPDATE followup_emails SET status = $2, error = $3 WHERE key = $1', [key, retry ? 'failed' : 'uncertain', String((e && e.message) || e).slice(0, 300)]);
    console.error('follow-up email problem:', key, e && e.message);
    return retry && claimed[0].attempts < MAX_ATTEMPTS ? 'retry' : 'stopped';
  }
  // Kept outside the try: once an email has gone, a database problem must never look like a failed send.
  await db.query("UPDATE followup_emails SET status = 'sent', sent_to = $2, subject = $3, body = $4, message_id = $5, sent_at = now(), error = NULL WHERE key = $1", [key, msg.to, msg.subject, msg.text, (r && r.messageId) || null]);
  return 'sent';
}

/** The daily run. One client's problem never stops another's email. */
export async function runFollowups(db, { today = dublinToday() } = {}) {
  const out = { sent: 0, problems: 0, summary: false };
  if (!ready()) return { ...out, skipped: 'email is not set up' };
  for (const c of await db.query("SELECT id FROM followup_clients WHERE status = 'paused' AND paused_until <= $1", [today])) {
    try { await activate(db, c.id, today); } catch (e) { out.problems += 1; console.error('follow-up resume failed:', c.id, e && e.message); }
  }
  const due = await db.query(`SELECT ${FIELDS} FROM followup_clients c WHERE status = 'active' AND email_verified_at IS NOT NULL AND next_due_on <= $1
    AND NOT EXISTS (SELECT 1 FROM followup_emails e WHERE e.client_id = c.id AND e.status IN ('sent','uncertain') AND e.due_on <> c.next_due_on
      AND e.claimed_at > now() - make_interval(days => LEAST(4, c.frequency_days - 1))) ORDER BY next_due_on, name`, [today]);
  for (const c of due) {
    try {
      const r = await sendOnce(db, { key: `client:${c.id}:${c.next_due_on}`, clientId: c.id, dueOn: c.next_due_on, from: ownSender(), replyTo: FROM(), compose: () => composeFollowup(db, c.id) });
      if (r === 'sent') out.sent += 1; else if (r !== 'busy') out.problems += 1;
      if (r === 'sent' || r === 'stopped') {
        await db.query('UPDATE followup_clients SET next_due_on = $2, last_contact_on = CASE WHEN $4 THEN GREATEST(last_contact_on, $3::date) ELSE last_contact_on END, updated_at = now() WHERE id = $1',
          [c.id, nextDue(c.next_due_on, c.frequency_days, today), today, r === 'sent']);
      }
    } catch (e) { out.problems += 1; console.error('follow-up failed:', c.id, e && e.message); }
  }
  try {
    const s = (await db.query('SELECT next_summary_on::text AS day FROM followup_settings WHERE id = 1 AND next_summary_on <= $1', [today]))[0];
    if (s) {
      const r = await sendOnce(db, { key: `summary:${s.day}`, clientId: null, dueOn: s.day, compose: () => composeSummary(db, today) });
      out.summary = r === 'sent';
      if (r === 'sent' || r === 'stopped') await scheduleSummary(db, nextDue(s.day, 7, today));
    }
  } catch (e) { out.problems += 1; console.error('weekly summary failed:', e && e.message); }
  return out;
}
