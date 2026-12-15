import { useEffect, useState } from 'react';
import { Bell } from 'lucide-react';
import api from '../../lib/api';
import Modal from '../ui/Modal';
import Button from '../ui/Button';
import { playChime } from './EmailAlerts';

// Each person's choice of new-email alerts (saved on the server against their login). The desktop
// notification also needs this browser's permission, asked for with the button here.
export default function EmailAlertSettings() {
  const [open, setOpen] = useState(false);
  const [prefs, setPrefs] = useState(null);
  const [saving, setSaving] = useState(false);
  const [perm, setPerm] = useState(typeof Notification === 'undefined' ? 'unsupported' : Notification.permission);

  useEffect(() => {
    if (open) api.get('/email/alerts/prefs').then(r => setPrefs(r.data)).catch(() => {});
  }, [open]);

  const save = async () => {
    setSaving(true);
    try { await api.put('/email/alerts/prefs', prefs); setOpen(false); } finally { setSaving(false); }
  };
  const askPermission = async () => {
    try { setPerm(await Notification.requestPermission()); } catch {}
  };
  const set = (k, v) => setPrefs(p => ({ ...p, [k]: v }));
  const off = prefs?.which === 'none';

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} title="Email alerts"
        className="rounded-lg p-1.5 text-gray-500 hover:bg-gray-100 hover:text-gray-700">
        <Bell className="h-5 w-5" />
      </button>
      {open && (
        <Modal title="Email alerts" onClose={() => setOpen(false)}>
          {!prefs ? <p className="text-sm text-gray-400">Loading…</p> : (
            <div className="space-y-5 text-sm">
              <div>
                <p className="mb-2 font-medium text-gray-800">Alert me about</p>
                {[['all', 'All new email to the practice inbox'], ['mine', 'Only email for my clients (seen in the last 6 months or booked)'], ['none', 'Nothing (no alerts)']].map(([v, label]) => (
                  <label key={v} className="flex items-center gap-2 py-0.5">
                    <input type="radio" name="which" checked={prefs.which === v} onChange={() => set('which', v)} /> {label}
                  </label>
                ))}
              </div>
              <div className={off ? 'opacity-50' : ''}>
                <p className="mb-2 font-medium text-gray-800">How</p>
                <label className="flex items-center gap-2 py-0.5">
                  <input type="checkbox" disabled={off} checked={prefs.popup} onChange={e => set('popup', e.target.checked)} /> Pop-up in the corner of Therapy
                </label>
                <label className="flex items-center gap-2 py-0.5">
                  <input type="checkbox" disabled={off} checked={prefs.sound} onChange={e => set('sound', e.target.checked)} /> Sound
                  <button type="button" className="ml-1 text-xs text-indigo-600 hover:underline" onClick={playChime}>Play it</button>
                </label>
                <label className="flex items-center gap-2 py-0.5">
                  <input type="checkbox" disabled={off} checked={prefs.desktop} onChange={e => set('desktop', e.target.checked)} /> Desktop notification when Therapy isn't the window you're in
                </label>
                {prefs.desktop && !off && (
                  <p className="ml-6 mt-1 text-xs text-gray-500">
                    {perm === 'granted' && 'This browser allows them.'}
                    {perm === 'default' && <>This browser needs your OK first. <button type="button" className="text-indigo-600 hover:underline" onClick={askPermission}>Allow desktop notifications</button></>}
                    {perm === 'denied' && 'This browser has blocked them for Therapy. To allow: click the icon left of the web address → Notifications → Allow, then reload.'}
                    {perm === 'unsupported' && 'This browser can’t show desktop notifications.'}
                  </p>
                )}
              </div>
              <p className="text-xs text-gray-500">Unless you choose Nothing, the browser tab also shows how many new emails have come in, e.g. “(3) Therapy”, until you open Email. Therapy needs to be open in a browser tab for any alert.</p>
              <div className="flex justify-end gap-2">
                <Button variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
                <Button onClick={save} disabled={saving}>{saving ? 'Saving…' : 'Save'}</Button>
              </div>
            </div>
          )}
        </Modal>
      )}
    </>
  );
}
