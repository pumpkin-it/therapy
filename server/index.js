process.env.TZ = 'Australia/Sydney';
require('dotenv').config();
require('./lib/requestContext'); // first: wraps file uploads so the audit log knows who made a change
const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');

const uploadsDir = path.join(__dirname, '../uploads');
if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });

const app = express();
const PORT = process.env.PORT || 3001;

// nginx on the same box proxies every request — trust it so req.ip is the real client (sign-in rate limits).
app.set('trust proxy', 'loopback');
app.use(cors());
// A long report draft (TipTap JSON, autosaved as a whole) easily passes the default 100kb body
// limit — raised for report routes only. body-parser skips the global parser below once parsed.
app.use(['/api/billable-reports', '/api/report-doc-templates'], express.json({ limit: '10mb' }));
// Notes and templates written in the document editor can be long (pictures are uploaded separately).
app.use(['/api/session-notes', '/api/templates'], express.json({ limit: '2mb' }));
// Large selections of appointment ids (MYOB export / mark paid).
app.use(['/api/invoices', '/api/myob-sync'], express.json({ limit: '2mb' }));
app.use(express.json());

// Initialise DB on startup
require('./database');

const auth = require('./middleware/auth');
const perm = require('./middleware/requirePermission');

app.use('/api/cal',             require('./routes/calendarFeed'));
app.use('/api/auth',            require('./routes/auth'));
app.use('/api/sign',            require('./routes/signAgreement'));
app.use('/api/report-view',     require('./routes/reportView'));
app.use('/api/portal',          require('./routes/clientPortal'));
// Images inside written reports — public but unguessable, same trust model as /api/report-view,
// so the editor's <img> tags (which can't send an auth header) and the PDF renderer can load them.
app.use('/api/report-images',   require('./routes/reportImages'));

// Who is making each request, for the audit log (lib/requestContext.js).
app.use(require('./lib/requestContext').middleware);

// All routes below require authentication
app.use('/api', (req, res, next) => {
  if (req.path.startsWith('/auth') || req.path.startsWith('/cal') || req.path.startsWith('/sign') || req.path.startsWith('/report-view') || req.path.startsWith('/portal') || req.path.startsWith('/report-images') || req.path === '/health') return next();
  auth(req, res, next);
});
app.use('/api', require('./services/activity').middleware);

app.use('/api/settings',        require('./routes/settings')); // perm applied per-route inside
app.use('/api/practitioners',   require('./routes/practitioners')); // perm applied per-route inside
app.use('/api/clients',         perm('clients'), require('./routes/clients'));
app.use('/api/email',           perm('email'), require('./routes/email'));
app.use('/api/tasks',           perm('email'), require('./routes/tasks'));
app.use('/api/ask',             perm('ask'), require('./routes/ask'));
app.use('/api/ai',              perm('settings'), require('./routes/ai'));
app.use('/api/services',        perm('services'), require('./routes/services'));
app.use('/api/appointments',    require('./routes/appointments')); // perm applied per-route inside
app.use('/api/time-blocks',     require('./routes/timeBlocks')); // perm applied per-route inside
app.use('/api/invoices',        perm('invoices'), require('./routes/invoices'));
app.use('/api/myob-sync',       perm('invoices'), require('./routes/myobSync'));
app.use('/api/funds-managers',  require('./routes/fundsManagers')); // perm applied per-route inside
app.use('/api/locations',       require('./routes/locations')); // perm applied per-route inside
app.use('/api/session-notes',   perm('clients'), require('./routes/sessionNotes'));
app.use('/api/session-note-files', perm('clients'), require('./routes/sessionNoteFiles'));
app.use('/api/funding-periods', require('./routes/fundingPeriods')); // perm applied per-route inside
app.use('/api/client-files',    perm('clients'), require('./routes/clientFiles'));
app.use('/api/client-file-folders', perm('clients'), require('./routes/clientFileFolders'));
app.use('/api/billable-reports', perm('clients'), require('./routes/billableReports'));
app.use('/api/report-doc-templates', perm('clients'), require('./routes/reportDocTemplates'));
app.use('/api/recurring-series', perm('calendar'), require('./routes/recurringSeries'));
app.use('/api/disciplines',     perm('services'), require('./routes/disciplines'));
app.use('/api/push',            require('./routes/push'));
app.use('/api/audit-logs',      require('./routes/auditLogs'));
app.use('/api/gst-rates',       perm('settings'), require('./routes/gstRates'));
app.use('/api/funding-types',   perm('services'), require('./routes/fundingTypes'));
// Reading templates (session-note, email, agreement) is for everyone who works with clients —
// practitioners use them when writing notes and emailing notes or reports. Creating, editing and
// deleting them needs the Templates permission (checked inside the route).
app.use('/api/templates', perm('clients'), require('./routes/templates'));
app.use('/api/form-templates',  require('./routes/formTemplates')); // perm applied per-route inside
app.use('/api/form-responses',  perm('clients'), require('./routes/formResponses'));
app.use('/api/agreements',      perm('clients'), require('./routes/agreements'));
app.use('/api/budgets',         perm('clients'), require('./routes/budgets'));
app.use('/api/reports',         perm('reports'), require('./routes/reports'));

