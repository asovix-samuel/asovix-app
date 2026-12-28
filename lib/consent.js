// ── Visitor consent: one record, two separate purposes ──
//
//   analytics  Google Analytics
//   marketing  Meta Pixel (advertising)
//
// Accepting one never implies the other. The old banner (asovix_consent_v1) only
// asked about analytics, so an old "granted" keeps analytics on but the visitor
// is asked again before any advertising tracking. An old "denied" stays a no to both.

export const CONSENT_KEY = 'asovix_consent_v2';
export const LEGACY_CONSENT_KEY = 'asovix_consent_v1';
const MAX_AGE_MS = 180 * 24 * 60 * 60 * 1000; // ask again after about six months

let memory = null; // used when the browser blocks storage
const listeners = new Set();

/** Pure: stored strings in, consent state out. `decided` false means the banner is shown. */
export function parseConsent(raw, legacy, now = Date.now()) {
  if (raw) {
    try {
      const v = JSON.parse(raw);
      const age = now - Number(v.at);
      if (age >= 0 && age < MAX_AGE_MS) {
        return { analytics: v.analytics === true, marketing: v.marketing === true, decided: true };
      }
    } catch (e) { /* unreadable: treat as never asked */ }
    return { analytics: false, marketing: false, decided: false };
  }
  if (legacy === 'denied') return { analytics: false, marketing: false, decided: true };
  return { analytics: legacy === 'granted', marketing: false, decided: false };
}

// Read from storage every time, so withdrawing in one tab takes effect in every open tab.
export function readConsent() {
  if (typeof window === 'undefined') return { analytics: false, marketing: false, decided: false };
  try {
    return parseConsent(window.localStorage.getItem(CONSENT_KEY), window.localStorage.getItem(LEGACY_CONSENT_KEY));
  } catch (e) {
    return memory || { analytics: false, marketing: false, decided: false };
  }
}

export function saveConsent({ analytics, marketing }) {
  const next = { analytics: analytics === true, marketing: marketing === true, decided: true };
  memory = next;
  try {
    window.localStorage.setItem(CONSENT_KEY, JSON.stringify({ analytics: next.analytics, marketing: next.marketing, at: Date.now() }));
  } catch (e) { /* remembered for this page only */ }
  listeners.forEach((fn) => fn(next));
}

export function onConsentChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

const OPEN_EVENT = 'asovix:cookie-settings';
export const openCookieSettings = () => window.dispatchEvent(new Event(OPEN_EVENT));
export function onOpenCookieSettings(fn) {
  window.addEventListener(OPEN_EVENT, fn);
  return () => window.removeEventListener(OPEN_EVENT, fn);
}

/** Removes first-party cookies on this host and its parent domains. */
export function deleteCookies(matches) {
  const names = document.cookie.split(';').map((c) => c.split('=')[0].trim()).filter((n) => n && matches(n));
  const parts = window.location.hostname.split('.');
  const domains = [''].concat(parts.map((_, i) => `; domain=.${parts.slice(i).join('.')}`));
  names.forEach((n) => domains.forEach((d) => { document.cookie = `${n}=; path=/; max-age=0${d}`; }));
}
