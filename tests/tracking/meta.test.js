import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseConsent } from '../../lib/consent.js';
import { addressIsSafe, buildMetaEvent, eventAllowedOn } from '../../lib/metaEvents.js';
import { purchaseEventId, purchaseFacts } from '../../lib/purchaseFacts.js';
import { isPrivatePage } from '../../lib/privatePages.js';
import { toSession } from '../../lib/paypal.js';

const DAY = 24 * 60 * 60 * 1000;

test('consent: an old analytics "yes" never becomes a marketing "yes"', () => {
  assert.deepEqual(parseConsent(null, 'granted'), { analytics: true, marketing: false, decided: false });
  assert.deepEqual(parseConsent(null, 'denied'), { analytics: false, marketing: false, decided: true });
  assert.deepEqual(parseConsent(null, null), { analytics: false, marketing: false, decided: false });
});

test('consent: expires, and damaged or future-dated records count as no', () => {
  const now = Date.now();
  const rec = (at, marketing = true) => JSON.stringify({ analytics: false, marketing, at });
  assert.equal(parseConsent(rec(now - DAY), null, now).marketing, true);
  assert.equal(parseConsent(rec(now - 181 * DAY), null, now).marketing, false);
  assert.equal(parseConsent(rec(now + DAY), null, now).marketing, false);
  assert.equal(parseConsent('not json', 'granted', now).marketing, false);
  assert.equal(parseConsent(rec(now, 'yes'), null, now).marketing, false);
});

test('pages: only public marketing pages report; private and unknown pages never do', () => {
  for (const p of ['/', '/graduates', '/diagnosis', '/organisations/']) assert.equal(eventAllowedOn(p, 'PageView'), true, p);
  for (const p of ['/intake', '/delivery', '/delivery/abc', '/start', '/checkout', '/revise', '/anything-new', '']) {
    for (const e of ['PageView', 'Lead', 'Purchase']) assert.equal(eventAllowedOn(p, e), false, p);
  }
  assert.equal(eventAllowedOn('/success', 'Purchase'), true);
  assert.equal(eventAllowedOn('/success', 'PageView'), false);
  assert.equal(eventAllowedOn('/', 'Purchase'), false);
});

test('address: order references and emails block sending; campaign tags do not', () => {
  assert.equal(addressIsSafe('https://www.asovix.com/graduates?src=meta_evidence&utm_source=fb&fbclid=x#price'), true);
  for (const q of ['token=5O190127TN364715T', 'session_id=cs_live_1', 'PayerID=AB', 'dx=dx_abc123', 'utm_source=a@b.com']) {
    assert.equal(addressIsSafe(`https://www.asovix.com/?${q}`), false, q);
  }
});

test('events: anything outside the allowed fields is dropped, and unknown money is never reported', () => {
  const e = buildMetaEvent('Purchase', { productIds: ['grad_cv'], value: 49, currency: 'eur', email: 'a@b.com', cvText: 'secret', orderId: 'X' });
  assert.deepEqual(e.params, { content_ids: ['grad_cv'], content_type: 'product', value: 49, currency: 'EUR' });
  assert.equal(buildMetaEvent('Purchase', { value: 0, currency: 'EUR' }), null);
  assert.equal(buildMetaEvent('Purchase', { currency: 'EUR' }), null);
  assert.equal(buildMetaEvent('Purchase', { value: 49 }), null);
  assert.equal(buildMetaEvent('SomethingElse', {}), null);
});

test('purchase facts: hashed stable id, real-sale flag, and no reporting of old orders', () => {
  const now = Date.now();
  const s = (over) => ({ id: '5O190127TN364715T', livemode: true, created: Math.floor(now / 1000) - 60, ...over });
  const f = purchaseFacts(s(), 'manual', now);
  assert.equal(f.event_id, purchaseEventId('5O190127TN364715T'));
  assert.ok(!JSON.stringify(f).includes('5O190127TN364715T'));
  assert.notEqual(f.event_id, purchaseEventId('5O190127TN364715U'));
  assert.equal(f.reportable, true);
  assert.equal(purchaseFacts(s(), 'already', now).reportable, true); // webhook got there first
  assert.equal(purchaseFacts(s({ created: Math.floor((now - 3 * DAY) / 1000) }), 'already', now).reportable, false);
  assert.equal(purchaseFacts(s({ created: null }), 'already', now).reportable, false);
  assert.equal(purchaseFacts(s({ livemode: false }), 'manual', now).live, false);
});

test('PayPal: capture time is carried through, and a missing one is null', () => {
  const order = (capture) => ({ id: 'A', status: 'COMPLETED', purchase_units: [{ payments: { captures: [capture] } }] });
  assert.equal(toSession(order({ create_time: '2026-12-28T10:00:00Z' })).created, Date.parse('2026-12-28T10:00:00Z') / 1000);
  assert.equal(toSession(order({})).created, null);
});

test('private pages: delivery, intake and revision never load analytics or the banner', () => {
  for (const p of ['/delivery', '/delivery/[[...slug]]', '/intake', '/revise']) assert.equal(isPrivatePage(p), true, p);
  for (const p of ['/', '/graduates', '/success', '/revised-cvs']) assert.equal(isPrivatePage(p), false, p);
});
