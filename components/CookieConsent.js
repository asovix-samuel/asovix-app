import { useEffect, useState } from 'react';
import {
  deleteCookies, onOpenCookieSettings, openCookieSettings, readConsent, saveConsent,
} from '../lib/consent';

const FONT = "'DM Sans', sans-serif";

function applyAnalytics(granted) {
  if (typeof window.gtag === 'function') {
    window.gtag('consent', 'update', { analytics_storage: granted ? 'granted' : 'denied' });
  }
}

const button = {
  flex: 1, padding: '10px 14px', borderRadius: 10, border: '1px solid transparent', cursor: 'pointer',
  background: 'linear-gradient(180deg, #3B7DF0, #2557C7)', color: '#fff',
  fontSize: 13, fontWeight: 600, fontFamily: FONT,
};

function Choice({ label, detail, checked, onChange }) {
  return (
    <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', marginBottom: 10, cursor: 'pointer', fontSize: 13, lineHeight: 1.5, color: '#C7D4E8' }}>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} style={{ marginTop: 3 }} />
      <span><strong style={{ color: '#fff' }}>{label}</strong><br />{detail}</span>
    </label>
  );
}

export default function CookieConsent() {
  const [visible, setVisible] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const [analytics, setAnalytics] = useState(false);
  const [marketing, setMarketing] = useState(false);

  useEffect(() => {
    const c = readConsent();
    if (c.analytics) applyAnalytics(true);
    if (!c.decided) setVisible(true);
    return onOpenCookieSettings(() => {
      const now = readConsent();
      setAnalytics(now.analytics);
      setMarketing(now.marketing);
      setChoosing(true);
      setVisible(true);
    });
  }, []);

  function choose(choice) {
    applyAnalytics(choice.analytics);
    if (!choice.analytics) deleteCookies((n) => n === '_ga' || n.startsWith('_ga_'));
    saveConsent(choice);
    setVisible(false);
    setChoosing(false);
  }

  if (!visible) return null;

  return (
    <div role="dialog" aria-label="Cookie settings" style={{
      position: 'fixed', bottom: 16, left: 16, right: 16, zIndex: 9999,
      maxWidth: 420, margin: '0 auto', boxSizing: 'border-box',
      background: 'rgba(10,17,32,0.97)', border: '1px solid rgba(77,141,255,0.3)',
      borderRadius: 14, padding: '16px 18px', boxShadow: '0 8px 32px rgba(0,0,0,0.5)',
      fontFamily: FONT,
    }}>
      {!choosing && (
        <div style={{ fontSize: 13, color: '#C7D4E8', lineHeight: 1.6, marginBottom: 12 }}>
          With your permission we use Google Analytics to understand how visitors use Asovix, and
          Meta (Facebook and Instagram) to measure our ads. We never send them your CV or your answers.
          See our <a href="/privacy" style={{ color: '#7FA8F5' }}>privacy policy</a>.
        </div>
      )}
      {choosing && (
        <div style={{ marginBottom: 4 }}>
          <Choice label="Analytics" detail="Google Analytics: which pages are visited." checked={analytics} onChange={setAnalytics} />
          <Choice label="Marketing" detail="Meta Pixel: whether our ads lead to visits, enquiries and orders." checked={marketing} onChange={setMarketing} />
        </div>
      )}
      <div style={{ display: 'flex', gap: 8 }}>
        <button type="button" style={button} onClick={() => choose({ analytics: true, marketing: true })}>Accept all</button>
        <button type="button" style={button} onClick={() => choose({ analytics: false, marketing: false })}>Reject all</button>
      </div>
      <button
        type="button"
        style={{ ...button, width: '100%', marginTop: 8, background: 'rgba(255,255,255,0.04)', borderColor: 'rgba(255,255,255,0.16)', color: '#C7D4E8', fontWeight: 500 }}
        onClick={() => (choosing ? choose({ analytics, marketing }) : setChoosing(true))}
      >
        {choosing ? 'Save my choice' : 'Choose'}
      </button>
    </div>
  );
}

export function CookieSettingsLink({ style }) {
  return (
    <button
      type="button"
      onClick={openCookieSettings}
      style={{ background: 'none', border: 0, padding: 6, cursor: 'pointer', font: 'inherit', color: '#7FA8F5', textDecoration: 'underline', ...style }}
    >
      Cookie settings
    </button>
  );
}
