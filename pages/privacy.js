import Link from 'next/link';
import { CookieSettingsLink } from '../components/CookieConsent';
import { Seo } from '../lib/seo';

export default function Privacy() {
  return (
    <>
      <Seo
        title="Privacy Policy — Asovix"
        description="How Asovix collects, uses and protects the personal data of job seekers in Ireland, and your rights under GDPR."
        path="/privacy"
      />
      <style jsx global>{`
        *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
        body { font-family: -apple-system, 'Segoe UI', Arial, sans-serif; background: #060B16; color: #C7D4E8; }
        .lw { max-width: 760px; margin: 0 auto; padding: 48px 24px 80px; line-height: 1.8; font-size: 15px; }
        .lw h1 { color: #fff; font-size: 30px; margin-bottom: 6px; }
        .lw .upd { color: #64748F; font-size: 13px; margin-bottom: 34px; }
        .lw h2 { color: #fff; font-size: 19px; margin: 32px 0 10px; }
        .lw p, .lw li { margin-bottom: 10px; color: #9FB0C8; }
        .lw ul { padding-left: 22px; }
        .lw a { color: #4D8DFF; }
        .back { display: inline-block; margin-bottom: 30px; color: #7FA8F5; text-decoration: none; font-size: 14px; }
      `}</style>
      <div className="lw">
        <Link href="/" className="back">← Back to Asovix</Link>
        <h1>Privacy Policy</h1>
        <div className="upd">Last updated: January 2027</div>

        <h2>1. Who we are</h2>
        <p>Asovix ("we", "us") is a career positioning service operated by Samuel Adu, based in Cork, Ireland. We are the data controller for personal data processed through asovix.com. Contact: <a href="mailto:info@asovix.com">info@asovix.com</a>.</p>

        <h2>2. What we collect and why</h2>
        <ul>
          <li><strong>Payment and order details</strong> — PayPal takes your payment and tells us your name, email address, what you bought, the amount and whether it was paid. We never see or store your card or bank details. Legal basis: performance of a contract, and our legal obligation to keep tax records.</li>
          <li><strong>Your details and CV</strong> — after you order, you give us your name, email address, the job and location you want, your goals, any job advert you paste, anything else you choose to tell us, your CV file, and your answers to our follow-up questions. We use these only to prepare, check, deliver and revise your documents, and to email you about your order, including a reminder if we are waiting for something from you. Legal basis: performance of a contract.</li>
          <li><strong>What we prepare for you</strong> — our notes on your experience, the drafts and final documents, and any changes you ask for. Legal basis: performance of a contract.</li>
          <li><strong>Career positioning check</strong> — your answers, first name, email address, optional LinkedIn URL and, if you choose to upload it, your CV file: used to give you your diagnosis, email you a copy, follow up, and, if you go on to work with us, to prepare your service without asking you for your CV again. These are sent privately by email to Samuel Adu; your CV is never published and never given a public link. Legal basis: steps taken at your request before entering into a contract.</li>
          <li><strong>Enquiries from our Facebook and Instagram ads</strong> — if you fill in our form on Facebook or Instagram: your name, email address, phone number, the career area you are interested in, how many interviews you have had recently and your biggest job search challenge. We use these to contact you by email, phone or WhatsApp about your enquiry and to suggest a suitable service. Legal basis: steps taken at your request before entering into a contract.</li>
          <li><strong>Email address (free guide)</strong> — if you request our free guide: used to send it and occasional career insights. Legal basis: consent; unsubscribe any time by replying "unsubscribe".</li>
          <li><strong>Website use</strong> — see section 6.</li>
        </ul>
        <p>Please leave out anything we do not need, such as health information, identity numbers or a date of birth.</p>
        <p><strong>How we use AI.</strong> We use AI software (Claude, made by Anthropic) to read your CV and answers, suggest questions, compare your experience with job adverts and draft your documents. Samuel Adu reviews and approves every document before it is sent to you. We do not make automated decisions that have legal or similarly significant effects on you.</p>

        <h2>3. Who receives your data</h2>
        <p>These companies process data for us:</p>
        <ul>
          <li><strong>Supabase</strong> (database and private file storage, hosted in Ireland) — stores your order, your details and answers, your original CV file, our notes and your documents. Files are kept in private storage with no public link.</li>
          <li><strong>Anthropic</strong> (AI) — receives your CV text, details, answers and job adverts to help prepare your documents. Under its commercial terms, this data is not used to train its models.</li>
          <li><strong>Vercel</strong> (website hosting) — handles everything you send through the website.</li>
          <li><strong>Namecheap Private Email</strong> and <strong>Google</strong> (Gmail) — send and store our emails with you, including career positioning check submissions, attached CVs and delivered documents.</li>
          <li><strong>Google</strong> (Analytics) — see section 6.</li>
          <li><strong>Google</strong> (Sheets) — stores our list of enquiries from Facebook and Instagram ads and what happened with each one.</li>
        </ul>
        <p>These companies decide for themselves how they use the data they receive, under their own privacy policies:</p>
        <ul>
          <li><strong>PayPal</strong> (payments) — receives your payment details, what you are buying and, if you came from our career positioning check, your email address. We do not send PayPal your CV or your answers. See the <a href="https://www.paypal.com/ie/legalhub/paypal/privacy-full">PayPal privacy statement</a>.</li>
          <li><strong>Meta Platforms Ireland</strong> (advertising measurement) — only if you accept marketing cookies; see section 6. We and Meta are jointly responsible for collecting this data. See Meta's <a href="https://www.facebook.com/privacy/policy/">privacy policy</a>.</li>
        </ul>
        <p>If you fill in our form on Facebook or Instagram, Meta collects your answers and passes them to us, and also handles them under its own privacy policy.</p>
        <p>Before we introduced PayPal in October 2026, payments were handled by <strong>Stripe</strong>, which may still hold records of those orders.</p>
        <p>To research what employers ask for, we search the job site <strong>Reed.co.uk</strong> using only a job title and location, never your name, contact details or CV. If you book a call through <strong>Calendly</strong>, it collects your booking details under its own policy. We do not sell your data, and we do not send your CV or details to employers or recruiters.</p>
        <p>Some of these companies, including Anthropic, Vercel and Google, may process data outside the EEA, for example in the United States. Where they do, it is protected by EU-approved safeguards (Standard Contractual Clauses or an adequacy decision).</p>

        <h2>4. How long we keep it</h2>
        <p>If you are a client, we keep your details, CV, answers, documents and order emails for up to 24 months after your order, for support and revisions, and then delete them. We keep payment records for as long as tax law requires. If you use the career positioning check and do not become a client, we keep your answers and CV for up to 12 months and then delete them. If you enquire through our Facebook or Instagram form and do not become a client, we delete your enquiry within 12 months. If you requested the free guide, we keep your email address until you unsubscribe. You can ask us to delete your data sooner at any time.</p>

        <h2>5. Your rights (GDPR)</h2>
        <p>You have the right to access, rectify, erase, restrict or object to processing of your personal data, the right to data portability, and the right to withdraw consent. To exercise any right, email <a href="mailto:info@asovix.com">info@asovix.com</a>. You may also lodge a complaint with the Irish Data Protection Commission (dataprotection.ie).</p>

        <h2>6. Cookies</h2>
        <p>We use Google Analytics 4 to understand how visitors find and use asovix.com: pages visited, buttons used, progress through the career positioning check and the type of result it gave, orders, traffic source, approximate location and device type. Analytics cookies are set only if you accept them. If you have not accepted, or you decline, Google still receives basic signals without cookies, such as a page having been viewed. We do not send Google Analytics your name, email address, phone number, CV or individual answers, and it does not run on our private client pages.</p>
        <p>If you accept marketing cookies, and only then, we also use the Meta Pixel to measure and improve our Facebook and Instagram ads. It places cookies (_fbp and, if you came from an ad, _fbc) and tells Meta which of our public pages you viewed, whether you sent an enquiry or started checkout, and the service and amount if you buy, together with technical details such as your IP address and browser. We never send Meta your name, email address, CV, documents or answers, and the pixel does not run on our private client pages. Legal basis: consent.</p>
        <p>We also store your cookie choice, and, if you buy, a note in your browser that stops the same order being counted twice. Our pages load their fonts from Google, which receives your IP address when they do. Hosting and payment providers may also use storage that is strictly necessary to provide the service.</p>
        <p>We ask again after about six months. You can change or withdraw your choice at any time: <CookieSettingsLink style={{ padding: 0 }} /></p>

        <h2>7. Changes</h2>
        <p>We will update this page if our practices change, and revise the date above.</p>
      </div>
    </>
  );
}
