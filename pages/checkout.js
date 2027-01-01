import Stripe from 'stripe';
import { PRODUCTS, createCheckoutSession } from '../lib/checkout';
import { createPayPalOrder, paymentProvider } from '../lib/paypal';
import { parseLeadRef } from '../lib/leadRef';

// One-click checkout for links in emails:
//   /checkout?product=cv_positioning&dx=dx_abc123&cv=1
//   /checkout?product=cv_positioning&ref=L001   (payment link sent to an ad lead)
// Creates a Stripe session server-side and redirects straight to it.
//
// Nothing personal travels in the URL: `dx` is an opaque diagnosis reference
// and Stripe collects the email itself. Not indexable, and disallowed in
// robots.txt. Anything invalid falls back to the pricing section.
export async function getServerSideProps({ query, res }) {
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');

  const product = String(query.product || '');
  if (!PRODUCTS[product]) {
    return { redirect: { destination: '/#pricing', permanent: false } };
  }

  const ref = parseLeadRef(query.ref);
  const source = ref ? `lead_${ref}` : 'diagnosis_email';

  try {
    if (paymentProvider() === 'paypal') {
      const order = await createPayPalOrder({ product, diagnosisId: query.dx, cvOnFile: query.cv === '1', source });
      return { redirect: { destination: order.url, permanent: false } };
    }
    const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
    const session = await createCheckoutSession(stripe, {
      product,
      diagnosisId: query.dx,
      cvOnFile: query.cv === '1',
      source,
    });
    return { redirect: { destination: session.url, permanent: false } };
  } catch (err) {
    console.error('checkout link failed:', err);
    return { redirect: { destination: '/#pricing', permanent: false } };
  }
}

export default function Checkout() {
  return null;
}
