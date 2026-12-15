import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Mail, X } from 'lucide-react';
import api from '../../lib/api';
import { refreshEmailCounts } from '../../lib/useUnfiledEmailCount';

// Alerts for new incoming email, on every page (mounted once in App.jsx):
//  - tab badge: "(3) Therapy" and a red dot on the tab icon until the Email page is opened;
//  - pop-up in the corner, a chime, and a desktop notification, each as the person chooses
//    (EmailAlertSettings below; saved per person on the server).
// Several Therapy tabs share one "seen up to" mark in localStorage, so whichever tab notices a new
// email first alerts once and the others only update their badge (and show the pop-up too).

const POLL_MS = 20 * 1000;
const BASE_TITLE = 'Therapy';
const keys = uid => ({ after: `emailAlerts.after.${uid}`, afterAt: `emailAlerts.afterAt.${uid}`, unseen: `emailAlerts.unseen.${uid}`, active: `emailAlerts.active.${uid}` });
// Each tab notes when it last had the person's attention, so a background tab doesn't pop a
// desktop notification while they're working in another Therapy tab.
const ACTIVE_MS = 6000;
// If no Therapy tab has checked for a while (the app was closed), start again from the newest email
// rather than alerting for everything that came in meanwhile.
const STALE_MS = 3 * 60 * 1000;
const store = {
  get: k => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, String(v)); } catch {} },
};
const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('email-alerts') : null;

// ── Sound: a short two-note chime made in the browser (no sound file). Browsers only allow sound
// after the person has clicked or typed on the page once, so the audio is unlocked on first input.
let audioCtx = null;
const unlockAudio = () => {
  if (audioCtx) return;
  try { audioCtx = new (window.AudioContext || window.webkitAudioContext)(); } catch {}
};
if (typeof window !== 'undefined') {
  ['pointerdown', 'keydown'].forEach(ev => window.addEventListener(ev, unlockAudio, { once: true, capture: true }));
}
export function playChime() {
  unlockAudio();
  if (!audioCtx) return;
  if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
  const t0 = audioCtx.currentTime;
  [[880, 0], [1318.5, 0.14]].forEach(([freq, at]) => {
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, t0 + at);
    gain.gain.exponentialRampToValueAtTime(0.25, t0 + at + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + at + 0.35);
    osc.connect(gain).connect(audioCtx.destination);
    osc.start(t0 + at);
    osc.stop(t0 + at + 0.4);
  });
}

// ── Tab icon: an indigo square with "T", plus a red dot while there's unseen email.
function setTabIcon(dot) {
  try {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d');
    g.fillStyle = '#4f46e5';
    g.beginPath(); g.roundRect ? g.roundRect(4, 4, 56, 56, 12) : g.rect(4, 4, 56, 56); g.fill();
    g.fillStyle = '#fff'; g.font = 'bold 40px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('T', 32, 35);
    if (dot) {
      g.fillStyle = '#ef4444'; g.strokeStyle = '#fff'; g.lineWidth = 4;
      g.beginPath(); g.arc(48, 16, 14, 0, Math.PI * 2); g.fill(); g.stroke();
    }
    let link = document.querySelector('link[rel="icon"]');
    if (!link) { link = document.createElement('link'); link.rel = 'icon'; document.head.appendChild(link); }
    link.href = c.toDataURL('image/png');
  } catch {}
}

const who = e => e.from_name || e.from_address || 'Unknown sender';

