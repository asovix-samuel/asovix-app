import { useEffect } from 'react';
import { useRouter } from 'next/router';
import Script from 'next/script';
import Head from 'next/head';
import CookieConsent, { CookieSettingsLink } from '../components/CookieConsent';
import { GA_ID } from '../lib/analytics';
import { isPrivatePage } from '../lib/privatePages';
import { metaPageLeft, metaPageView, watchMarketingConsent } from '../lib/metaPixel';

// ── GA4 + Google Consent Mode v2 ──
// Consent defaults to DENIED for EEA compliance. The banner (components/CookieConsent)
// asks about analytics and marketing separately; the choice is kept by lib/consent.
// When analytics is granted, GA4 sets its cookies and full
// measurement (including UTM/campaign attribution) works normally.
// When denied, gtag only sends cookieless pings and sets no cookies.

export default function App({ Component, pageProps }) {
  const router = useRouter();

  // GA4 fires page_view automatically on first load; this covers
  // client-side route changes (Next.js SPA navigation).
  useEffect(() => {
    const onRouteChange = (url) => {
      if (typeof window.gtag === 'function') {
        window.gtag('event', 'page_view', { page_path: url, page_location: window.location.origin + url });
      }
    };
    router.events.on('routeChangeComplete', onRouteChange);
    return () => router.events.off('routeChangeComplete', onRouteChange);
  }, [router.events]);

  // Meta Pixel: lib/metaPixel decides whether anything is sent (consent, page, address).
  useEffect(() => {
    const stop = watchMarketingConsent();
    metaPageView();
    router.events.on('routeChangeStart', metaPageLeft);
    router.events.on('routeChangeComplete', metaPageView);
    return () => {
      stop();
      router.events.off('routeChangeStart', metaPageLeft);
      router.events.off('routeChangeComplete', metaPageView);
    };
  }, [router.events]);

  // The private delivery workspace (Samuel only) must never load analytics or show the
  // consent banner: its URLs identify candidates and nothing there belongs in GA.
  // The client intake and revision pages carry the client's private code in their address, so they are private too.
  if (isPrivatePage(router.pathname)) {
    return (
      <>
        <Head>
          <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
        </Head>
        <Component {...pageProps} />
      </>
    );
  }

  return (
    <>
      {/* Viewport belongs in _app, not _document (Next.js requirement).
          Without initial-scale=1, iOS Safari mis-scales the page on rotation. */}
      <Head>
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
      </Head>

      {/* Consent Mode v2 defaults MUST be set before the GA library loads */}
      <Script id="ga-consent-default" strategy="afterInteractive">
        {`
          window.dataLayer = window.dataLayer || [];
          function gtag(){dataLayer.push(arguments);}
          window.gtag = gtag;
          gtag('consent', 'default', {
            ad_storage: 'denied',
            ad_user_data: 'denied',
            ad_personalization: 'denied',
            analytics_storage: 'denied',
            wait_for_update: 500
          });
          gtag('js', new Date());
          // The confirmation page arrives with the order code in its address: report the page without it.
          gtag('config', '${GA_ID}', location.pathname === '/success' ? { page_location: location.origin + '/success' } : {});
        `}
      </Script>
      <Script
        id="ga-gtag"
        src={`https://www.googletagmanager.com/gtag/js?id=${GA_ID}`}
        strategy="afterInteractive"
      />
      <Component {...pageProps} />
      <div style={{ textAlign: 'center', padding: '0 16px 16px', fontSize: 12, fontFamily: "'DM Sans', sans-serif" }}>
        <CookieSettingsLink />
      </div>
      <CookieConsent />
    </>
  );
}
