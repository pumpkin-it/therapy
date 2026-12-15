// Reminds the practice before the Microsoft 365 app secret (graph_client_secret) expires: once it
// does, the system can neither send nor sync email (happened 2026-12-14). Once a day, reads the
// secret's expiry date from Microsoft (the app may read its own registration) and remembers it in
// settings.graph_secret_expires, so the date is still known if that read ever fails. Emails the
// active owners and admins 60, 30, 14, 7 and 1 day(s) before, each once. A new secret (a later
// date) starts the reminders afresh.
const db = require('../database');
const audit = require('./audit');
const { getGraphToken, graphSend } = require('./mailer');

const REMIND_DAYS = [60, 30, 14, 7, 1];
const getSetting = key => db.prepare('SELECT value FROM settings WHERE key = ?').get(key)?.value || null;
const setSetting = (key, value) => db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)').run(key, value);

async function readExpiryFromMicrosoft() {
  const appId = getSetting('graph_client_id');
  if (!appId) return null;
  const token = await getGraphToken();
  const res = await fetch(`https://graph.microsoft.com/v1.0/applications(appId='${encodeURIComponent(appId)}')?$select=passwordCredentials`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error?.message || `HTTP ${res.status}`);
  // The newest secret is the one in use; an older one may still be listed until it's deleted.
  const ends = (data.passwordCredentials || []).map(p => p.endDateTime).filter(Boolean).sort();
  return ends.length ? new Date(ends[ends.length - 1]).toISOString() : null;
}

async function checkGraphSecretExpiry() {
  try {
    const fresh = await readExpiryFromMicrosoft();
    if (fresh && fresh !== getSetting('graph_secret_expires')) setSetting('graph_secret_expires', fresh);
  } catch (e) {
    console.error('Microsoft secret expiry read failed (using the last known date):', e.message);
  }
  const expires = getSetting('graph_secret_expires');
  if (!expires) return null;

  const daysLeft = Math.ceil((new Date(expires) - Date.now()) / 86400000);
  let sent = {};
  try { sent = JSON.parse(getSetting('graph_secret_reminders') || '{}'); } catch {}
  if (sent.expires !== expires) sent = { expires, days: [] };
  const due = REMIND_DAYS.filter(d => daysLeft <= d && daysLeft > 0 && !sent.days.includes(d));
  if (!due.length) return daysLeft;

  const to = db.prepare(`SELECT email FROM practitioners WHERE role IN ('owner', 'admin') AND active = 1 AND email IS NOT NULL AND email != ''`).all().map(r => r.email);
  if (!to.length) return daysLeft;
  const when = new Date(expires).toLocaleString('en-AU', { timeZone: 'Australia/Melbourne', day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit' });
  const left = daysLeft === 1 ? '1 day' : `${daysLeft} days`;
  await graphSend({
    to,
    subject: `Action needed: Therapy email stops working in ${left}`,
    html: `<p>The Microsoft 365 secret that Therapy uses to send and receive email expires on <strong>${when}</strong> (${left} from now). After that, no email can be sent from Therapy and new email won't come in.</p>
<p>To renew it, a Microsoft 365 admin:</p>
<ol>
<li>Signs in at <a href="https://entra.microsoft.com">entra.microsoft.com</a> → Applications → App registrations → All applications → <strong>Therapy App Mailer</strong>.</li>
<li>Certificates &amp; secrets → Client secrets → <strong>New client secret</strong>, 24 months, and copies its <strong>Value</strong>.</li>
<li>Runs <code>update-graph-secret.sh</code> (in the therapy folder) and pastes the value, or asks whoever looks after Therapy to.</li>
</ol>
<p>Once it's done, these reminders stop on their own.</p>`,
  });
  // Every tier already passed counts as sent, so a late start doesn't send several at once.
  sent.days = [...new Set([...sent.days, ...REMIND_DAYS.filter(d => daysLeft <= d)])];
  setSetting('graph_secret_reminders', JSON.stringify(sent));
  audit.log('settings', 0, 'reminder_sent', `Microsoft email secret expires ${when}: reminder sent to ${to.join(', ')} (${left} left)`);
  return daysLeft;
}

module.exports = { checkGraphSecretExpiry };