export default function EmailAlerts({ userId }) {
  const navigate = useNavigate();
  const location = useLocation();
  const k = keys(userId);
  const [unseen, setUnseen] = useState(() => Number(store.get(k.unseen)) || 0);
  const [toasts, setToasts] = useState([]);
  // New emails beyond the 50 the server sends for pop-ups, so "+ n more" counts them too.
  const [extra, setExtra] = useState(0);
  const onEmailPage = location.pathname === '/email';
  const onEmailPageRef = useRef(onEmailPage);
  onEmailPageRef.current = onEmailPage;

  const addToasts = useCallback((emails, beyond = 0) => {
    if (beyond > 0) setExtra(x => x + beyond);
    const newest = [...emails].sort((a, b) => b.id - a.id);
    setToasts(t => [...newest.map(e => ({ ...e, shownAt: Date.now() })), ...t.filter(x => !emails.some(e => e.id === x.id))].slice(0, 500));
  }, []);

  const open = useCallback(id => {
    setToasts(t => t.filter(x => x.id !== id));
    navigate(`/email?id=${id}`);
  }, [navigate]);
  const openRef = useRef(open);
  openRef.current = open;

  // Poll for new email.
  useEffect(() => {
    let live = true;
    const check = async () => {
      const fresh0 = Date.now() - (Number(store.get(k.afterAt)) || 0) < STALE_MS;
      const stored = store.get(k.after);
      const before = fresh0 && stored != null && stored !== '' ? Number(stored) || 0 : null;
      try {
        const { data } = await api.get('/email/alerts', { params: before != null ? { after: before } : {} });
        if (!live) return;
        const now = before != null ? (Number(store.get(k.after)) || 0) : data.latest; // another tab may have moved it meanwhile
        if (data.latest > now || before == null) store.set(k.after, Math.max(now, data.latest));
        store.set(k.afterAt, Date.now());
        if (before == null) return;
        const fresh = data.emails.filter(e => e.id > now).sort((a, b) => b.id - a.id); // newest first
        if (!fresh.length) return;
        // All of them count for the badge, even past the 50 sent for pop-ups.
        const count = now === before ? Math.max(data.total || 0, fresh.length) : fresh.length;
        refreshEmailCounts();
        const looking = onEmailPageRef.current && document.visibilityState === 'visible';
        const otherTabActive = Date.now() - (Number(store.get(k.active)) || 0) < ACTIVE_MS;
        if (!looking) {
          const n = (Number(store.get(k.unseen)) || 0) + count;
          store.set(k.unseen, n);
          setUnseen(n);
        }
        const { prefs } = data;
        if (prefs.popup) {
          addToasts(fresh, count - fresh.length);
          channel?.postMessage({ uid: userId, emails: fresh, beyond: count - fresh.length });
        }
        if (prefs.sound) playChime();
        // Desktop notification only when no Therapy tab has the person's attention.
        if (prefs.desktop && typeof Notification !== 'undefined' && Notification.permission === 'granted'
            && !document.hasFocus() && !otherTabActive) {
          const one = count === 1;
          const n = new Notification(one ? `New email from ${who(fresh[0])}` : `${count} new emails`, {
            body: one ? (fresh[0].subject || '(no subject)') : fresh.slice(0, 3).map(e => `${who(e)}: ${e.subject || '(no subject)'}`).join('\n'),
            tag: `therapy-email-${fresh[0].id}`,
          });
          n.onclick = () => { window.focus(); openRef.current(fresh[0].id); n.close(); };
        }
      } catch {}
    };
    check();
    const t = setInterval(check, POLL_MS);
    return () => { live = false; clearInterval(t); };
  }, [k.after, k.unseen, userId, addToasts]);

  // Pop-ups noticed by another tab show here too; the badge follows the shared count.
  useEffect(() => {
    const onMsg = ev => { if (ev.data?.uid === userId) addToasts(ev.data.emails, ev.data.beyond || 0); };
    const onStorage = ev => {
      if (ev.key !== k.unseen) return;
      // A tab showing the Email page counts as seen, even if another tab noticed the email.
      if (Number(ev.newValue) > 0 && onEmailPageRef.current && document.visibilityState === 'visible') {
        store.set(k.unseen, 0);
        setUnseen(0);
      } else setUnseen(Number(ev.newValue) || 0);
    };
    channel?.addEventListener('message', onMsg);
    window.addEventListener('storage', onStorage);
    return () => { channel?.removeEventListener('message', onMsg); window.removeEventListener('storage', onStorage); };
  }, [userId, k.unseen, addToasts]);

  // Opening the Email page clears the badge (in every tab).
  useEffect(() => {
    const clear = () => {
      if (onEmailPageRef.current && document.visibilityState === 'visible') {
        store.set(k.unseen, 0);
        setUnseen(0);
      }
    };
    clear();
    document.addEventListener('visibilitychange', clear);
    window.addEventListener('focus', clear);
    return () => { document.removeEventListener('visibilitychange', clear); window.removeEventListener('focus', clear); };
  }, [onEmailPage, k.unseen]);

  // While this tab has focus, keep noting it (see ACTIVE_MS); clear the note when it loses focus.
  useEffect(() => {
    const beat = () => { if (document.hasFocus()) store.set(k.active, Date.now()); };
    const blur = () => { if (Number(store.get(k.active)) && !document.hasFocus()) store.set(k.active, 0); };
    beat();
    const t = setInterval(beat, 2000);
    window.addEventListener('focus', beat);
    window.addEventListener('blur', blur);
    return () => { clearInterval(t); window.removeEventListener('focus', beat); window.removeEventListener('blur', blur); };
  }, [k.active]);

  useEffect(() => {
    document.title = unseen > 0 ? `(${unseen}) ${BASE_TITLE}` : BASE_TITLE;
    setTabIcon(unseen > 0);
  }, [unseen]);

  // Pop-ups go after 30 seconds unless the mouse is over them.
  // (The hover flag is reset when the last pop-up goes: the mouse can't "leave" a removed box.)
  const [hover, setHover] = useState(false);
  useEffect(() => { if (!toasts.length) { setHover(false); setExtra(0); } }, [toasts.length]);
  useEffect(() => {
    if (!toasts.length || hover) return undefined;
    const t = setInterval(() => setToasts(ts => ts.filter(x => Date.now() - x.shownAt < 30000)), 1000);
    return () => clearInterval(t);
  }, [toasts.length, hover]);
  // After the mouse leaves, give what's left at least another 10 seconds.
  const leave = () => {
    setHover(false);
    setToasts(ts => ts.map(x => ({ ...x, shownAt: Math.max(x.shownAt, Date.now() - 20000) })));
  };

  if (!toasts.length) return null;
  const shown = toasts.slice(0, 3);
  const more = toasts.length - shown.length + extra;
  return (
    <div className="fixed bottom-4 right-4 z-[60] w-80 space-y-2" onMouseEnter={() => setHover(true)} onMouseLeave={leave}
      role="status" aria-live="polite">
      {shown.map(e => (
        <div key={e.id} className="rounded-xl border border-gray-200 bg-white p-3 shadow-lg">
          <div className="flex items-start gap-2">
            <Mail className="mt-0.5 h-4 w-4 shrink-0 text-indigo-500" />
            <button type="button" className="min-w-0 flex-1 text-left" onClick={() => open(e.id)}>
              <p className="truncate text-sm font-semibold text-gray-900">{who(e)}</p>
              <p className="truncate text-sm text-gray-800">{e.subject || '(no subject)'}</p>
              {e.snippet && <p className="line-clamp-2 text-xs text-gray-500">{e.snippet}</p>}
            </button>
            <button type="button" className="text-gray-400 hover:text-gray-600" title="Dismiss"
              onClick={() => setToasts(t => t.filter(x => x.id !== e.id))}><X className="h-4 w-4" /></button>
          </div>
        </div>
      ))}
      {more > 0 && (
        <button type="button" onClick={() => { setToasts([]); setExtra(0); navigate('/email'); }}
          className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-left text-sm text-indigo-700 shadow-lg hover:bg-indigo-50">
          + {more} more new email{more === 1 ? '' : 's'}
        </button>
      )}
    </div>
  );
}
