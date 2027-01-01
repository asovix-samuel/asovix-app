// ── Meta Pixel (browser) ──
//
// Nothing is downloaded from Meta until the visitor accepts marketing cookies.
// Every event passes the same gate: right website, allowed page, consent, clean address.
//
// NEXT_PUBLIC_META_PIXEL (optional): 'off' disables it everywhere, 'test' also runs it
// outside asovix.com. Unset, it runs on the live website only.

import { deleteCookies, onConsentChange, readConsent } from './consent.js';
import { META_PIXEL_ID, addressIsSafe, buildMetaEvent, eventAllowedOn } from './metaEvents.js';

const MODE = process.env.NEXT_PUBLIC_META_PIXEL || '';
const LIVE_HOSTS = ['asovix.com', 'www.asovix.com'];
const SENT_KEY = 'asovix_meta_purchases';

let started = false;
let pageViewSent = false;
let viewed = new Set();
let waiting = []; // this page's events, held in memory while the banner is unanswered

const newId = () => (window.crypto && window.crypto.randomUUID
  ? window.crypto.randomUUID()
  : `${Date.now()}-${Math.random().toString(36).slice(2)}`);

function enabled() {
  if (typeof window === 'undefined' || MODE === 'off') return false;
  return MODE === 'test' || LIVE_HOSTS.includes(window.location.hostname);
}

// A referrer from our own site or PayPal could carry an order token.
function referrerIsSafe() {
  const r = document.referrer;
  if (!r) return true;
  try {
    const host = new URL(r).hostname;
    return host === window.location.hostname || /(^|\.)paypal\.com$/.test(host) ? addressIsSafe(r) : true;
  } catch (e) {
    return true;
  }
}

/* Meta's official base code, with two changes:
   - autoConfig off: otherwise the pixel reports button text and form details by itself,
     and on the diagnosis the buttons ARE the visitor's answers. Also keeps advanced matching off.
   - no <noscript> image: it would load without consent. */
function start() {
  if (started) return;
  started = true;
  if (!window.fbq) {
    /* eslint-disable */
    !function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?
    n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;
    n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;
    t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,
    document,'script','https://connect.facebook.net/en_US/fbevents.js');
    /* eslint-enable */
  }
  window.fbq.disablePushState = true; // page changes are reported below, once each
  window.fbq('set', 'autoConfig', false, META_PIXEL_ID);
  window.fbq('init', META_PIXEL_ID);
}

function deliver({ event, id }) {
  if (!addressIsSafe(window.location.href) || !referrerIsSafe()) return false;
  if (event.name === 'Purchase' && !claimPurchase(id)) return false;
  start();
  window.fbq('trackSingle', META_PIXEL_ID, event.name, event.params, { eventID: id });
  return true;
}

function send(name, facts, id) {
  try {
    if (!enabled() || !eventAllowedOn(window.location.pathname, name)) return false;
    const event = buildMetaEvent(name, facts);
    if (!event) return false;
    if (name !== 'PageView') metaPageView(); // keeps PageView first on every page
    const item = { event, id: id || newId() };
    const consent = readConsent();
    if (consent.marketing) return deliver(item);
    if (!consent.decided) waiting.push(item);
    return false;
  } catch (e) {
    return false; // tracking must never break the site or a payment
  }
}

// Remembers purchases already reported by this browser, so refreshing or reopening
// the confirmation page cannot report one twice.
function claimPurchase(id) {
  try {
    const seen = JSON.parse(window.localStorage.getItem(SENT_KEY) || '[]');
    if (seen.includes(id)) return false;
    window.localStorage.setItem(SENT_KEY, JSON.stringify([...seen, id].slice(-20)));
    return true;
  } catch (e) {
    return false; // cannot prove it is new
  }
}

export function metaPageView() {
  if (pageViewSent || typeof window === 'undefined' || !eventAllowedOn(window.location.pathname, 'PageView')) return;
  pageViewSent = true;
  send('PageView');
}

/** Call when a client-side page change starts. */
export function metaPageLeft() {
  pageViewSent = false;
  viewed = new Set();
  waiting = [];
}

export function metaViewContent(contentName, productIds) {
  if (viewed.has(contentName)) return;
  viewed.add(contentName);
  send('ViewContent', { contentName, productIds });
}

/** `form` names the form only. Never pass anything the visitor typed or chose. */
export const metaLead = (form) => send('Lead', { contentName: form });

/** Resolves once the request has had a moment to leave, as the browser is about to go to PayPal. */
export async function metaInitiateCheckout(productId, value) {
  if (send('InitiateCheckout', { productIds: [productId], value, currency: 'EUR' })) {
    await new Promise((r) => { setTimeout(r, 300); });
  }
}

/** Only with the `order` returned by /api/fulfill, which confirms payment with the provider first. */
export function metaPurchase(order) {
  if (!order || !order.event_id || !order.reportable) return;
  if (!order.live && MODE !== 'test') return; // sandbox payments are not sales
  send('Purchase', { productIds: [order.product], value: order.value, currency: order.currency }, order.event_id);
}

/** Starts listening for the visitor's choice. Returns a stop function. */
export function watchMarketingConsent() {
  return onConsentChange(({ marketing }) => {
    try {
      const held = waiting;
      waiting = [];
      if (marketing) {
        if (started) window.fbq('consent', 'grant');
        if (!enabled()) return;
        if (held.length) held.forEach(deliver);
        else { pageViewSent = false; metaPageView(); }
      } else {
        if (started) window.fbq('consent', 'revoke');
        deleteCookies((n) => n === '_fbp' || n === '_fbc');
        ['lastExternalReferrer', 'lastExternalReferrerTime'].forEach((k) => window.localStorage.removeItem(k));
      }
    } catch (e) { /* never break the page */ }
  });
}
