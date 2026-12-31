// Weekly client follow-ups, from the command line. Nothing here sends email: the daily run on the website does that.
//   node --env-file=.env.local scripts/followups.mjs <command>
//     list                              everyone and whether they are on
//     show <id>                         one client's full record
//     save <id> --file=client.json      add a client or change fields (new clients start switched off)
//     verify <id> --how="..."           confirm their email address
//     on <id> | pause <id> [--until=2027-02-01]      ("on" also resumes)
//     log <id> --source=whatsapp --applications=5 --responses=1 --interviews=0 --offers=0 --obstacles="..." [--note=] [--on=] [--ref=]
//     preview <id> | summary            print the email without sending it
//     summary-date <2027-01-11>         when the next weekly summary goes to Samuel
import { readFileSync } from 'node:fs';
import { getDb } from '../lib/delivery/db.js';
import * as f from '../lib/delivery/followups.js';

const [cmd, id, ...rest] = process.argv.slice(2);
const opt = {};
for (const a of [id, ...rest]) { const m = /^--([\w-]+)=([\s\S]*)$/.exec(a || ''); if (m) opt[m[1]] = m[2]; }
const num = (k) => (opt[k] === undefined || opt[k] === '' ? undefined : Number(opt[k]));
const line = (c) => `${c.id.padEnd(14)} ${c.status.padEnd(7)} next ${c.next_due_on || '-'}  every ${c.frequency_days}d  last contact ${c.last_contact_on || '-'}  ${c.email} ${c.email_verified_at ? '(verified)' : '(NOT VERIFIED)'}`;
const print = (m) => console.log(`To: ${m.to}\nSubject: ${m.subject}\n\n${m.text}`);

if (!process.env.DATABASE_URL) { console.error('DATABASE_URL is missing. Run this with --env-file=.env.local'); process.exit(1); }
const db = await getDb();
try {
  if (cmd === 'list') (await f.listClients(db)).forEach((c) => console.log(line(c)));
  else if (cmd === 'show') console.log(JSON.stringify(await f.clientRecord(db, id), null, 2));
  else if (cmd === 'save') console.log(line(await f.saveClient(db, id, JSON.parse(readFileSync(opt.file, 'utf8')))));
  else if (cmd === 'verify') { await f.verifyEmail(db, id, opt.how); console.log('Verified.'); }
  else if (cmd === 'on') console.log('On. Next email:', await f.activate(db, id));
  else if (cmd === 'pause') { await f.pause(db, id, opt.until || null); console.log('Paused.'); }
  else if (cmd === 'log') console.log(await f.logUpdate(db, id, { ...opt, applications: num('applications'), responses: num('responses'), interviews: num('interviews'), offers: num('offers') }) ? 'Recorded.' : 'Already recorded, nothing changed.');
  else if (cmd === 'preview') print(await f.composeFollowup(db, id));
  else if (cmd === 'summary') print(await f.composeSummary(db));
  else if (cmd === 'summary-date') { await f.scheduleSummary(db, id); console.log('Next summary:', id); }
  else { console.error('Unknown command. See the top of scripts/followups.mjs.'); process.exitCode = 1; }
} catch (e) { console.error(e.message); process.exitCode = 1; } finally { await db.close(); }