// Logo is public; all other uploads require auth
app.get('/uploads/logo', (req, res) => {
  const logoPath = path.join(__dirname, '../uploads/logo');
  if (!fs.existsSync(logoPath)) return res.status(404).end();
  res.sendFile(logoPath);
});
app.use('/uploads', require('./middleware/auth'), (req, res, next) => {
  express.static(path.join(__dirname, '../uploads'))(req, res, next);
});

app.get('/api/health', (_req, res) => res.json({ status: 'ok' }));

// Global error handler
app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: err.message || 'Server error' });
});

app.listen(PORT, () => {
  console.log(`Therapy API running on :${PORT}`);
  // Daily scheduler: recurring appointments + invoice reminders + agreement signing reminders
  const { generateAll } = require('./routes/recurringSeries');
  const { sendOverdueReminders } = require('./routes/invoices');
  const { sendAgreementReminders } = require('./routes/agreements');
  const { refreshBudgetCurrentTotals, sendBudgetAlerts } = require('./services/budgets');
  const { syncAllPractitionerCalendars } = require('./services/calendarSync');
  const runDaily = async () => {
    try { generateAll(); } catch (e) { console.error('Recurring generation error:', e.message); }
    try { await sendOverdueReminders(); } catch (e) { console.error('Invoice reminder error:', e.message); }
    try { await sendAgreementReminders(); } catch (e) { console.error('Agreement reminder error:', e.message); }
    try { refreshBudgetCurrentTotals(); } catch (e) { console.error('Budget rate refresh error:', e.message); }
    try { await sendBudgetAlerts(); } catch (e) { console.error('Budget alert error:', e.message); }
    try { require('./services/activity').prune(); } catch (e) { console.error('Activity prune error:', e.message); }
    try { await require('./services/secretExpiry').checkGraphSecretExpiry(); } catch (e) { console.error('Microsoft secret reminder error:', e.message); }
  };
  runDaily();
  setInterval(runDaily, 24 * 60 * 60 * 1000);

  // Separate, more frequent interval — external calendars need to catch newly-booked meetings
  // well before a once-a-day pass would, but still cheap: only practitioners with a URL on file
  // get fetched, and most practices will have a handful at most.
  const runHourly = async () => {
    try { await syncAllPractitionerCalendars(); } catch (e) { console.error('Calendar sync error:', e.message); }
  };
  runHourly();
  setInterval(runHourly, 60 * 60 * 1000);

  // Copy new email from the practice mailbox every minute (services/mailSync.js). Does nothing
  // until a mailbox is configured; a run already in progress is never started twice.
  const { runSync } = require('./services/mailSync');
  // When the suggestion rules change, work suggestions out again for emails still unfiled
  // (bump the version below with each change).
  const SUGGESTIONS_VERSION = '7'; // 7: flexible names (TianYun = Tian Yun, nicknames); organisation addresses must name the client
  setTimeout(() => {
    try {
      const db = require('./database');
      if (db.prepare("SELECT value FROM settings WHERE key = 'email_suggestions_version'").get()?.value === SUGGESTIONS_VERSION) return;
      const n = require('./services/mailLinking').refreshSuggestions();
      db.prepare("INSERT INTO settings (key, value) VALUES ('email_suggestions_version', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(SUGGESTIONS_VERSION);
      console.log(`Email suggestions recalculated for ${n} emails`);
    } catch (e) { console.error('Email suggestion refresh error:', e.message); }
  }, 5 * 1000);
  const runMailSync = () => runSync().catch(e => console.error('Mail sync error:', e.message));
  setTimeout(runMailSync, 30 * 1000);
  setInterval(runMailSync, 60 * 1000);

  // Email written in Therapy waits in the outbox for its Undo time, then is sent from here.
  const mailSend = require('./services/mailSend');
  mailSend.recoverInterrupted();
  setInterval(() => mailSend.processOutbox().catch(e => console.error('Mail send error:', e.message)), 5 * 1000);

  // Remake any old blurred report previews as "DRAFT ONLY" watermarked ones (one-off, then no-op).
  setTimeout(() => require('./services/reportShare').upgradeOldPreviews().catch(e => console.error('Report preview upgrade error:', e.message)), 60 * 1000);

  // Background AI and document jobs (services/ai/jobs.js).
  try { require('./services/ai/setup').start(); } catch (e) { console.error('Job queue start error:', e.message); }

  // Waiting tasks whose follow-up date has come go back to To do.
  const runFollowUps = () => { try { require('./services/tasks').dueFollowUps(); } catch (e) { console.error('Task follow-up error:', e.message); } };
  runFollowUps();
  setInterval(runFollowUps, 15 * 60 * 1000);
});
