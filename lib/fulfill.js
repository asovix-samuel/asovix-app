import Anthropic from '@anthropic-ai/sdk';
import { generateDocxBuffers } from './docxGenerator';
import { sendCVsToClient, notifyOwner, notifyOwnerFailure, sendManualOrderConfirmation, notifyOwnerManualOrder } from './email';
import { parseLeadRef } from './leadRef';
import { ASOVIX_SYSTEM_PROMPT, ASOVIX_USER_PROMPT } from './prompts';

// Reassemble text that create-checkout.js chunked across metadata keys
export function unchunkMeta(meta, prefix) {
  const n = parseInt(meta[`${prefix}_n`] || '0', 10);
  let out = '';
  for (let i = 0; i < n; i++) out += meta[`${prefix}_${i}`] || '';
  return out;
}

/**
 * Fulfill a paid order: generate 3 CVs and email them.
 * Idempotent — uses the payment intent's metadata as a "already fulfilled"
 * flag so the success page and the webhook can never double-send.
 * Returns: 'done' | 'already' | 'failed'
 */
const PRODUCT_LABELS = {
  focused_cv: 'Focused CV',
  cv_positioning: 'CV Positioning',
  linkedin: 'LinkedIn Positioning',
  cover_letter: 'Cover Letter (add-on)',
  interview_prep: 'Interview Preparation',
  cv_linkedin: 'CV + LinkedIn',
  cv_linkedin_letter: 'CV + LinkedIn + Cover Letter',
  full_package: 'Full Career Positioning Package',
  grad_cv: 'Graduate CV Positioning',
  grad_package: 'Graduate Application Package',
  revision_fee: 'Additional Revision',
};

export async function fulfillOrder(stripe, session) {
  const meta = session.metadata || {};
  const product = meta.product || 'cv_positioning';
  const clientName = meta.clientName || session.customer_details?.name || 'Client';
  const clientEmail = meta.clientEmail || session.customer_email || session.customer_details?.email;

  if (!clientEmail) {
    console.error('fulfill: no client email on session', session.id);
    return 'failed';
  }

  // ── Idempotency claim ──
  const piId = typeof session.payment_intent === 'string'
    ? session.payment_intent
    : session.payment_intent?.id;

  if (piId) {
    const pi = await stripe.paymentIntents.retrieve(piId);
    if (pi.metadata && pi.metadata.asovix_fulfilled === 'true') {
      console.log('fulfill: already fulfilled', session.id);
      return 'already';
    }
  }

  // ── Manually-fulfilled packages: confirm + alert Samuel, no generation ──
  if (product !== 'instant') {
    const label = PRODUCT_LABELS[product] || product;
    try {
      // Orders that started as a diagnosis carry its id, and whether the CV
      // already arrived with that lead — so nobody is asked for it twice.
      const diagnosisId = meta.diagnosisId || '';
      const cvOnFile = meta.cvOnFile === '1';
      // The intake page needs the delivery database and AI keys on the server; the link is only sent once INTAKE_ENABLED=1 is set on Vercel.
      const intakeUrl = process.env.INTAKE_ENABLED === '1' ? `${process.env.NEXT_PUBLIC_APP_URL || 'https://www.asovix.com'}/intake?session_id=${encodeURIComponent(session.id)}` : '';
      await sendManualOrderConfirmation({ clientEmail, clientName, productLabel: label, cvOnFile, intakeUrl });
      await notifyOwnerManualOrder({
        clientName, clientEmail, productLabel: label,
        amount: (session.amount_total / 100).toFixed(2),
        sessionId: session.id,
        diagnosisId,
        cvOnFile,
        leadRef: parseLeadRef(String(meta.source || '').replace(/^lead_/, '')),
      });
      if (piId) {
        await stripe.paymentIntents.update(piId, { metadata: { asovix_fulfilled: 'true' } });
      }
      return 'manual';
    } catch (err) {
      console.error('fulfill: manual order handling error:', err);
      try {
        await notifyOwnerFailure({
          clientName, clientEmail, sessionId: session.id,
          errorMessage: 'MANUAL ORDER (' + label + '): ' + (err.message || String(err)),
          brief: { target: label }, cvText: '', jd: '',
        });
      } catch (e2) { console.error(e2); }
      return 'failed';
    }
  }

  const brief = {
    name: clientName,
    email: clientEmail,
    phone: meta.phone || '',
    role: meta.role || '',
    target: meta.target || '',
    location: meta.location || 'UK',
    challenge: meta.challenge || '',
  };
  const cvText = unchunkMeta(meta, 'cv');
  const jd = unchunkMeta(meta, 'jd');

  try {
    const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

    const message = await anthropic.messages.create({
      model: 'claude-sonnet-5',
      max_tokens: 8000,
      system: ASOVIX_SYSTEM_PROMPT,
      messages: [{ role: 'user', content: ASOVIX_USER_PROMPT(brief, cvText, jd) }],
    });

    // Newer Claude models can return multiple content blocks (e.g. a
    // "thinking" block before the text). Join ALL text blocks.
    const claudeOutput = (message.content || [])
      .filter(b => b.type === 'text')
      .map(b => b.text)
      .join('');

    if (!claudeOutput || !claudeOutput.includes('===CV')) {
      throw new Error(
        'Model output missing CV markers. stop_reason=' + message.stop_reason +
        ' blocks=' + (message.content || []).map(b => b.type).join(',') +
        ' preview: ' + claudeOutput.substring(0, 200)
      );
    }

    const { buf1, buf2, buf3, titles } = await generateDocxBuffers(claudeOutput);
    const safeName = clientName.replace(/[^a-zA-Z0-9]/g, '_');

    await sendCVsToClient({
      clientEmail, clientName,
      cv1Buf: buf1, cv2Buf: buf2, cv3Buf: buf3,
      safeName, titles,
    });

    await notifyOwner({
      clientName, clientEmail,
      amount: (session.amount_total / 100).toFixed(2),
      target: meta.target || 'Not specified',
      location: meta.location || 'UK',
    });

    // Mark fulfilled only AFTER the CVs are actually sent — an interrupted
    // attempt (timeout, crash) stays retryable.
    if (piId) {
      await stripe.paymentIntents.update(piId, {
        metadata: { asovix_fulfilled: 'true' },
      });
    }

    console.log(`fulfill: order complete for ${clientName} (${session.id})`);
    return 'done';
  } catch (err) {
    console.error('fulfill: order processing error:', err);
    try {
      await notifyOwnerFailure({
        clientName, clientEmail,
        sessionId: session.id,
        errorMessage: err.message || String(err),
        brief, cvText, jd,
      });
    } catch (e2) {
      console.error('fulfill: failed to send failure alert:', e2);
    }
    return 'failed';
  }
}
