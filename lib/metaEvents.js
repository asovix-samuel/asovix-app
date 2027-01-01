// ── Meta events: what may be sent, and from where ──
//
// Pure rules with no browser or server dependency, so a future Conversions API
// sender can reuse them and both sides describe an event identically.
// Anything not listed here cannot reach Meta: no names, emails, CV text,
// answers, diagnosis results or order references.

export const META_PIXEL_ID = '1733295261734605';

// An allow-list: a new page sends nothing to Meta until it is added here.
// Intake, delivery, revision, /start (CV upload) and API routes are absent on purpose.
const MARKETING_PAGES = ['/', '/graduates', '/diagnosis', '/organisations', '/samuel-adu'];

// /success is a private confirmation page, so it may report a purchase and nothing else.
export function eventAllowedOn(pathname, eventName) {
  const path = String(pathname || '').replace(/(.)\/+$/, '$1');
  if (path === '/success') return eventName === 'Purchase';
  return MARKETING_PAGES.includes(path) && eventName !== 'Purchase';
}

// Meta records the page address. Only known campaign parameters may be in it;
// with anything else (an order token, an email address) nothing is sent.
const SAFE_PARAM = /^(utm_[a-z_]+|fbclid|gclid|gbraid|wbraid|msclkid|ttclid|src|ref|cancelled|campaign_id|adset_id|ad_id)$/i;
export function addressIsSafe(href) {
  try {
    const u = new URL(href);
    return [...u.searchParams].every(([k, v]) => SAFE_PARAM.test(k) && !v.includes('@'));
  } catch (e) {
    return false;
  }
}

const EVENTS = ['PageView', 'ViewContent', 'Lead', 'InitiateCheckout', 'Purchase'];
const text = (v) => String(v).slice(0, 80);

/** Pure: { name, params } ready to send, or null if the event must not be sent. */
export function buildMetaEvent(name, { productIds, contentName, value, currency } = {}) {
  if (!EVENTS.includes(name)) return null;
  if (name === 'PageView') return { name, params: {} };
  const params = {};
  if (contentName) params.content_name = text(contentName);
  if (Array.isArray(productIds) && productIds.length) {
    params.content_ids = productIds.map(text);
    params.content_type = 'product';
  }
  if (name === 'InitiateCheckout' || name === 'Purchase') {
    const amount = Number(value);
    if (!(amount > 0) || !currency) return null; // never report money we do not know
    params.value = amount;
    params.currency = String(currency).toUpperCase();
  }
  return { name, params };
}
