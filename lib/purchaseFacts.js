import { createHash } from 'node:crypto';

// Server only. The verified, non-personal facts about a paid order that the
// confirmation page may pass to analytics and advertising.

const REPORT_WINDOW_MS = 24 * 60 * 60 * 1000;

// The order reference opens the client's private intake page, so it is hashed before it
// can leave us. The same order always gives the same id: a future Conversions API call
// must send this exact value as event_id so Meta counts the sale once.
export const purchaseEventId = (orderId) =>
  `purchase_${createHash('sha256').update(`asovix:${orderId}`).digest('hex').slice(0, 32)}`;

/** `session` is a paid Stripe session or a PayPal order from toSession(). */
export function purchaseFacts(session, status, now = Date.now()) {
  const paidAt = session.created ? session.created * 1000 : 0;
  return {
    event_id: purchaseEventId(session.id),
    live: session.livemode === true,
    // A confirmation page reopened days later is not a new sale.
    reportable: status !== 'already' || (paidAt > 0 && now - paidAt < REPORT_WINDOW_MS),
  };
}
