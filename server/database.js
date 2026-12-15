const Database = require('better-sqlite3');
const path = require('path');
const bcrypt = require('bcryptjs');

const db = new Database(path.join(__dirname, 'pm.db'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT
  );

  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT DEFAULT 'user',
    active INTEGER DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS practitioners (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    first_name TEXT NOT NULL,
    last_name TEXT NOT NULL,
    title TEXT,
    email TEXT,
    phone TEXT,
    color TEXT DEFAULT '#6366f1',
    active INTEGER DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS clients (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    first_name TEXT NOT NULL,
    last_name TEXT NOT NULL,
    email TEXT,
    phone TEXT,
    date_of_birth TEXT,
    address TEXT,
    ndis_number TEXT,
    funding_type TEXT,
    notes TEXT,
    active INTEGER DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS services (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    description TEXT,
    unit TEXT DEFAULT 'hour',
    default_duration INTEGER DEFAULT 60,
    active INTEGER DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS appointments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    practitioner_id INTEGER NOT NULL,
    client_id INTEGER NOT NULL,
    location TEXT,
    title TEXT,
    start_time TEXT NOT NULL,
    end_time TEXT NOT NULL,
    status TEXT DEFAULT 'scheduled',
    notes TEXT,
    is_invoiced INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (practitioner_id) REFERENCES practitioners(id),
    FOREIGN KEY (client_id) REFERENCES clients(id)
  );

  CREATE TABLE IF NOT EXISTS appointment_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    appointment_id INTEGER NOT NULL,
    service_id INTEGER,
    description TEXT NOT NULL,
    quantity REAL DEFAULT 1,
    unit_rate REAL NOT NULL,
    travel_time_min INTEGER,
    travel_km REAL,
    prep_time_min INTEGER,
    FOREIGN KEY (appointment_id) REFERENCES appointments(id) ON DELETE CASCADE,
    FOREIGN KEY (service_id) REFERENCES services(id)
  );

  CREATE TABLE IF NOT EXISTS invoices (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    invoice_number TEXT UNIQUE NOT NULL,
    client_id INTEGER NOT NULL,
    status TEXT DEFAULT 'draft',
    issue_date TEXT NOT NULL,
    due_date TEXT NOT NULL,
    notes TEXT,
    subtotal REAL DEFAULT 0,
    tax_rate REAL DEFAULT 0.1,
    tax_amount REAL DEFAULT 0,
    total REAL DEFAULT 0,
    sent_at TEXT,
    paid_at TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (client_id) REFERENCES clients(id)
  );

  CREATE TABLE IF NOT EXISTS invoice_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    invoice_id INTEGER NOT NULL,
    appointment_item_id INTEGER,
    description TEXT NOT NULL,
    quantity REAL DEFAULT 1,
    unit_rate REAL NOT NULL,
    line_total REAL NOT NULL,
    FOREIGN KEY (invoice_id) REFERENCES invoices(id) ON DELETE CASCADE,
    FOREIGN KEY (appointment_item_id) REFERENCES appointment_items(id)
  );
`);

// Migrations for existing databases
try { db.exec(`
  CREATE TABLE IF NOT EXISTS funds_managers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL,
    active INTEGER DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )
`); } catch {}
try { db.exec(`ALTER TABLE clients ADD COLUMN funds_manager_id INTEGER REFERENCES funds_managers(id)`); } catch {}
try { db.exec(`ALTER TABLE funds_managers ADD COLUMN phone TEXT`); } catch {}
try { db.exec(`ALTER TABLE clients ADD COLUMN plan_start_date TEXT`); } catch {}
try { db.exec(`ALTER TABLE clients ADD COLUMN plan_end_date TEXT`); } catch {}

try { db.exec(`ALTER TABLE invoice_items ADD COLUMN code TEXT`); } catch {}
try { db.exec(`ALTER TABLE invoices ADD COLUMN voided_at TEXT`); } catch {}

try { db.exec(`
  CREATE TABLE IF NOT EXISTS gst_rates (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    rate REAL NOT NULL,
    effective_from TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )
`); } catch {}

try { db.exec(`ALTER TABLE appointment_items ADD COLUMN travel_time_to INTEGER`); } catch {}
try { db.exec(`ALTER TABLE appointment_items ADD COLUMN travel_time_from INTEGER`); } catch {}

try { db.exec(`
  CREATE TABLE IF NOT EXISTS audit_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    entity_type TEXT NOT NULL,
    entity_id INTEGER,
    entity_ref TEXT,
    action TEXT NOT NULL,
    details TEXT,
    snapshot TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )
`); } catch {}
// Who made the change (NULL for automatic changes, the client, or entries from before 2026-10-02).
try { db.exec('ALTER TABLE audit_logs ADD COLUMN user_id INTEGER'); } catch {}
// Who is using Therapy, per person per active minute (services/activity.js). Times are UTC.
try { db.exec(`
  CREATE TABLE IF NOT EXISTS user_activity (
    user_id INTEGER NOT NULL,
    minute TEXT NOT NULL,
    ip TEXT,
    page TEXT,
    client_id INTEGER,
    requests INTEGER NOT NULL DEFAULT 1,
    writes INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (user_id, minute)
  ) WITHOUT ROWID
`); } catch (e) { console.error('user_activity table failed:', e.message); }
try { db.exec('CREATE INDEX IF NOT EXISTS idx_user_activity_minute ON user_activity(minute)'); } catch {}
try { db.exec(`ALTER TABLE invoice_items ADD COLUMN service_date TEXT`); } catch {}
try { db.exec(`ALTER TABLE invoice_items ADD COLUMN gst_rate REAL DEFAULT 0`); } catch {}
try { db.exec(`ALTER TABLE invoice_items ADD COLUMN gst_amount REAL DEFAULT 0`); } catch {}
try { db.exec(`ALTER TABLE invoice_items ADD COLUMN gst_type TEXT DEFAULT 'GST'`); } catch {}

try { db.exec(`
  CREATE TABLE IF NOT EXISTS locations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    address TEXT NOT NULL,
    active INTEGER DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )
`); } catch {}
try { db.exec(`ALTER TABLE appointments ADD COLUMN location_id INTEGER REFERENCES locations(id)`); } catch {}

// Emergency contact + medical info
try { db.exec(`ALTER TABLE clients ADD COLUMN emergency_contact_name TEXT`); } catch {}
try { db.exec(`ALTER TABLE clients ADD COLUMN emergency_contact_phone TEXT`); } catch {}
try { db.exec(`ALTER TABLE clients ADD COLUMN emergency_contact_relationship TEXT`); } catch {}
try { db.exec(`ALTER TABLE clients ADD COLUMN diagnosis TEXT`); } catch {}
try { db.exec(`ALTER TABLE clients ADD COLUMN allergies TEXT`); } catch {}
try { db.exec(`ALTER TABLE clients ADD COLUMN regular_medication TEXT`); } catch {}
try { db.exec(`ALTER TABLE clients ADD COLUMN case_manager_name TEXT`); } catch {}
try { db.exec(`ALTER TABLE clients ADD COLUMN case_manager_organisation TEXT`); } catch {}
try { db.exec(`ALTER TABLE clients ADD COLUMN case_manager_phone TEXT`); } catch {}
try { db.exec(`ALTER TABLE clients ADD COLUMN case_manager_email TEXT`); } catch {}

try { db.exec(`
  CREATE TABLE IF NOT EXISTS funding_periods (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    client_id INTEGER NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
    funding_type TEXT NOT NULL,
    funds_manager_id INTEGER REFERENCES funds_managers(id),
    client_identifier TEXT,
    start_date TEXT NOT NULL,
    end_date TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )
`); } catch {}
try { db.exec(`
  CREATE TABLE IF NOT EXISTS funding_types (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    color TEXT DEFAULT 'gray',
    has_ndis_management INTEGER DEFAULT 0,
    active INTEGER DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )
`); } catch {}
try { db.exec(`ALTER TABLE funding_periods ADD COLUMN ndis_management TEXT`); } catch {}
try { db.exec(`ALTER TABLE funding_periods ADD COLUMN self_managed_email TEXT`); } catch {}
try { db.exec(`ALTER TABLE practitioners ADD COLUMN provider_number TEXT`); } catch {}
try { db.exec(`ALTER TABLE appointments ADD COLUMN late_cancel_pct REAL`); } catch {}
try { db.exec(`ALTER TABLE appointments ADD COLUMN late_cancel_billable INTEGER DEFAULT 0`); } catch {}
try { db.exec(`ALTER TABLE practitioners ADD COLUMN role TEXT DEFAULT 'practitioner'`); } catch {}
try { db.exec(`ALTER TABLE clients ADD COLUMN gender TEXT`); } catch {}
try { db.exec(`ALTER TABLE practitioners ADD COLUMN gender TEXT`); } catch {}
try { db.exec(`ALTER TABLE practitioners ADD COLUMN password_hash TEXT`); } catch {}
try { db.exec(`ALTER TABLE practitioners ADD COLUMN cal_token TEXT`); } catch {}
try { db.exec(`ALTER TABLE practitioners ADD COLUMN target_amount REAL`); } catch {}
try { db.exec(`ALTER TABLE practitioners ADD COLUMN target_period TEXT`); } catch {} // 'weekly' | 'fortnightly' | 'monthly'
// A practitioner's own secret ICS/webcal URL from an external calendar (Outlook "Publish a
// Calendar", Google Calendar's "Secret address in iCal format", iCloud public calendar link,
// etc.) — provider-agnostic, since they all serve the same RFC 5545 format. Synced periodically
// by server/services/calendarSync.js into practitioner_time_blocks so double-booking checks see
// external meetings too. synced_at/error are surfaced in the practitioner edit UI so a broken
// or stale link is visible rather than silently failing.
try { db.exec(`ALTER TABLE practitioners ADD COLUMN external_cal_url TEXT`); } catch {}
try { db.exec(`ALTER TABLE practitioners ADD COLUMN external_cal_synced_at TEXT`); } catch {}
try { db.exec(`ALTER TABLE practitioners ADD COLUMN external_cal_error TEXT`); } catch {}
try { db.exec(`
  CREATE TABLE IF NOT EXISTS push_tokens (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    practitioner_id INTEGER NOT NULL REFERENCES practitioners(id),
    token TEXT NOT NULL UNIQUE,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )
`); } catch {}
try { db.exec(`
  CREATE TABLE IF NOT EXISTS password_resets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    practitioner_id INTEGER NOT NULL REFERENCES practitioners(id),
    token TEXT NOT NULL UNIQUE,
    expires_at TEXT NOT NULL,
    used INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )
`); } catch {}

try { db.exec(`
  CREATE TABLE IF NOT EXISTS disciplines (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    active INTEGER DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )
`); } catch {}
try { db.exec(`ALTER TABLE practitioners ADD COLUMN discipline_id INTEGER REFERENCES disciplines(id)`); } catch {}
try { db.exec(`ALTER TABLE services ADD COLUMN discipline_id INTEGER REFERENCES disciplines(id)`); } catch {}
try { db.exec(`ALTER TABLE invoices ADD COLUMN appointment_id INTEGER REFERENCES appointments(id)`); } catch {}
try { db.exec(`ALTER TABLE invoices ADD COLUMN funds_manager_id INTEGER REFERENCES funds_managers(id)`); } catch {}
try { db.exec(`ALTER TABLE invoices ADD COLUMN practitioner_id INTEGER REFERENCES practitioners(id)`); } catch {}
try { db.exec(`ALTER TABLE invoices ADD COLUMN last_reminder_at TEXT`); } catch {}
try { db.exec(`ALTER TABLE invoices ADD COLUMN self_managed_email TEXT`); } catch {}
try { db.exec(`ALTER TABLE invoices ADD COLUMN reminder_count INTEGER DEFAULT 0`); } catch {}
try { db.exec(`ALTER TABLE invoices ADD COLUMN myob_exported_at TEXT`); } catch {}
try { db.exec(`ALTER TABLE appointments ADD COLUMN myob_exported_at TEXT`); } catch {}
try { db.exec(`ALTER TABLE appointments ADD COLUMN series_id INTEGER REFERENCES recurring_series(id)`); } catch {}

try { db.exec(`
  CREATE TABLE IF NOT EXISTS recurring_series (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    practitioner_id INTEGER NOT NULL REFERENCES practitioners(id),
    client_id INTEGER NOT NULL REFERENCES clients(id),
    location TEXT,
    location_id INTEGER,
    location_other TEXT,
    title TEXT,
    start_time TEXT NOT NULL,
    end_time TEXT NOT NULL,
    notes TEXT,
    freq TEXT NOT NULL,
    day_of_week INTEGER NOT NULL,
    end_type TEXT DEFAULT 'never',
    end_date TEXT,
    end_occurrences INTEGER,
    items_json TEXT,
    active INTEGER DEFAULT 1,
    generated_until TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )
`); } catch {}

try { db.exec(`
  CREATE TABLE IF NOT EXISTS recurring_series_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    series_id INTEGER NOT NULL REFERENCES recurring_series(id) ON DELETE CASCADE,
    action TEXT NOT NULL,
    details TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )
`); } catch {}
try { db.exec(`ALTER TABLE clients ADD COLUMN emergency_contact_email TEXT`); } catch {}
try { db.exec(`ALTER TABLE appointment_items ADD COLUMN notes_min INTEGER`); } catch {}
try { db.exec(`ALTER TABLE clients ADD COLUMN alert TEXT`); } catch {}
// Distinct from `active` — marks a client as dummy/test data rather than a real, historically
// deactivated client. Excluded from the client list entirely (not just the default Active
// filter), so genuine inactive clients stay visible for historical purposes.
try { db.exec(`ALTER TABLE clients ADD COLUMN is_test_data INTEGER DEFAULT 0`); } catch {}
try { db.exec(`ALTER TABLE appointments ADD COLUMN location_other TEXT`); } catch {}
try { db.exec(`ALTER TABLE appointments ADD COLUMN funding_period_id INTEGER REFERENCES funding_periods(id)`); } catch {}
try { db.exec(`ALTER TABLE appointment_items ADD COLUMN item_notes TEXT`); } catch {}
try { db.exec(`
  CREATE TABLE IF NOT EXISTS client_files (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    client_id INTEGER NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
    filename TEXT NOT NULL,
    original_name TEXT NOT NULL,
    size INTEGER,
    mime_type TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )
`); } catch {}
try { db.exec(`
  CREATE TABLE IF NOT EXISTS client_file_folders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    client_id INTEGER NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )
`); } catch {}
try { db.exec(`ALTER TABLE client_files ADD COLUMN folder_id INTEGER REFERENCES client_file_folders(id)`); } catch {}
try { db.exec(`ALTER TABLE client_files ADD COLUMN label TEXT`); } catch {}

try { db.exec(`
  CREATE TABLE IF NOT EXISTS session_notes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    appointment_id INTEGER REFERENCES appointments(id) ON DELETE SET NULL,
    client_id INTEGER NOT NULL REFERENCES clients(id),
    practitioner_id INTEGER REFERENCES practitioners(id),
    note TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )
`); } catch {}
try { db.exec(`ALTER TABLE session_notes ADD COLUMN archived INTEGER DEFAULT 0`); } catch {}
// Backs the per-appointment note-count subquery the calendar views use to show a "notes added" icon
try { db.exec(`CREATE INDEX idx_session_notes_appointment ON session_notes(appointment_id)`); } catch {}
try { db.exec(`
  CREATE TABLE IF NOT EXISTS session_note_files (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    session_note_id INTEGER NOT NULL REFERENCES session_notes(id) ON DELETE CASCADE,
    filename TEXT NOT NULL,
    original_name TEXT NOT NULL,
    size INTEGER,
    mime_type TEXT,
    label TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )
`); } catch {}

// Migrate case_notes → session_notes if the old table still exists
try {
  const hasOld = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='case_notes'").get();
  if (hasOld) {
    db.exec(`
      INSERT OR IGNORE INTO session_notes (id, appointment_id, client_id, practitioner_id, note, created_at)
      SELECT id, appointment_id, client_id, practitioner_id, note, created_at FROM case_notes;
      DROP TABLE case_notes;
    `);
  }
} catch {}

// Seed default settings
const defaults = {
  practice_name: 'My Therapy Practice',
  practice_email: '',
  practice_phone: '',
  practice_address: '',
  practice_abn: '',
  smtp_host: 'smtp.office365.com',
  smtp_port: '587',
  smtp_secure: '0',
  smtp_user: '',
  smtp_pass: '',
  smtp_from_name: '',
  smtp_from_email: '',
  invoice_counter: '1',
  tax_rate: '0.1',
  graph_tenant_id: '',
  graph_client_id: '',
  graph_client_secret: '',
  graph_mailbox: '',
  google_maps_api_key: '',
  bank_account_name: '',
  bank_bsb: '',
  bank_account_number: '',
  remittance_email: '',
  invoice_payment_terms_days: '14',
  invoice_reminder_interval_days: '7',
  agreement_reminder_interval_days: '3',
  agreement_reminder_duration_days: '10',
  invoicing_mode: 'generate',
  role_permissions: JSON.stringify({
    owner:        { calendar:true, clients:true, users:true, funds_managers:true, locations:true, services:true, invoices:true, settings:true, funding_periods:true, reports:true, email:true },
    admin:        { calendar:true, clients:true, users:true, funds_managers:true, locations:true, services:true, invoices:true, settings:false, funding_periods:true, reports:true, email:true },
    practitioner: { calendar:true, clients:true, users:false, funds_managers:false, locations:true, services:true, invoices:false, settings:false, funding_periods:false, reports:true, email:false },
    finance:      { calendar:false, clients:true, users:false, funds_managers:true, locations:false, services:true, invoices:true, settings:false, funding_periods:true, reports:true, email:false },
  }),
};

const insertSetting = db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)');
for (const [key, value] of Object.entries(defaults)) {
  insertSetting.run(key, value);
}

// Backfill the funding_periods permission key into an already-existing role_permissions row —
// INSERT OR IGNORE above only seeds a brand-new settings row, so a deployed instance's existing
// customized permissions need this key merged in without touching anything else already set.
{
  const FUNDING_PERIODS_DEFAULT = { owner: true, admin: true, practitioner: false, finance: true };
  const row = db.prepare("SELECT value FROM settings WHERE key = 'role_permissions'").get();
  if (row) {
    try {
      const perms = JSON.parse(row.value);
      let changed = false;
      for (const role of Object.keys(perms)) {
        if (perms[role].funding_periods === undefined) {
          perms[role].funding_periods = FUNDING_PERIODS_DEFAULT[role] ?? false;
          changed = true;
        }
      }
      if (changed) {
        db.prepare("UPDATE settings SET value = ? WHERE key = 'role_permissions'").run(JSON.stringify(perms));
      }
    } catch {}
  }
}

// Backfill the reports permission key the same way — new page, existing installs need it merged
// into their (possibly already-customized) role_permissions row.
{
  const REPORTS_DEFAULT = { owner: true, admin: true, practitioner: true, finance: true };
  const row = db.prepare("SELECT value FROM settings WHERE key = 'role_permissions'").get();
  if (row) {
    try {
      const perms = JSON.parse(row.value);
      let changed = false;
      for (const role of Object.keys(perms)) {
        if (perms[role].reports === undefined) {
          perms[role].reports = REPORTS_DEFAULT[role] ?? false;
          changed = true;
        }
      }
      if (changed) {
        db.prepare("UPDATE settings SET value = ? WHERE key = 'role_permissions'").run(JSON.stringify(perms));
      }
    } catch {}
  }
}

// Backfill the email permission key (Email page and clients' Communications tab, added
// 2026-10-01). Off for practitioners and finance until the practice decides otherwise.
{
  const EMAIL_DEFAULT = { owner: true, admin: true, practitioner: false, finance: false };
  const row = db.prepare("SELECT value FROM settings WHERE key = 'role_permissions'").get();
  if (row) {
    try {
      const perms = JSON.parse(row.value);
      let changed = false;
      for (const role of Object.keys(perms)) {
        if (perms[role].email === undefined) {
          perms[role].email = EMAIL_DEFAULT[role] ?? false;
          changed = true;
        }
      }
      if (changed) {
        db.prepare("UPDATE settings SET value = ? WHERE key = 'role_permissions'").run(JSON.stringify(perms));
      }
    } catch {}
  }
}

// Seed default funding types
const ftCount = db.prepare('SELECT COUNT(*) as c FROM funding_types').get().c;
if (ftCount === 0) {
  const ins = db.prepare('INSERT INTO funding_types (name, color, has_ndis_management) VALUES (?, ?, ?)');
  ins.run('NDIS', 'blue', 1);
  ins.run('Medicare', 'green', 0);
  ins.run('Private', 'purple', 0);
  ins.run('Aged Care', 'orange', 0);
  ins.run('Other', 'gray', 0);
}

// Seed default GST rate
const gstCount = db.prepare('SELECT COUNT(*) as c FROM gst_rates').get().c;
if (gstCount === 0) {
  db.prepare("INSERT INTO gst_rates (rate, effective_from) VALUES (0.1, '2000-07-01')").run();
}

// Seed default admin user (legacy users table — nothing signs in with it; the hash is of a random
// throwaway password so there is no known default).
const userCount = db.prepare('SELECT COUNT(*) as c FROM users').get().c;
if (userCount === 0) {
  const hash = bcrypt.hashSync(require('crypto').randomBytes(24).toString('hex'), 10);
  db.prepare("INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, 'admin')")
    .run('Administrator', 'admin@practice.com', hash);
}

// Ensure at least one practitioner can log in (owner role). Only happens on a brand-new install:
// a random one-time password is printed once so the installer can sign in and change it —
// never a fixed default anyone could guess.
const loginablePracs = db.prepare("SELECT COUNT(*) as c FROM practitioners WHERE password_hash IS NOT NULL").get().c;
if (loginablePracs === 0) {
  const initialPassword = require('crypto').randomBytes(9).toString('base64url');
  const hash = bcrypt.hashSync(initialPassword, 10);
  const firstPrac = db.prepare("SELECT id, first_name, last_name, email FROM practitioners WHERE active = 1 ORDER BY id LIMIT 1").get();
  if (firstPrac) {
    db.prepare("UPDATE practitioners SET password_hash = ?, role = 'owner' WHERE id = ?").run(hash, firstPrac.id);
    console.log(`Initial login set for ${firstPrac.first_name} ${firstPrac.last_name} (${firstPrac.email}) — one-time password: ${initialPassword} (change it after signing in)`);
  } else {
    db.prepare("INSERT INTO practitioners (first_name, last_name, email, role, password_hash) VALUES ('Admin', 'User', 'admin@practice.com', 'owner', ?)").run(hash);
    console.log(`Created initial admin practitioner admin@practice.com — one-time password: ${initialPassword} (change it after signing in)`);
  }
}

// Generate calendar tokens for practitioners that don't have one
const crypto = require('crypto');
const pracsWithoutToken = db.prepare("SELECT id FROM practitioners WHERE cal_token IS NULL").all();
for (const p of pracsWithoutToken) {
  db.prepare("UPDATE practitioners SET cal_token = ? WHERE id = ?").run(crypto.randomBytes(20).toString('hex'), p.id);
}

// Keep old tables (orphaned, harmless) so existing data isn't lost
db.exec(`
  CREATE TABLE IF NOT EXISTS report_templates (
    id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, description TEXT,
    sections TEXT NOT NULL DEFAULT '[]', created_by INTEGER, active INTEGER DEFAULT 1,
    created_at TEXT DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS client_reports (
    id INTEGER PRIMARY KEY AUTOINCREMENT, client_id INTEGER NOT NULL,
    practitioner_id INTEGER NOT NULL, template_id INTEGER, template_name TEXT,
    title TEXT NOT NULL, sections TEXT NOT NULL DEFAULT '[]', appointment_id INTEGER,
    created_at TEXT DEFAULT (datetime('now')), updated_at TEXT DEFAULT (datetime('now'))
  );
`);

// Communication & session note templates
db.exec(`
  CREATE TABLE IF NOT EXISTS templates (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    type TEXT NOT NULL,
    code TEXT UNIQUE,
    name TEXT NOT NULL,
    subject TEXT,
    body TEXT NOT NULL DEFAULT '',
    active INTEGER DEFAULT 1,
    is_system INTEGER DEFAULT 0,
    created_at TEXT DEFAULT (datetime('now'))
  );
`);

// Seed system email templates (INSERT OR IGNORE so edits are preserved)
const emailSeeds = [
  {
    code: 'appt_created_client',
    name: 'Appointment Confirmation (Client)',
    subject: 'Your appointment on {{appointment_date}}',
    body: '<p>Hi {{client_first_name}},</p><p>Your appointment has been scheduled.</p>{{appointment_details}}',
  },
  {
    code: 'appt_updated_client',
    name: 'Appointment Updated (Client)',
    subject: 'Appointment updated — {{appointment_date}}',
    body: '<p>Hi {{client_first_name}},</p><p>Your appointment details have been updated.</p>{{appointment_details}}',
  },
  {
    code: 'appt_cancelled_client',
    name: 'Appointment Cancelled (Client)',
    subject: 'Appointment cancelled — {{appointment_date}}',
    body: '<p>Hi {{client_first_name}},</p><p>Your appointment on <strong>{{appointment_date}}</strong> has been <strong style="color:#dc2626">cancelled</strong>. Please contact us if you have any questions.</p>{{late_cancellation_notice}}',
  },
  {
    code: 'appt_created_practitioner',
    name: 'Appointment Notification (Practitioner)',
    subject: 'New appointment: {{appointment_date}}',
    body: '<p>Hi {{practitioner_name}},</p><p>A new appointment has been scheduled for you.</p>{{appointment_details}}',
  },
  {
    code: 'appt_updated_practitioner',
    name: 'Appointment Updated (Practitioner)',
    subject: 'Appointment updated: {{appointment_date}}',
    body: '<p>Hi {{practitioner_name}},</p><p>An appointment has been updated.</p>{{appointment_details}}',
  },
  {
    code: 'appt_cancelled_practitioner',
    name: 'Appointment Cancelled (Practitioner)',
    subject: 'Appointment cancelled: {{appointment_date}}',
    body: '<p>Hi {{practitioner_name}},</p><p>The following appointment has been <strong style="color:#dc2626">cancelled</strong>.</p>{{appointment_details}}',
  },
  {
    code: 'invoice_email',
    name: 'Invoice Email',
    subject: 'Invoice {{invoice_number}}',
    body: '<p>Please find your invoice <strong>{{invoice_number}}</strong> attached.</p><p>Thank you.</p>',
  },
  {
    code: 'payment_reminder',
    name: 'Payment Reminder',
    subject: 'Payment Reminder — Invoice {{invoice_number}}',
    body: '<p>This is a friendly reminder that invoice <strong>{{invoice_number}}</strong> for <strong>${{invoice_total}}</strong> was due on <strong>{{due_date}}</strong> and remains unpaid.</p><p>Please arrange payment at your earliest convenience.</p><p>Thank you.</p>',
  },
  {
    code: 'session_note_email',
    name: 'Session Note Email',
    subject: 'Session notes for {{client_name}}',
    body: '<p>Hi {{recipient_name}},</p><p>Please find attached the session notes for {{client_name}} covering {{date_range}}.</p><p>Regards,<br>{{practitioner_name}}</p>',
  },
  {
    code: 'agreement_reminder',
    name: 'Agreement Signing Reminder',
    subject: 'Reminder: please sign — {{title}}',
    body: '<p>Hi {{client_first_name}},</p><p>This is a friendly reminder that your <strong>{{title}}</strong> is still awaiting your signature.</p><p>Please review and sign using the link below.</p><p><a href="{{signing_url}}">{{signing_url}}</a></p>',
  },
  {
    code: 'report_shared_draft',
    name: 'Report Shared (Draft)',
    subject: 'Your {{report_title}} is ready to preview',
    body: '<p>Hi {{client_first_name}},</p><p>A draft of your <strong>{{report_title}}</strong> is ready for you to look over. You can preview it using the link below — this is a preview version, and the same link will automatically show the finished report once it\'s released.</p><p><a href="{{report_link}}">{{report_link}}</a></p><p>Regards,<br>{{practitioner_name}}</p>',
  },
  {
    code: 'report_released',
    name: 'Report Released (Final)',
    subject: 'Your {{report_title}} is ready to download',
    body: '<p>Hi {{client_first_name}},</p><p>Your <strong>{{report_title}}</strong> is now finalised and ready to download using the link below.</p><p><a href="{{report_link}}">{{report_link}}</a></p><p><span data-var="attachments">{{attachments}}</span></p><p>Regards,<br>{{practitioner_name}}</p>',
  },
];
const seedStmt = db.prepare(`
  INSERT OR IGNORE INTO templates (type, code, name, subject, body, is_system)
  VALUES ('email', ?, ?, ?, ?, 1)
`);
for (const s of emailSeeds) seedStmt.run(s.code, s.name, s.subject, s.body);

// One-time backfill: append {{late_cancellation_notice}} to an already-seeded
// appt_cancelled_client row, but only if it still exactly matches the old default —
// never touch a practice's customized wording.
try {
  db.prepare(`
    UPDATE templates SET body = body || '{{late_cancellation_notice}}'
    WHERE code = 'appt_cancelled_client'
      AND body = '<p>Hi {{client_first_name}},</p><p>Your appointment on <strong>{{appointment_date}}</strong> has been <strong style="color:#dc2626">cancelled</strong>. Please contact us if you have any questions.</p>'
  `).run();
} catch {}

try { db.exec(`
  CREATE TABLE IF NOT EXISTS rate_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    funding_type_id INTEGER REFERENCES funding_types(id),
    discipline_id INTEGER REFERENCES disciplines(id),
    category TEXT NOT NULL,
    code TEXT NOT NULL,
    name TEXT NOT NULL,
    unit TEXT DEFAULT 'hour',
    rate REAL,
    active INTEGER DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )
`); } catch {}
try { db.exec(`ALTER TABLE invoice_items ADD COLUMN line_type TEXT DEFAULT 'service'`); } catch {}

// Partial unique indexes for duplicate prevention
try { db.exec(`CREATE UNIQUE INDEX idx_practitioners_email ON practitioners(email) WHERE email IS NOT NULL AND email != ''`); } catch {}
try { db.exec(`CREATE UNIQUE INDEX idx_clients_ndis ON clients(ndis_number) WHERE ndis_number IS NOT NULL AND ndis_number != ''`); } catch {}

// Rate periods — date-based pricing windows scoped to a funding type (NDIS, Aged Care, etc.),
// since different schemes revise their rates on different schedules. A service can have a rate
// row under multiple funding types at once (same clinical service, different scheme/rate/code).
try { db.exec(`
  CREATE TABLE IF NOT EXISTS rate_periods (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    funding_type_id INTEGER NOT NULL REFERENCES funding_types(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    start_date TEXT NOT NULL,
    end_date TEXT NOT NULL DEFAULT '9999-09-09',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )
`); } catch {}
try { db.exec(`CREATE INDEX idx_rate_periods_funding_type ON rate_periods(funding_type_id)`); } catch {}

try { db.exec(`
  CREATE TABLE IF NOT EXISTS service_rates (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    period_id INTEGER NOT NULL REFERENCES rate_periods(id) ON DELETE CASCADE,
    service_id INTEGER NOT NULL REFERENCES services(id) ON DELETE CASCADE,
    code TEXT,
    rate REAL NOT NULL DEFAULT 0,
    travel_code TEXT,
    travel_rate_per_hour REAL,
    km_code TEXT,
    km_rate REAL,
    notes_code TEXT,
    notes_rate REAL,
    cancel_code TEXT,
    gst_type TEXT DEFAULT 'GST',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )
`); } catch {}
try { db.exec(`CREATE INDEX idx_service_rates_period ON service_rates(period_id)`); } catch {}
try { db.exec(`CREATE UNIQUE INDEX idx_service_rates_period_service ON service_rates(period_id, service_id)`); } catch {}

// One-time migration from the old service-scoped service_rate_periods table (superseded — rates
// are now grouped by funding type). Maps existing services to a funding type by name prefix
// ("NDIS - ..." -> NDIS, "SaH - ..." -> Aged Care); anything else is left unassigned for manual
// setup via the funding type's rate management page. Guarded so it only ever runs once.
try {
  const hasOldTable = db.prepare("SELECT COUNT(*) AS c FROM sqlite_master WHERE type='table' AND name='service_rate_periods'").get().c > 0;
  const alreadyMigrated = db.prepare('SELECT COUNT(*) AS c FROM rate_periods').get().c > 0 || db.prepare('SELECT COUNT(*) AS c FROM service_rates').get().c > 0;
  if (hasOldTable && !alreadyMigrated) {
    const resolveFundingTypeName = name => {
      if (/^NDIS\b/i.test(name)) return 'NDIS';
      if (/^SaH\b/i.test(name)) return 'Aged Care';
      return null;
    };
    const oldRows = db.prepare('SELECT srp.*, s.name AS service_name FROM service_rate_periods srp JOIN services s ON s.id = srp.service_id').all();
    const findFundingType = db.prepare('SELECT id FROM funding_types WHERE name = ?');
    const findPeriod = db.prepare('SELECT id FROM rate_periods WHERE funding_type_id = ? AND start_date = ? AND end_date = ?');
    const insertPeriod = db.prepare('INSERT INTO rate_periods (funding_type_id, name, start_date, end_date) VALUES (?, ?, ?, ?)');
    const insertServiceRate = db.prepare(`
      INSERT INTO service_rates (period_id, service_id, code, rate, travel_code, travel_rate_per_hour, km_code, km_rate, notes_code, notes_rate, cancel_code, gst_type)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    db.transaction(() => {
      const periodCache = {};
      for (const row of oldRows) {
        const ftName = resolveFundingTypeName(row.service_name);
        if (!ftName) continue;
        const ft = findFundingType.get(ftName);
        if (!ft) continue;
        const key = `${ft.id}|${row.start_date}|${row.end_date}`;
        let periodId = periodCache[key];
        if (!periodId) {
          const existing = findPeriod.get(ft.id, row.start_date, row.end_date);
          periodId = existing ? existing.id : insertPeriod.run(ft.id, row.name, row.start_date, row.end_date).lastInsertRowid;
          periodCache[key] = periodId;
        }
        insertServiceRate.run(periodId, row.service_id, row.code, row.rate, row.travel_code, row.travel_rate_per_hour,
          row.km_code, row.km_rate, row.notes_code, row.notes_rate, row.cancel_code, row.gst_type);
      }
    })();
  }
} catch (e) { console.error('rate_periods migration failed:', e); }

try { db.exec('DROP TABLE IF EXISTS service_rate_periods'); } catch {}

// Digital service agreements — client_id + template scoped, signed via a public token link.
// Content is snapshotted to rendered_html once sent, same principle as invoice_items freezing
// unit_rate: later template/rate edits must never retroactively change something already sent.
try { db.exec(`
  CREATE TABLE IF NOT EXISTS agreements (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    client_id INTEGER NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
    template_id INTEGER REFERENCES templates(id),
    funding_type_id INTEGER REFERENCES funding_types(id),
    effective_date TEXT NOT NULL,
    title TEXT NOT NULL,
    rendered_html TEXT,
    status TEXT NOT NULL DEFAULT 'draft',
    signing_token TEXT UNIQUE,
    sent_at TEXT,
    viewed_at TEXT,
    signed_at TEXT,
    declined_at TEXT,
    signer_name TEXT,
    signer_email TEXT,
    signed_ip TEXT,
    signed_user_agent TEXT,
    pdf_path TEXT,
    created_by INTEGER REFERENCES practitioners(id),
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )
`); } catch {}
try { db.exec(`CREATE INDEX idx_agreements_client ON agreements(client_id)`); } catch {}
try { db.exec(`CREATE UNIQUE INDEX idx_agreements_token ON agreements(signing_token) WHERE signing_token IS NOT NULL`); } catch {}

// Pricing table rows for an agreement — parallel to invoice_items/appointment_items.
// description/code/unit_rate/line_total are snapshotted per row; service_id kept for reporting.
try { db.exec(`
  CREATE TABLE IF NOT EXISTS agreement_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    agreement_id INTEGER NOT NULL REFERENCES agreements(id) ON DELETE CASCADE,
    service_id INTEGER REFERENCES services(id),
    sort_order INTEGER NOT NULL DEFAULT 0,
    description TEXT NOT NULL,
    code TEXT,
    quantity REAL NOT NULL DEFAULT 1,
    unit_rate REAL NOT NULL DEFAULT 0,
    line_total REAL NOT NULL DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )
`); } catch {}
try { db.exec(`CREATE INDEX idx_agreement_items_agreement ON agreement_items(agreement_id)`); } catch {}

// Agreement template type — reuses the existing templates table (type='agreement') plus a flag
// telling the UI whether to show the pricing-table builder for agreements from this template.
try { db.exec(`ALTER TABLE templates ADD COLUMN has_pricing_table INTEGER DEFAULT 0`); } catch {}

// Agreement coverage window + optional budget cap (nullable — budget tracking is opt-in per
// agreement). end_date left blank means an open-ended agreement; budget spend is computed
// against [start_date, end_date-or-today] in server/services/budgets.js.
try { db.exec(`ALTER TABLE agreements ADD COLUMN start_date TEXT`); } catch {}
try { db.exec(`ALTER TABLE agreements ADD COLUMN end_date TEXT`); } catch {}
try { db.exec(`ALTER TABLE agreements ADD COLUMN budget_amount REAL`); } catch {}

// Signing reminder tracking — reminder_end_date is per-agreement (defaults computed from
// agreement_reminder_duration_days at finalize time, editable any time after via
// PATCH /agreements/:id/reminder-end-date); last_reminder_at/reminder_count mirror the
// existing invoices.last_reminder_at/reminder_count pattern used by sendOverdueReminders.
try { db.exec(`ALTER TABLE agreements ADD COLUMN reminder_end_date TEXT`); } catch {}
try { db.exec(`ALTER TABLE agreements ADD COLUMN last_reminder_at TEXT`); } catch {}
try { db.exec(`ALTER TABLE agreements ADD COLUMN reminder_count INTEGER DEFAULT 0`); } catch {}

// Strengthens the signing audit trail beyond "a name was typed": viewed_ip/viewed_user_agent
// capture the FIRST view (the moment the sent link was actually opened), kept alongside the
// existing signed_ip/signed_user_agent (captured at the sign action itself) so the two can be
// compared — the same device viewing and signing looks like one continuous real interaction; a
// mismatch is exactly the kind of thing that would need explaining if challenged. content_hash
// is a SHA-256 of the exact rendered_html at the moment of signing, so a disputed PDF can be
// proven byte-for-byte identical to what was actually signed, not edited afterward.
try { db.exec(`ALTER TABLE agreements ADD COLUMN viewed_ip TEXT`); } catch {}
try { db.exec(`ALTER TABLE agreements ADD COLUMN viewed_user_agent TEXT`); } catch {}
try { db.exec(`ALTER TABLE agreements ADD COLUMN content_hash TEXT`); } catch {}

// Agreements signed on paper rather than through the signing link: staff mark them signed by
// hand (POST /agreements/:id/mark-signed), which also stops the signing reminders. signed_method
// is 'manual' for those (NULL = signed online), signed_by is the staff member who marked it, and
// signed_copy_file_id points at the scanned copy in client_files, if one was uploaded.
try { db.exec(`ALTER TABLE agreements ADD COLUMN signed_method TEXT`); } catch {}
try { db.exec(`ALTER TABLE agreements ADD COLUMN signed_by INTEGER REFERENCES practitioners(id)`); } catch {}
try { db.exec(`ALTER TABLE agreements ADD COLUMN signed_copy_file_id INTEGER REFERENCES client_files(id) ON DELETE SET NULL`); } catch {}
// The pricing table's grand total as it was sent to the client (frozen with rendered_html), so the
// agreement screen can show it next to the linked budget's current amount. Agreements sent before
// this column existed get it read back from their frozen copy once.
try { db.exec(`ALTER TABLE agreements ADD COLUMN agreed_total REAL`); } catch {}
for (const a of db.prepare('SELECT id, rendered_html FROM agreements WHERE agreed_total IS NULL AND rendered_html IS NOT NULL').all()) {
  const m = a.rendered_html.match(/Grand Total<\/td>\s*<td[^>]*>\$([\d,]+\.\d{2})/i);
  if (m) db.prepare('UPDATE agreements SET agreed_total = ? WHERE id = ?').run(Number(m[1].replace(/,/g, '')), a.id);
}

const SERVICE_AGREEMENT_PLACEHOLDER_BODY =
  '<p>This Service Agreement is made between {{practice_name}} and {{client_name}} on {{date}}.</p>' +
  '<p>{{practice_name}} agrees to provide the services listed below to {{client_name}}, at the rates specified.</p>' +
  '{{pricing_table}}' +
  '<p>By signing below, {{client_name}} agrees to the terms of this Service Agreement.</p>';

const SERVICE_AGREEMENT_BODY = `
<p><strong>{{practice_name}} &ndash; ABN {{practice_abn}}</strong></p>
<p><strong>SERVICE AGREEMENT AND CONSENT</strong></p>
<p>Welcome to {{practice_name}}, your trusted therapy provider. We&rsquo;re delighted to have you as part of our community. As a participant in the National Disability Insurance Scheme (NDIS), we are here to provide you with Occupational Therapy services.</p>
<p>This agreement outlines our partnership, ensuring alignment with NDIS guidelines and your personal goals. You have the flexibility to cancel this agreement at any time by calling us at {{practice_phone}}. Our priority is to make your experience with us positive, supportive, and tailored to your needs.</p>
<p>We look forward to working together and making meaningful progress!</p>
<p><strong>About You</strong></p>
<p><strong>Your Name</strong> {{client_name}}</p>
<p><strong>Address</strong> {{client_address}}</p>
<p>Email Address {{client_email}} &nbsp; NDIS Number {{client_ndis_number}}</p>
<p><strong>Your Therapy Supports</strong></p>
<p>Here&rsquo;s how your funds will be allocated:</p>
{{pricing_table}}
<p><strong>Dates of the Plan</strong> {{plan_start_date}} to {{plan_end_date}}</p>
<p><strong>Dates of this Agreement</strong> {{agreement_start_date}} to {{agreement_end_date}}</p>
<p><strong>Travel</strong></p>
<p>Feel free to discuss your therapy session location with your therapist. Travel time will be charged to and from the appointment at the rate specified in the pricing table above. Kilometre charges also apply on top of travel time.</p>
<p><strong>Non-Face-to-Face Activities</strong></p>
<p>It&rsquo;s important to note that some activities, like creating resources and necessary report writing, are essential for helping you achieve your goals. We&rsquo;ll discuss these activities with you, seek your approval before proceeding, and keep you informed throughout. Remember, there&rsquo;ll be a charge for the practitioner&rsquo;s time to complete these activities, but it&rsquo;s all part of the personalised support to ensure you reach your milestones smoothly.</p>
<p><strong>How Therapy Support Payments Work</strong></p>
<p>Your therapy is planned to assist you in reaching your goals, and we want to ensure a clear and straightforward payment process. We use the current price outlined in this service agreement. If there are any changes to the pricing, we&rsquo;ll make sure to update you accordingly.</p>
<p>We&rsquo;re here to provide therapy within the agreed budget. It&rsquo;s your responsibility to ensure these funds are available in your NDIS plan and allocated for use with us.</p>
<p>If anything changes in your NDIS plan or if the therapy funds are used differently, let us know right away. If the funds are no longer available and therapy continues without notice, you&rsquo;d be responsible for covering the cost.</p>
<p>NDIS payments come in three options, and your plan will specify which one applies to you. Take a moment to indicate the preferred payment option on your plan. We&rsquo;re here to make the payment process as easy as possible as you work towards your goals!</p>
<p>&#9744; <strong>NDIA-Managed.</strong> The NDIA (National Disability Insurance Agency) will pay your support provider directly for these supports. This means the NDIA will pay {{practice_name}} directly for your therapy.</p>
<p>Please ensure that you&rsquo;ve added {{practice_name}} as an endorsed provider on the PACE system to enable us to claim payment for services delivered. If you&rsquo;re unsure how to do this, please call {{practice_name}} directly on {{practice_phone}} and we can assist you with this.</p>
<p>&#9744; <strong>Self-Managed.</strong> The NDIA will pay you directly for these supports. This means {{practice_name}} will send you an invoice which you will pay using the money given to you by the NDIA.</p>
<p>&#9744; <strong>Plan-Managed.</strong> The NDIA will pay your plan manager for these supports. {{practice_name}} will send invoices to your plan manager and they will then pay {{practice_name}}. The details for my plan manager are:</p>
<p><strong>Organisation</strong> {{funds_manager_name}}</p>
<p><strong>Contact Email</strong> {{funds_manager_email}} &nbsp; <strong>Contact Number</strong> {{funds_manager_phone}}</p>
<p><strong>Your Experience with {{practice_name}}</strong></p>
<ul>
<li>We&rsquo;ll only offer services approved by the NDIA.</li>
<li>You&rsquo;ll be an active decision maker about your services; your preferences matter to us.</li>
<li>We welcome you to include any others in your session if it&rsquo;s important to you.</li>
<li>We&rsquo;ll keep you in the loop about any changes, like a switch in therapist.</li>
<li>Your privacy matters: we seek your consent before sharing any information with a third party.</li>
<li>Your comfort and preferences matter to us. We strive to accommodate any access or cultural preferences you may have, such as language preferences.</li>
<li>Expect nothing less than politeness and respect in every interaction.</li>
<li>Your feedback is crucial; we&rsquo;re here to listen and support, whether positive or a complaint. It guides our continuous improvement to better improve your needs.</li>
<li>We keep detailed clinical notes about your therapy.</li>
<li>Travel costs will be calculated and charged according to the details in this agreement, and if there are any changes to pricing, we will always notify you before applying them.</li>
<li>We&rsquo;re sticklers for rules and laws.</li>
<li>We will respond to any incidents that have been reported to us within 48 hours.</li>
</ul>
<p><strong>Our Commitment to Continuous Support</strong></p>
<p>Ensuring your journey with us stays smooth is a top priority at {{practice_name}}. We&rsquo;re committed to providing consistent services, as we believe it&rsquo;s the key to reaching your goals. However, we understand that life can bring unexpected changes, such as a therapist&rsquo;s departure, illness, or unforeseen events like government restrictions or natural disasters.</p>
<p>If we anticipate any potential bumps in the road that might affect your services, our team will get in touch. Together, we can explore a few options based on your therapy plan:</p>
<ul>
<li>Shifting your appointment to a time that suits you better.</li>
<li>Changing the location of your session to slot you in with another fantastic therapist.</li>
<li>Adapting from a face-to-face session to teletherapy, as long as it&rsquo;s suitable for you and your therapist.</li>
</ul>
<p>To make sure everyone&rsquo;s on the same page, our practitioners keep detailed clinical notes that are shared within the team and accessible whenever you need them. We&rsquo;re here for you, come what may!</p>
<p><strong>Partnering for Better Support</strong></p>
<p>As a valued member of our community, your active collaboration is key to making everything run smoothly. Here&rsquo;s what we ask of you:</p>
<ul>
<li>Keep us in the loop if there are any changes to your NDIS plan or if you decide to step back from using the NDIS.</li>
<li>Let us know before arranging the same therapy services with another organisation.</li>
<li>Keep an eye on your NDIS therapy funds, and if there&rsquo;s a change from what we&rsquo;ve agreed here, let us know quickly.</li>
<li>Let us know if there are no funds available anymore.</li>
<li>Keep everyone safe! If there&rsquo;s anything that might pose a risk for our therapist during their visit, please let us know.</li>
<li>If there&rsquo;s an incident that occurs involving one of our services or if there&rsquo;s anything about our service that doesn&rsquo;t sit right with you, please tell us. Your feedback matters!</li>
<li>Just a gentle reminder to keep things polite and respectful in all our interactions.</li>
</ul>
<p>Thanks for your cooperation.</p>
<p><strong>Appointment Cancellations</strong></p>
<p>If you need to cancel an appointment, tell us at least two business days ahead (not counting weekends or public holidays), and you won&rsquo;t be charged a cancellation fee.</p>
<p>Late cancellations will incur a fee of the appointment duration if the therapist has not travelled to the appointment. Late cancellations for the appointment and travel will be charged if the therapist has arrived at the location and the service is cancelled.</p>
<p>We will notify you if we have charged for cancellation and discuss ways to minimise future cancellations. If you have any questions, contact {{practice_name}} on {{practice_phone}}.</p>
<p><strong>Making Changes to Your Service Agreement</strong></p>
<p>Please remember, you have the flexibility to adjust the hours allocated to your services in this agreement.</p>
<p>If you&rsquo;re thinking of making a change, please discuss with your therapist. They&rsquo;ll help you make the adjustments and record these changes on your file, keeping everything on the same page for you and your team.</p>
<p>By signing below, we&rsquo;re on the same page and agreeing to what&rsquo;s laid out in this document.</p>
<p>Please tick if yes:</p>
<p>&#9744; I&rsquo;ve understood and accepted the terms and conditions in this service agreement.</p>
<p>&#9744; I&rsquo;ve agreed to the collection, storage and sharing of my personal info.</p>
<p><strong>Name</strong> {{client_name}}</p>
<p><strong>Signature</strong> {{client_signature}}</p>
<p><strong>Date</strong> {{date}}</p>
<p><strong>{{practice_name}} Representative</strong></p>
<p><strong>Name</strong> {{practitioner_name}}</p>
<p><strong>Signature</strong> ____________________________________________________________</p>
<p><strong>Date</strong> {{date}}</p>
<p><strong>Contact Us</strong></p>
<p>We&rsquo;re here to help. Call us on {{practice_phone}} with any questions about this agreement.</p>
`.trim();

try {
  db.prepare(`
    INSERT OR IGNORE INTO templates (type, code, name, subject, body, is_system, has_pricing_table)
    VALUES ('agreement', 'service_agreement', 'Service Agreement', NULL, ?, 1, 1)
  `).run(SERVICE_AGREEMENT_BODY);
} catch {}

// One-time content upgrade for installs that already seeded the original placeholder body
// (guarded on an exact match so a practitioner's own edits are never overwritten).
try {
  db.prepare(`UPDATE templates SET body = ? WHERE code = 'service_agreement' AND body = ?`)
    .run(SERVICE_AGREEMENT_BODY, SERVICE_AGREEMENT_PLACEHOLDER_BODY);
} catch {}

// Form templates & responses — a buildable form module (sections of fields a practitioner
// assembles from a palette), modelled after the Splose form builder. Three fill contexts share
// these two tables:
//   1. In-app: practitioner fills a form against an existing client during a session
//      (client_id set at creation, no token needed).
//   2. Prefill link: sent to an existing client to fill in before their appointment
//      (client_id set, token generated) — same public-token trust model as
//      agreements.signing_token / the cal feed token.
//   3. Referral intake: a blank form sent to an external referrer with no client attached yet
//      (client_id NULL until a staff member reviews the submission and accepts it into a new
//      or existing client). The review/accept flow itself is NOT built yet, but client_id is
//      nullable and status already has 'accepted'/'declined' so it can be added later without
//      a schema change.
//
// form_templates.folder is an optional "/"-separated path (e.g. "OT Forms/Assessment Forms")
// used purely to group the template list into collapsible folders in the UI — a flat string on
// the row, not a separate table, matching this app's general "flat field over new abstraction
// table" preference. NULL/empty means ungrouped (shown at the top level). Depth is unlimited but
// the UI is only ever exercised with 1-2 levels in practice.
//
// schema_json on form_templates shapes as { sections: [{ id, title, fields: [...] }] }.
// Each field is { id, kind: 'smart'|'custom', type, label, required, options?, binding? }.
//   - kind:'custom' fields (statement, short_answer, paragraph, checkboxes, dropdown,
//     multiple_choice, page_break, file_upload) are pure content — their answers only ever
//     live in form_responses.answers_json.
//   - kind:'smart' fields carry a `binding` (e.g. 'client.first_name',
//     'funding_period.client_identifier', 'funding_period.ndis_management',
//     'funding_period.funding_type') naming the real column they're destined to write on
//     accept — not enforced by the DB, just the contract the (not-yet-built) accept step will
//     read. A 'funding_period.*' binding implies accept must create/update a funding_periods
//     row, not just the client row — this is why NDIS number/fund management aren't generic
//     text fields: this practice's funding model isn't NDIS-only, so "fund management" only
//     makes sense in the context of a specific funding_type that has_ndis_management=1.
// answers_json on form_responses is { [fieldId]: value }.
try { db.exec(`
  CREATE TABLE IF NOT EXISTS form_templates (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    description TEXT,
    schema_json TEXT NOT NULL DEFAULT '{"sections":[]}',
    active INTEGER DEFAULT 1,
    created_by INTEGER REFERENCES practitioners(id),
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )
`); } catch {}
try { db.exec(`ALTER TABLE form_templates ADD COLUMN folder TEXT`); } catch {}

try { db.exec(`
  CREATE TABLE IF NOT EXISTS form_responses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    form_template_id INTEGER NOT NULL REFERENCES form_templates(id),
    client_id INTEGER REFERENCES clients(id) ON DELETE SET NULL,
    token TEXT UNIQUE,
    status TEXT NOT NULL DEFAULT 'draft',
    answers_json TEXT NOT NULL DEFAULT '{}',
    created_by INTEGER REFERENCES practitioners(id),
    sent_at DATETIME,
    viewed_at DATETIME,
    submitted_at DATETIME,
    accepted_at DATETIME,
    accepted_by INTEGER REFERENCES practitioners(id),
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )
`); } catch {}
try { db.exec(`CREATE INDEX idx_form_responses_template ON form_responses(form_template_id)`); } catch {}
try { db.exec(`CREATE INDEX idx_form_responses_client ON form_responses(client_id)`); } catch {}
try { db.exec(`CREATE UNIQUE INDEX idx_form_responses_token ON form_responses(token) WHERE token IS NOT NULL`); } catch {}

// Per-funding-type form behaviour — lets the "Funding details" composite form field (see
// formFieldTypes.js on the client) show the right sub-fields for whichever funder is selected:
// identifier_label customizes what funding_periods.client_identifier is called (e.g. "NDIS
// number" vs "Medicare number" vs generic "Client ID"), show_period_dates controls whether
// Start/End date inputs appear for that type. Both default sensibly and are edited in
// Settings → Services & Rates → Funding Types (Services.jsx's FundingTypesTab).
try { db.exec(`ALTER TABLE funding_types ADD COLUMN identifier_label TEXT`); } catch {}
try { db.exec(`ALTER TABLE funding_types ADD COLUMN show_period_dates INTEGER DEFAULT 1`); } catch {}
try {
  const defaultLabels = { NDIS: 'NDIS number', Medicare: 'Medicare number' };
  const unlabeled = db.prepare('SELECT id, name FROM funding_types WHERE identifier_label IS NULL').all();
  const setLabel = db.prepare('UPDATE funding_types SET identifier_label = ? WHERE id = ?');
  for (const ft of unlabeled) setLabel.run(defaultLabels[ft.name] || 'Client ID', ft.id);
} catch {}

// Pending/tentative appointments — a slot held on the calendar (blocks double-booking, same as
// any non-cancelled status already does) while awaiting the client's confirmation, before it's
// flipped to 'scheduled'. appointments.status is free-text so no column change was needed there
// — 'pending' is just a new value. recurring_series.pending remembers that a whole series was
// booked tentatively, so generateForSeries() keeps stamping new occurrences 'pending' until the
// series itself is confirmed (see recurringSeries.js), at which point both this flag and every
// existing pending occurrence flip over together.
try { db.exec(`ALTER TABLE recurring_series ADD COLUMN pending INTEGER DEFAULT 0`); } catch {}

// Billing overrides — lets finance/owner/admin (the `invoices` permission) bill a line item as
// different hours/rate than what the practitioner actually booked, e.g. folding an inconsistent
// travel-time charge into a single billable unit for funders that require whole-unit billing.
// NULL means "no override, use quantity/unit_rate as booked" — only the session line is affected;
// travel/km/notes lines always use the raw booked values (see invoices.js's /generate route).
// billed_by/billed_at exist purely for the "Adjusted by X on Y" transparency note shown in
// AppointmentModal — not used in any billing calculation.
// IMPORTANT: appointments.js's PATCH /:id replaces appointment_items wholesale (delete+reinsert)
// whenever any item field changes, since items have no stable identity across edits. That route
// must re-apply an existing override onto the new row when it can confirm the same service_id —
// dropping it otherwise — or a routine unrelated edit would silently destroy a finance override.
try { db.exec(`ALTER TABLE appointment_items ADD COLUMN billed_quantity REAL`); } catch {}
try { db.exec(`ALTER TABLE appointment_items ADD COLUMN billed_unit_rate REAL`); } catch {}
try { db.exec(`ALTER TABLE appointment_items ADD COLUMN billed_by INTEGER REFERENCES practitioners(id)`); } catch {}
try { db.exec(`ALTER TABLE appointment_items ADD COLUMN billed_at DATETIME`); } catch {}

// MYOB reconciliation (manual CSV/Excel import until an API integration exists — see
// server/routes/myobSync.js). myob_invoice_number is set once by importing MYOB's TBSALE.csv
// (matched back to this appointment by client + service date + line-amount total); it's the
// join key for later, recurring imports of MYOB's invoice-status export, which set the rest.
// One invoice number can cover multiple appointments (e.g. several visits batched onto one
// invoice) — in that case every covered appointment carries the same invoice number and status.
try { db.exec(`ALTER TABLE appointments ADD COLUMN myob_invoice_number TEXT`); } catch {}
try { db.exec(`ALTER TABLE appointments ADD COLUMN myob_status TEXT`); } catch {}
try { db.exec(`ALTER TABLE appointments ADD COLUMN myob_amount_due REAL`); } catch {}
try { db.exec(`ALTER TABLE appointments ADD COLUMN myob_status_synced_at DATETIME`); } catch {}

// Separate travel/notes rate overrides — distinct from billed_quantity/billed_unit_rate above,
// which only ever affects the session line. A finance override to the session rate must NOT
// silently change what travel/km/notes bill at (they already never did, since those lines read
// travel_rate_per_hour/notes_rate with a fallback to the item's own raw unit_rate — never
// billed_unit_rate — but there was previously no way to deliberately override travel/notes
// pricing independently of the session). NULL means "use the normal rate resolution", same
// convention as billed_quantity/billed_unit_rate.
try { db.exec(`ALTER TABLE appointment_items ADD COLUMN billed_travel_rate REAL`); } catch {}
try { db.exec(`ALTER TABLE appointment_items ADD COLUMN billed_notes_rate REAL`); } catch {}
try { db.exec(`ALTER TABLE appointment_items ADD COLUMN billed_km_rate REAL`); } catch {}

// Client file reports — reports (finished clinical/assessment PDFs, authored externally in
// Word, uploaded as-is) live as ordinary client_files rows rather than a separate upload flow,
// so a document is never in two places at once. This side table adds only the report-specific
// fields onto an existing client_files row, 1:1. A preview_filename watermarked "DRAFT ONLY" is
// rendered server-side when a file is "shared as a draft report" — see
// server/services/reportRedact.js. status stays 'pending' until finance manually flips it to
// 'released' (no in-app payment tracking — MYOB reconciliation is external) — the public
// view_token link automatically starts serving the real client_files original once released,
// same link throughout. visible_pages: no longer used — since 2026-11-17 every page of the
// preview is readable, with "DRAFT ONLY" across it (it used to be how many pages weren't blurred).
try { db.exec(`
  CREATE TABLE IF NOT EXISTS client_file_reports (
    client_file_id INTEGER PRIMARY KEY REFERENCES client_files(id) ON DELETE CASCADE,
    status TEXT NOT NULL DEFAULT 'pending',
    view_token TEXT UNIQUE NOT NULL,
    preview_filename TEXT NOT NULL,
    visible_pages INTEGER NOT NULL DEFAULT 1,
    released_at TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )
`); } catch {}
try { db.exec(`CREATE UNIQUE INDEX idx_client_file_reports_token ON client_file_reports(view_token)`); } catch {}

// One-time migration off the short-lived standalone report_documents table (folded into
// client_files/client_file_reports above) — copies each row into a real client_files entry
// plus its report side-row, then drops the old table. Guarded on report_documents still
// existing, so this is a no-op — safe to leave in place — on every run after the first.
try {
  const oldTableExists = db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='report_documents'").get();
  if (oldTableExists) {
    const fs = require('fs');
    const uploadsDir = path.join(__dirname, '../uploads');
    const oldReports = db.prepare('SELECT * FROM report_documents').all();
    for (const r of oldReports) {
      let size = null;
      try { size = fs.statSync(path.join(uploadsDir, r.original_filename)).size; } catch {}
      const file = db.prepare(`
        INSERT INTO client_files (client_id, filename, original_name, size, mime_type, label, created_at)
        VALUES (?, ?, ?, ?, 'application/pdf', ?, ?)
      `).run(r.client_id, r.original_filename, `${r.title}.pdf`, size, r.title, r.created_at);
      db.prepare(`
        INSERT INTO client_file_reports (client_file_id, status, view_token, preview_filename, visible_pages, released_at, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(file.lastInsertRowid, r.status, r.view_token, r.preview_filename, r.visible_pages, r.released_at, r.created_at);
    }
    db.exec('DROP TABLE report_documents');
    if (oldReports.length) console.log(`Migrated ${oldReports.length} report_documents row(s) into client_files`);
  }
} catch (e) { console.error('report_documents migration failed:', e); }

// Client portal — a single durable per-client link (same bearer-token model as
// agreements.signing_token / practitioners.cal_token) showing every client_files row that has
// a client_file_reports entry, i.e. everything explicitly marked shareable for that client —
// see server/routes/clientPortal.js. Lazily generated on first request
// (clients.js's reset-portal-token), not backfilled for every client.
try { db.exec(`ALTER TABLE clients ADD COLUMN portal_token TEXT`); } catch {}
try { db.exec(`CREATE UNIQUE INDEX idx_clients_portal_token ON clients(portal_token) WHERE portal_token IS NOT NULL`); } catch {}

// Practitioner time blocks — deliberately a separate table from appointments, not an
// appointment row with a "don't bill this" flag. A block (training, leave, etc.) has no
// client, no funder, no billing items, and must never be reachable by invoice generation,
// MYOB export, or budget/spend calculations — the old workaround (a fake "Offline Time"
// client) kept leaking into those because it lived in the same table billing already queries.
// Putting blocks in their own table makes that leak structurally impossible: nothing in the
// billing pipeline ever queries this table, so nothing there needs to remember to exclude it.
try { db.exec(`
  CREATE TABLE IF NOT EXISTS practitioner_time_blocks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    practitioner_id INTEGER NOT NULL REFERENCES practitioners(id) ON DELETE CASCADE,
    start_time TEXT NOT NULL,
    end_time TEXT NOT NULL,
    reason TEXT,
    created_by INTEGER REFERENCES practitioners(id),
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )
`); } catch {}
try { db.exec(`CREATE INDEX idx_time_blocks_practitioner ON practitioner_time_blocks(practitioner_id, start_time)`); } catch {}
// NULL = created manually in the app (existing behaviour, untouched). 'external_sync' = written
// by server/services/calendarSync.js from a practitioner's external calendar feed — external_uid
// is that source event's ICS UID (recurring instances get a per-occurrence suffix), used to
// update/remove the right row on each re-sync rather than duplicating or orphaning blocks.
try { db.exec(`ALTER TABLE practitioner_time_blocks ADD COLUMN source TEXT`); } catch {}
try { db.exec(`ALTER TABLE practitioner_time_blocks ADD COLUMN external_uid TEXT`); } catch {}
try { db.exec(`CREATE INDEX idx_time_blocks_external_uid ON practitioner_time_blocks(practitioner_id, external_uid)`); } catch {}

// Budgets — decoupled from agreements (an agreement links to one or more, via
// agreement_budgets, rather than owning a single budget_amount itself). Scoped to one
// discipline per budget: a client getting both OT and Physio gets two separate budget rows,
// each independently tracked/alerted, since funding is genuinely split by discipline rather
// than one combined pool. Revising a budget (e.g. reducing sessions to fund more report
// writing) never edits an active row in place — it marks the old one 'inactive' and points
// superseded_by at the new row, preserving history instead of overwriting it.
try { db.exec(`
  CREATE TABLE IF NOT EXISTS budgets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    client_id INTEGER NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
    discipline_id INTEGER REFERENCES disciplines(id),
    start_date TEXT NOT NULL,
    end_date TEXT,
    total_amount REAL NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'active',
    notes TEXT,
    superseded_by INTEGER REFERENCES budgets(id),
    notified_75_at TEXT,
    notified_90_at TEXT,
    notified_100_at TEXT,
    created_by INTEGER REFERENCES practitioners(id),
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )
`); } catch {}
try { db.exec(`CREATE INDEX idx_budgets_client ON budgets(client_id)`); } catch {}
try { db.exec(`CREATE INDEX idx_budgets_status ON budgets(status)`); } catch {}

// Quoted/estimated line items for a budget — same session+travel+km+notes shape as
// appointment_items (so a line can be priced exactly the way a real appointment bills), plus
// a `sessions` multiplier since these represent an expected number of future occurrences over
// the budget period rather than one real booked appointment. Rates are snapshotted at add-time
// (matching appointment_items' own unit_rate snapshot convention) so an edited service_rates
// row later doesn't silently change an already-quoted budget total.
try { db.exec(`
  CREATE TABLE IF NOT EXISTS budget_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    budget_id INTEGER NOT NULL REFERENCES budgets(id) ON DELETE CASCADE,
    service_id INTEGER REFERENCES services(id),
    description TEXT NOT NULL,
    sessions REAL NOT NULL DEFAULT 1,
    unit_rate REAL NOT NULL DEFAULT 0,
    travel_time_to INTEGER,
    travel_time_from INTEGER,
    travel_rate_per_hour REAL,
    travel_km REAL,
    km_rate REAL,
    notes_min INTEGER,
    notes_rate REAL,
    line_total REAL NOT NULL DEFAULT 0,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )
`); } catch {}
try { db.exec(`CREATE INDEX idx_budget_items_budget ON budget_items(budget_id)`); } catch {}
// How long one session actually runs — defaults to the service's own default_duration at
// creation time but is editable per item, since a specific client may run longer/shorter
// sessions than the catalog standard. NULL (legacy rows created before this existed) is treated
// as 60 minutes everywhere it's read, matching the implicit "1 session = 1 hour" assumption
// budgets used before this column existed, so old totals are unaffected.
try { db.exec(`ALTER TABLE budget_items ADD COLUMN session_duration_min REAL`); } catch {}
// Rarely-used escape hatch: an appointment flagged here still bills normally and still counts in
// the Billing tab's billed-period totals, but is left out of every budget's spend/pct_used
// (and therefore the 75/90/100% alerts) — e.g. a session funded from somewhere other than the
// budget it would otherwise be counted against.
try { db.exec(`ALTER TABLE appointments ADD COLUMN exclude_from_budget INTEGER NOT NULL DEFAULT 0`); } catch {}

// An agreement can link to more than one budget (its OT items to the OT budget, its Physio
// items to the Physio budget) since a single agreement's pricing table isn't itself
// discipline-scoped.
try { db.exec(`
  CREATE TABLE IF NOT EXISTS agreement_budgets (
    agreement_id INTEGER NOT NULL REFERENCES agreements(id) ON DELETE CASCADE,
    budget_id INTEGER NOT NULL REFERENCES budgets(id) ON DELETE CASCADE,
    PRIMARY KEY (agreement_id, budget_id)
  )
`); } catch {}
// NULL = this link is the one currently powering the agreement's pricing table and spend
// tracking. Set when a practitioner explicitly switches an agreement over to a budget's revised
// successor (see POST /:id/budgets/:budgetId/switch) — the old row is kept, not deleted, so the
// agreement retains a permanent record of every budget version it was ever tracked against.
// Deliberately never set automatically by indexation (current_total_amount recompute) — only by
// an actual revision the practitioner has chosen to carry forward.
try { db.exec(`ALTER TABLE agreement_budgets ADD COLUMN superseded_at TEXT`); } catch {}

// One-time backfill: agreements created before the standalone budgets table existed stored
// their budget directly as agreements.budget_amount/start_date/end_date. Migrate each into a
// real budgets row (discipline_id left NULL — can't safely infer a single discipline from a
// legacy agreement's mixed pricing table, so it's flagged in `notes` for manual assignment)
// so existing client budget data isn't silently lost when the UI moves over to the new table.
// Strictly one-time, tracked by a settings flag: without it, deleting a migrated budget (which
// also removes its agreement_budgets link) made this recreate the budget on the next restart.
// A database that already has budgets ran this before the flag existed — just mark it done.
try {
  const alreadyDone = db.prepare(`SELECT 1 FROM settings WHERE key = 'legacy_agreement_budgets_migrated'`).get()
    || db.prepare(`SELECT 1 FROM budgets LIMIT 1`).get();
  const legacyAgreements = alreadyDone ? [] : db.prepare(`
    SELECT a.id, a.client_id, a.start_date, a.end_date, a.budget_amount, a.created_by
    FROM agreements a
    WHERE a.budget_amount IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM agreement_budgets ab WHERE ab.agreement_id = a.id)
  `).all();
  if (legacyAgreements.length) {
    const insertBudget = db.prepare(`
      INSERT INTO budgets (client_id, discipline_id, start_date, end_date, total_amount, status, notes, created_by)
      VALUES (?, NULL, ?, ?, ?, 'active', 'Migrated from agreement budget — assign a discipline and review.', ?)
    `);
    const linkBudget = db.prepare(`INSERT INTO agreement_budgets (agreement_id, budget_id) VALUES (?, ?)`);
    const migrate = db.transaction(rows => {
      for (const a of rows) {
        const { lastInsertRowid } = insertBudget.run(a.client_id, a.start_date || null, a.end_date || null, a.budget_amount, a.created_by || null);
        linkBudget.run(a.id, lastInsertRowid);
      }
    });
    migrate(legacyAgreements);
  }
  db.prepare(`INSERT OR REPLACE INTO settings (key, value) VALUES ('legacy_agreement_budgets_migrated', ?)`).run(new Date().toISOString());
} catch {}

// Live-rate-tracking figure (see server/lib/billing.js's computeBudgetItemLiveTotal) is now
// computed once nightly and stored here, rather than recomputed from scratch on every read —
// the underlying rates it depends on only change a handful of times a year (NDIS indexation),
// so recomputing per-item on every page load bought nothing. Initialized to total_amount at
// creation/revision time so it's never null for a freshly created budget; refreshed nightly by
// refreshBudgetCurrentTotals() in server/services/budgets.js for every active budget.
try { db.exec(`ALTER TABLE budgets ADD COLUMN current_total_amount REAL`); } catch {}
try { db.exec(`UPDATE budgets SET current_total_amount = total_amount WHERE current_total_amount IS NULL`); } catch {}

// One-time fix: existing "Service Agreement" templates (created before agreement_start_date/
// agreement_end_date existed as real template vars) have the end date hardcoded as a blank
// underscore line rather than substituted from agreement.end_date. Safe to run on every boot —
// no-ops once the replacement has happened.
try {
  db.prepare(`UPDATE templates SET body = REPLACE(body, '{{date}} to _________', '{{agreement_start_date}} to {{agreement_end_date}}') WHERE type = 'agreement' AND body LIKE '%{{date}} to _________%'`).run();
} catch {}

// One-time fix: the client's signature line was static blank underscores — replace with the
// {{client_signature}} variable (left unsubstituted by renderAgreementContent, filled in by
// signAgreement.js at sign time) so the actual signature shows up in the signature space rather
// than only in the separate "SIGNED" audit footer. Matched on the surrounding {{client_name}}
// context so only the client's line changes, not the practice representative's identical-looking
// blank line just below it.
try {
  db.prepare(`
    UPDATE templates SET body = REPLACE(
      body,
      '{{client_name}}</p><p><br></p><p><strong>Signature</strong> ____________________________________________________________</p>',
      '{{client_name}}</p><p><br></p><p><strong>Signature</strong> {{client_signature}}</p>'
    ) WHERE type = 'agreement' AND body LIKE '%{{client_name}}</p><p><br></p><p><strong>Signature</strong> ____________________________________________________________</p>%'
  `).run();
} catch {}

// Page count of a shared PDF, stored when its preview is generated, so the "pages shown in full"
// choice can be capped at what the document actually has. NULL for images and for shares made
// before this existed (filled in the next time their visible pages are edited).
try { db.exec(`ALTER TABLE client_file_reports ADD COLUMN page_count INTEGER`); } catch {}
// 'watermark' = the preview is the "DRAFT ONLY" copy; NULL = an older blurred preview not yet remade
// (services/reportShare.js upgradeOldPreviews); 'error' = the remake failed.
try { db.exec(`ALTER TABLE client_file_reports ADD COLUMN preview_style TEXT`); } catch {}

// Report billing — a report the practitioner bills progressively while writing it. Each "log
// hours" entry is a real completed appointment (appointments.billable_report_id) so the existing
// MYOB export, TBSALE invoice linking, invoice-status sync and budget spend all handle it with no
// special cases; this table only holds what's report-level. Named billable_reports because
// client_reports is already taken by the old, unmounted clinical-report-writer tables above.
// status: in_progress → uploaded (file attached, client not yet emailed) → draft_sent (client has
// the “DRAFT ONLY” preview link) → released. notify_to/notify_cc (JSON arrays) remember who the draft
// email went to, so the automatic release email goes to the same people.
try { db.exec(`
  CREATE TABLE IF NOT EXISTS billable_reports (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    client_id INTEGER NOT NULL REFERENCES clients(id),
    practitioner_id INTEGER NOT NULL REFERENCES practitioners(id),
    funding_period_id INTEGER REFERENCES funding_periods(id),
    service_id INTEGER NOT NULL REFERENCES services(id),
    title TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'in_progress',
    client_file_id INTEGER REFERENCES client_files(id) ON DELETE SET NULL,
    notify_to TEXT,
    notify_cc TEXT,
    released_at TEXT,
    created_by INTEGER REFERENCES practitioners(id),
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )
`); } catch {}
try { db.exec(`CREATE INDEX idx_billable_reports_client ON billable_reports(client_id)`); } catch {}
try { db.exec(`ALTER TABLE appointments ADD COLUMN billable_report_id INTEGER REFERENCES billable_reports(id)`); } catch {}
// Cumulative — "the report is now 80% done", not "this entry was 30% of it".
try { db.exec(`ALTER TABLE appointments ADD COLUMN report_progress_pct INTEGER`); } catch {}
try { db.exec(`CREATE INDEX idx_appointments_billable_report ON appointments(billable_report_id)`); } catch {}
// A calendar appointment billed for report work before the Reports tab existed (or billed from
// the calendar by habit) can be linked to a report afterwards. It then counts as one of the
// report's entries (progress, release, overdue alerts) and leaves the calendar like any other
// report entry. report_linked_at marks these so the link can be undone.
try { db.exec(`ALTER TABLE appointments ADD COLUMN report_linked_at TEXT`); } catch {}
try { db.exec(`ALTER TABLE appointments ADD COLUMN report_linked_by INTEGER REFERENCES practitioners(id)`); } catch {}
// In-system report writing (prototype, 2026-09-25). One working draft per report, saved whole by
// the editor's autosave. `revision` goes up on every save; a save must name the revision it
// started from, so two open copies can't silently overwrite each other. Snapshots are a rolling
// history (at most one per 10 minutes, last 30 kept) to get back text that was deleted by mistake.
// Where each person's cursor was in a report when they last worked on it, so reopening the report
// (on any computer) puts them back there. pos = ProseMirror document position.
try { db.exec(`
  CREATE TABLE IF NOT EXISTS report_cursors (
    billable_report_id INTEGER NOT NULL REFERENCES billable_reports(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES practitioners(id),
    pos INTEGER NOT NULL,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (billable_report_id, user_id)
  )
`); } catch {}
try { db.exec(`
  CREATE TABLE IF NOT EXISTS report_drafts (
    billable_report_id INTEGER PRIMARY KEY REFERENCES billable_reports(id) ON DELETE CASCADE,
    content TEXT NOT NULL,
    revision INTEGER NOT NULL DEFAULT 1,
    word_count INTEGER,
    updated_by INTEGER REFERENCES practitioners(id),
    updated_at TEXT NOT NULL
  )
`); } catch {}
try { db.exec(`
  CREATE TABLE IF NOT EXISTS report_draft_snapshots (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    billable_report_id INTEGER NOT NULL REFERENCES billable_reports(id) ON DELETE CASCADE,
    content TEXT NOT NULL,
    revision INTEGER NOT NULL,
    word_count INTEGER,
    saved_by INTEGER REFERENCES practitioners(id),
    saved_at TEXT NOT NULL
  )
`); } catch {}
try { db.exec(`CREATE INDEX idx_report_draft_snapshots_report ON report_draft_snapshots(billable_report_id, saved_at)`); } catch {}
// Report templates for in-system writing (TipTap JSON, same format as report_drafts.content).
// Named report_doc_templates because report_templates is the old, unmounted clinical-report table.
// A new report started from a template gets a copy of its content as its first draft.
try { db.exec(`
  CREATE TABLE IF NOT EXISTS report_doc_templates (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    description TEXT,
    content TEXT NOT NULL,
    active INTEGER NOT NULL DEFAULT 1,
    created_by INTEGER REFERENCES practitioners(id),
    updated_by INTEGER REFERENCES practitioners(id),
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )
`); } catch {}
try { db.exec(`ALTER TABLE billable_reports ADD COLUMN template_id INTEGER REFERENCES report_doc_templates(id)`); } catch {}
// One starter template so there's something to pick (and copy) straight away.
try {
  if (!db.prepare('SELECT 1 FROM report_doc_templates LIMIT 1').get()) {
    const text = t => ({ type: 'text', text: t });
    const field = key => ({ type: 'clientField', attrs: { key } });
    const para = (content = [], textAlign = null) => ({ type: 'paragraph', attrs: { textAlign }, content });
    const cell = content => ({ type: 'tableCell', attrs: { colspan: 1, rowspan: 1, colwidth: null }, content: [para(content)] });
    const row = (label, value) => ({ type: 'tableRow', content: [cell([{ ...text(label), marks: [{ type: 'bold' }] }]), cell(value)] });
    const h = (level, t, textAlign = null) => ({ type: 'heading', attrs: { level, textAlign }, content: [text(t)] });
    const doc = { type: 'doc', content: [
      para([{ type: 'practiceLogo' }], 'center'),
      { type: 'heading', attrs: { level: 1, textAlign: 'center' }, content: [field('report_title')] },
      para([],'center'),
      { type: 'table', content: [
        row('Client name', [field('client_name')]),
        row('Date of birth', [field('client_dob')]),
        row('NDIS number', [field('funding_number')]),
        row('Plan dates', [field('plan_dates')]),
        row('Report date', [field('today')]),
        row('Prepared by', [field('practitioner_name')]),
        row('Position', [field('practitioner_title')]),
        row('Provider number', [field('provider_number')]),
      ] },
      para([field('practice_contact')], 'center'),
      { type: 'pageBreak' },
      h(2, 'Background'), para(),
      h(2, 'Assessment'), para(),
      h(2, 'Recommendations'), para(),
    ] };
    db.prepare('INSERT INTO report_doc_templates (name, description, content) VALUES (?, ?, ?)')
      .run('Standard report', 'Cover page with logo, title and client details, then Background / Assessment / Recommendations.', JSON.stringify(doc));
  }
} catch (e) { console.error('Seeding report template failed:', e.message); }
// The first seed had "Prepared by: <name>, <title>" — a stray comma when the practitioner has no
// title. Split into its own Position row, only where that row is still exactly as seeded.
try {
  const text = t => ({ type: 'text', text: t });
  const field = key => ({ type: 'clientField', attrs: { key } });
  const para = content => ({ type: 'paragraph', attrs: { textAlign: null }, content });
  const cell = content => ({ type: 'tableCell', attrs: { colspan: 1, rowspan: 1, colwidth: null }, content: [para(content)] });
  const row = (label, value) => ({ type: 'tableRow', content: [cell([{ ...text(label), marks: [{ type: 'bold' }] }]), cell(value)] });
  const oldRow = JSON.stringify(row('Prepared by', [field('practitioner_name'), text(', '), field('practitioner_title')]));
  const newRows = JSON.stringify(row('Prepared by', [field('practitioner_name')])) + ',' + JSON.stringify(row('Position', [field('practitioner_title')]));
  for (const t of db.prepare('SELECT id, content FROM report_doc_templates WHERE instr(content, ?) > 0').all(oldRow)) {
    db.prepare('UPDATE report_doc_templates SET content = ? WHERE id = ?').run(t.content.split(oldRow).join(newRows), t.id);
  }
} catch (e) { console.error('Updating report template failed:', e.message); }
// The first seed's contact line was "name · phone · email" typed around three fields — stray
// separators when the phone or email isn't set. Swap in the practice_contact field (which leaves
// blanks out), only where that line is still exactly as seeded.
try {
  const text = t => ({ type: 'text', text: t });
  const field = key => ({ type: 'clientField', attrs: { key } });
  const para = (content, textAlign) => ({ type: 'paragraph', attrs: { textAlign }, content });
  const oldLine = JSON.stringify(para([field('practice_name'), text(' · '), field('practice_phone'), text(' · '), field('practice_email')], 'center'));
  const newLine = JSON.stringify(para([field('practice_contact')], 'center'));
  // Same for "Plan dates: start – end" — a lone dash when the funding period has no dates.
  const oldDates = JSON.stringify([field('plan_start'), text(' – '), field('plan_end')]);
  const newDates = JSON.stringify([field('plan_dates')]);
  for (const [from, to] of [[oldLine, newLine], [oldDates, newDates]]) {
    for (const t of db.prepare('SELECT id, content FROM report_doc_templates WHERE instr(content, ?) > 0').all(from)) {
      db.prepare('UPDATE report_doc_templates SET content = ? WHERE id = ?').run(t.content.split(from).join(to), t.id);
    }
  }
} catch (e) { console.error('Updating report template contact line failed:', e.message); }
// Committed versions of written reports. Committing freezes the text AND the field values
// (client name, DOB, …) as they were at that moment, makes the PDF (stored as a client file) and
// locks the report; unlocking to revise records who, when and why on the version being revised.
try { db.exec(`
  CREATE TABLE IF NOT EXISTS report_versions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    billable_report_id INTEGER NOT NULL REFERENCES billable_reports(id) ON DELETE CASCADE,
    version INTEGER NOT NULL,
    content TEXT NOT NULL,
    fields TEXT NOT NULL,
    word_count INTEGER,
    page_count INTEGER,
    client_file_id INTEGER REFERENCES client_files(id) ON DELETE SET NULL,
    committed_by INTEGER REFERENCES practitioners(id),
    committed_at TEXT NOT NULL,
    unlocked_by INTEGER REFERENCES practitioners(id),
    unlocked_at TEXT,
    unlock_reason TEXT,
    UNIQUE (billable_report_id, version)
  )
`); } catch {}
try { db.exec(`ALTER TABLE billable_reports ADD COLUMN doc_locked INTEGER NOT NULL DEFAULT 0`); } catch {}
// Where each report billing entry's MYOB CSV is emailed. Comma-separated, may be several.
try { db.prepare("INSERT OR IGNORE INTO settings (key, value) VALUES ('accounts_email', '')").run(); } catch {}


// Indexes for the busiest lookups (added 2026-09-29 after a 100x-data load test: without them the
// MYOB Invoices screen and the daily budget alerts read every appointment for each row/budget).
for (const sql of [
  'CREATE INDEX IF NOT EXISTS idx_appointments_start ON appointments(start_time)',
  'CREATE INDEX IF NOT EXISTS idx_appointments_client_start ON appointments(client_id, start_time)',
  'CREATE INDEX IF NOT EXISTS idx_appointments_practitioner_start ON appointments(practitioner_id, start_time)',
  'CREATE INDEX IF NOT EXISTS idx_appointments_myob_invoice ON appointments(myob_invoice_number)',
  'CREATE INDEX IF NOT EXISTS idx_appointment_items_appointment ON appointment_items(appointment_id)',
  'CREATE INDEX IF NOT EXISTS idx_funding_periods_client ON funding_periods(client_id)',
  'CREATE INDEX IF NOT EXISTS idx_clients_name ON clients(first_name, last_name)',
  'CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at)',
  'CREATE INDEX IF NOT EXISTS idx_audit_logs_entity ON audit_logs(entity_type, entity_id, created_at)',
]) { try { db.exec(sql); } catch (e) { console.error('Index creation failed:', e.message); } }

// Set when a report whose billed entries were all voided is deleted — the row stays so those
// voided entries keep their billable_report_id (routes/billableReports.js DELETE /:id).
try { db.exec(`ALTER TABLE billable_reports ADD COLUMN deleted_at TEXT`); } catch {}

// Documents (quotes, doctors' reports…) to send with a report when it's released. The document
// itself lives in the client's Files tab; this only points at it, so removing it from the report
// leaves the file, and deleting the file takes it off the report.
try { db.exec(`
  CREATE TABLE IF NOT EXISTS billable_report_attachments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    billable_report_id INTEGER NOT NULL REFERENCES billable_reports(id) ON DELETE CASCADE,
    client_file_id INTEGER NOT NULL REFERENCES client_files(id) ON DELETE CASCADE,
    added_by INTEGER REFERENCES practitioners(id),
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (billable_report_id, client_file_id)
  )
`); } catch {}

// Password reset tokens are stored hashed since 2026-09-29 (routes/auth.js). Hash any links issued
// before that once, so they keep working until they expire.
if (!db.prepare("SELECT 1 FROM settings WHERE key = 'password_resets_hashed'").get()) {
  const crypto = require('crypto');
  db.transaction(() => {
    const upd = db.prepare('UPDATE password_resets SET token = ? WHERE id = ?');
    for (const r of db.prepare('SELECT id, token FROM password_resets').all()) {
      upd.run(crypto.createHash('sha256').update(r.token).digest('hex'), r.id);
    }
    db.prepare("INSERT INTO settings (key, value) VALUES ('password_resets_hashed', '1')").run();
  })();
}

// Report attachments (2026-10-28): the "Report Released (Final)" email lists the documents sent with
// the report. Add the {{attachments}} field to the existing template once — just before the
// sign-off ("Regards…" / "Kind regards…") if there is one, else at the end. Left alone if someone
// has already placed it.
if (!db.prepare("SELECT 1 FROM settings WHERE key = 'report_released_attachments_field'").get()) {
  db.transaction(() => {
    const t = db.prepare("SELECT id, body FROM templates WHERE code = 'report_released'").get();
    if (t && !/\{\{attachments\}\}/.test(t.body || '')) {
      const field = '<p><span data-var="attachments">{{attachments}}</span></p>';
      const body = t.body || '';
      const at = body.search(/<p[^>]*>\s*(kind\s+)?regards\b/i);
      db.prepare('UPDATE templates SET body = ? WHERE id = ?').run(at >= 0 ? body.slice(0, at) + field + body.slice(at) : body + field, t.id);
    }
    db.prepare("INSERT INTO settings (key, value) VALUES ('report_released_attachments_field', '1')").run();
  })();
}

// Client contacts (added 2026-10-01) — any number of people attached to a client: parents,
// carers, support coordinators, school, health professionals. Replaces the single flat
// emergency_contact_* / case_manager_* fields, which are kept and re-derived from this table
// (services/clientContacts.js syncLegacyFields) so older readers such as the mobile app keep
// working. Removing a contact only sets active = 0.
try { db.exec(`
  CREATE TABLE IF NOT EXISTS client_contacts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    client_id INTEGER NOT NULL REFERENCES clients(id),
    role TEXT NOT NULL DEFAULT 'other',
    name TEXT NOT NULL,
    relationship TEXT,
    organisation TEXT,
    email TEXT,
    phone TEXT,
    notes TEXT,
    is_emergency INTEGER NOT NULL DEFAULT 0,
    is_primary INTEGER NOT NULL DEFAULT 0,
    active INTEGER NOT NULL DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )
`); } catch {}
try { db.exec('CREATE INDEX IF NOT EXISTS idx_client_contacts_client ON client_contacts(client_id)'); } catch {}
// Incoming email will be matched to clients by sender address.
try { db.exec('CREATE INDEX IF NOT EXISTS idx_client_contacts_email ON client_contacts(email COLLATE NOCASE)'); } catch {}

// One-time: copy each client's flat emergency contact and case manager into client_contacts.
// Tracked by a settings flag so it never runs twice (a contact removed later isn't re-created).
if (!db.prepare("SELECT 1 FROM settings WHERE key = 'client_contacts_migrated'").get()) {
  const FAMILY = /^(mother|mum|mom|father|dad|parent|guardian|son|daughter|brother|sister|wife|husband|partner|spouse|grand(mother|father|ma|pa)|nan|nanna|aunt|auntie|uncle|cousin|niece|nephew|step.*)$/i;
  const clean = v => (v == null ? '' : String(v).trim());
  db.transaction(() => {
    const ins = db.prepare(`
      INSERT INTO client_contacts (client_id, role, name, relationship, organisation, email, phone, is_emergency)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const c of db.prepare('SELECT * FROM clients').all()) {
      const ecName = clean(c.emergency_contact_name), ecPhone = clean(c.emergency_contact_phone), ecEmail = clean(c.emergency_contact_email);
      if (ecName || ecPhone || ecEmail) {
        const rel = clean(c.emergency_contact_relationship);
        const role = FAMILY.test(rel) ? 'family' : /carer/i.test(rel) ? 'carer' : 'other';
        ins.run(c.id, role, ecName || 'Emergency contact', rel || null, null, ecEmail || null, ecPhone || null, 1);
      }
      const cmName = clean(c.case_manager_name), cmPhone = clean(c.case_manager_phone), cmEmail = clean(c.case_manager_email);
      if (cmName || cmPhone || cmEmail) {
        ins.run(c.id, 'support_coordinator', cmName || 'Support coordinator', null, clean(c.case_manager_organisation) || null, cmEmail || null, cmPhone || null, 0);
      }
    }
    db.prepare("INSERT INTO settings (key, value) VALUES ('client_contacts_migrated', '1')").run();
  })();
}

// ─── Email (added 2026-10-01) ─────────────────────────────────────────────────
// Every email in the practice mailbox is copied here (services/mailSync.js) and filed against
// clients. The original .eml, the HTML body and attachments live in mail storage
// (services/mailStore.js — S3 in production); this table holds the text for search and AI.
try { db.exec(`
  CREATE TABLE IF NOT EXISTS email_messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    mailbox TEXT NOT NULL,
    dedup_key TEXT NOT NULL,              -- the email's Message-ID, or graph:<id> when it has none
    graph_id TEXT,                        -- immutable Graph id in the mailbox (NULL once removed there)
    graph_folder TEXT,                    -- Graph folder id where it was last seen
    graph_folder_name TEXT,               -- that folder's path, e.g. "Inbox/Katie Smith"
    internet_message_id TEXT,
    conversation_id TEXT,
    in_reply_to TEXT,
    references_header TEXT,
    direction TEXT NOT NULL,              -- in | out
    from_address TEXT,
    from_name TEXT,
    to_json TEXT,                         -- [{name, address}]
    cc_json TEXT,
    bcc_json TEXT,
    reply_to_json TEXT,
    subject TEXT,
    snippet TEXT,
    body_text TEXT,
    body_html_key TEXT,                   -- sanitised HTML in mail storage
    sent_at TEXT,                         -- ISO UTC
    received_at TEXT,                     -- ISO UTC
    has_attachments INTEGER NOT NULL DEFAULT 0,
    eml_key TEXT NOT NULL,
    eml_size INTEGER,
    eml_sha256 TEXT NOT NULL,
    is_read INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'unfiled', -- unfiled | filed | not_client
    not_client_reason TEXT,
    filed_at DATETIME,
    filed_by INTEGER REFERENCES practitioners(id),
    mailbox_removed_at DATETIME,          -- no longer in any synced folder (deleted there); our copy stays
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (mailbox, dedup_key)
  )
`); } catch {}
try { db.exec(`
  CREATE TABLE IF NOT EXISTS email_attachments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    message_id INTEGER NOT NULL REFERENCES email_messages(id),
    filename TEXT,
    content_type TEXT,
    size INTEGER,
    content_id TEXT,                      -- for inline images referenced as cid: in the HTML
    is_inline INTEGER NOT NULL DEFAULT 0,
    storage_key TEXT NOT NULL,
    sha256 TEXT NOT NULL
  )
`); } catch {}
// Which clients an email is filed against. One email can belong to several clients. Unlinking
// sets removed_at rather than deleting the row.
try { db.exec(`
  CREATE TABLE IF NOT EXISTS email_message_clients (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    message_id INTEGER NOT NULL REFERENCES email_messages(id),
    client_id INTEGER NOT NULL REFERENCES clients(id),
    method TEXT NOT NULL,                 -- manual | thread | outbound
    note TEXT,
    linked_by INTEGER REFERENCES practitioners(id),
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    removed_at DATETIME,
    removed_by INTEGER REFERENCES practitioners(id)
  )
`); } catch {}
// Clients suggested for an unfiled email, shown pre-ticked in the filing picker.
try { db.exec(`
  CREATE TABLE IF NOT EXISTS email_link_suggestions (
    message_id INTEGER NOT NULL REFERENCES email_messages(id),
    client_id INTEGER NOT NULL REFERENCES clients(id),
    reason TEXT NOT NULL,                 -- thread | contact | client_email | funds_manager | folder
    detail TEXT,
    PRIMARY KEY (message_id, client_id, reason)
  )
`); } catch {}
// Where the sync has got to in each mailbox folder (Graph delta link).
try { db.exec(`
  CREATE TABLE IF NOT EXISTS email_sync_state (
    mailbox TEXT NOT NULL,
    folder TEXT NOT NULL,                 -- Graph folder id
    folder_name TEXT,
    next_link TEXT,                       -- mid-way through a pass: resume from here
    delta_link TEXT,                      -- pass complete: ask for changes since
    initial_done_at DATETIME,
    last_run_at DATETIME,
    last_success_at DATETIME,
    last_error TEXT,
    PRIMARY KEY (mailbox, folder)
  )
`); } catch {}
// Emails the sync couldn't copy. After a few attempts it moves on so one bad email can't
// block the rest; these are listed for a manual retry.
try { db.exec(`
  CREATE TABLE IF NOT EXISTS email_sync_failures (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    mailbox TEXT NOT NULL,
    folder TEXT NOT NULL,
    graph_id TEXT NOT NULL,
    subject TEXT,
    error TEXT,
    attempts INTEGER NOT NULL DEFAULT 1,
    first_failed_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    last_failed_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    skipped INTEGER NOT NULL DEFAULT 0,
    resolved_at DATETIME,
    UNIQUE (mailbox, graph_id)
  )
`); } catch {}
for (const sql of [
  'CREATE INDEX IF NOT EXISTS idx_email_messages_status ON email_messages(status, received_at)',
  'CREATE INDEX IF NOT EXISTS idx_email_messages_conversation ON email_messages(conversation_id)',
  'CREATE INDEX IF NOT EXISTS idx_email_messages_imid ON email_messages(internet_message_id)',
  'CREATE INDEX IF NOT EXISTS idx_email_messages_graph ON email_messages(mailbox, graph_id)',
  'CREATE INDEX IF NOT EXISTS idx_email_attachments_message ON email_attachments(message_id)',
  'CREATE INDEX IF NOT EXISTS idx_email_message_clients_message ON email_message_clients(message_id)',
  'CREATE INDEX IF NOT EXISTS idx_email_message_clients_client ON email_message_clients(client_id, removed_at)',
  'CREATE INDEX IF NOT EXISTS idx_clients_email ON clients(email COLLATE NOCASE)',
]) { try { db.exec(sql); } catch (e) { console.error('Index creation failed:', e.message); } }
// 'marketing' (newsletter/bulk headers) or 'automated' (no-reply style sender): a hint to mark it
// Newsletter / marketing.
try { db.exec('ALTER TABLE email_messages ADD COLUMN auto_hint TEXT'); } catch {}
try { db.exec('CREATE INDEX IF NOT EXISTS idx_email_messages_from ON email_messages(from_address COLLATE NOCASE)'); } catch {}
// Email tags (added 2026-10-01): what an email is about (Invoice / payment, Referral, Report…),
// separate from which clients it's filed to — an email can have both, and several of each.
// `key` marks the built-in tags the suggestion rules know about; staff can add their own.
try { db.exec(`
  CREATE TABLE IF NOT EXISTS email_tags (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    key TEXT UNIQUE,
    name TEXT NOT NULL UNIQUE COLLATE NOCASE,
    color TEXT NOT NULL DEFAULT 'gray',
    active INTEGER NOT NULL DEFAULT 1,
    sort_order INTEGER NOT NULL DEFAULT 100,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )
`); } catch {}
try { db.exec(`
  CREATE TABLE IF NOT EXISTS email_message_tags (
    message_id INTEGER NOT NULL REFERENCES email_messages(id),
    tag_id INTEGER NOT NULL REFERENCES email_tags(id),
    added_by INTEGER REFERENCES practitioners(id),
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (message_id, tag_id)
  )
`); } catch {}
try { db.exec(`
  CREATE TABLE IF NOT EXISTS email_tag_suggestions (
    message_id INTEGER NOT NULL REFERENCES email_messages(id),
    tag_id INTEGER NOT NULL REFERENCES email_tags(id),
    reason TEXT NOT NULL,                 -- subject | body | attachment | newsletter | history
    detail TEXT,
    strong INTEGER NOT NULL DEFAULT 0,    -- 1 = start selected when filing
    PRIMARY KEY (message_id, tag_id, reason)
  )
`); } catch {}
try { db.exec('CREATE INDEX IF NOT EXISTS idx_email_message_tags_tag ON email_message_tags(tag_id)'); } catch {}
{
  const ins = db.prepare('INSERT OR IGNORE INTO email_tags (key, name, color, sort_order) VALUES (?, ?, ?, ?)');
  [
    ['invoice', 'Invoice / payment', 'green'], ['referral', 'Referral / enquiry', 'purple'], ['appointment', 'Appointment / scheduling', 'blue'],
    ['report', 'Report', 'indigo'], ['equipment', 'Quote / equipment', 'teal'], ['funding', 'Plan / funding', 'amber'],
    ['admin', 'Practice admin', 'gray'], ['supplier', 'Supplier', 'orange'], ['ndis', 'NDIS / general', 'yellow'],
    ['marketing', 'Newsletter / marketing', 'pink'], ['spam', 'Spam', 'red'],
  ].forEach(([key, name, color], i) => ins.run(key, name, color, (i + 1) * 10));
}
// One-time: the old single "not client-related" reason becomes the matching tag.
if (!db.prepare("SELECT 1 FROM settings WHERE key = 'email_reasons_to_tags'").get()) {
  db.transaction(() => {
    const tagId = key => db.prepare('SELECT id FROM email_tags WHERE key = ?').get(key)?.id;
    const add = db.prepare('INSERT OR IGNORE INTO email_message_tags (message_id, tag_id, added_by) VALUES (?, ?, ?)');
    for (const m of db.prepare("SELECT id, not_client_reason, filed_by FROM email_messages WHERE not_client_reason IS NOT NULL AND not_client_reason != 'other'").all()) {
      const id = tagId(m.not_client_reason);
      if (id) add.run(m.id, id, m.filed_by);
    }
    db.prepare("INSERT INTO settings (key, value) VALUES ('email_reasons_to_tags', '1')").run();
  })();
}
// Sending email from Therapy (added 2026-10-01). Files attached while writing an email are
// uploaded first (email_uploads, stored in mail storage). Pressing Send puts the email in the
// outbox with a short delay (Undo); a worker sends it through the practice mailbox
// (services/mailSend.js).
try { db.exec(`
  CREATE TABLE IF NOT EXISTS email_uploads (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    filename TEXT NOT NULL,
    content_type TEXT,
    size INTEGER NOT NULL,
    storage_key TEXT NOT NULL,
    created_by INTEGER REFERENCES practitioners(id),
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )
`); } catch {}
try { db.exec(`
  CREATE TABLE IF NOT EXISTS email_outbox (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    mailbox TEXT NOT NULL,
    payload TEXT NOT NULL,                -- JSON: mode, source id, recipients, subject, html, uploads, clients, tags
    send_at TEXT NOT NULL,                -- ISO UTC
    status TEXT NOT NULL DEFAULT 'pending', -- pending | sending | sent | failed | cancelled
    attempts INTEGER NOT NULL DEFAULT 0,
    error TEXT,
    sent_message_id INTEGER REFERENCES email_messages(id),
    created_by INTEGER REFERENCES practitioners(id),
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )
`); } catch {}
try { db.exec('CREATE INDEX IF NOT EXISTS idx_email_outbox_status ON email_outbox(status, send_at)'); } catch {}
// The sent email's Message-ID — if filing it straight after sending fails, the sync files it
// when it copies it in from Sent Items.
try { db.exec('ALTER TABLE email_outbox ADD COLUMN internet_message_id TEXT'); } catch {}
// 1 = sent at a chosen later time (Scheduled tab) rather than after the few-second Undo delay.
try { db.exec('ALTER TABLE email_outbox ADD COLUMN scheduled INTEGER NOT NULL DEFAULT 0'); } catch {}
try { db.exec('ALTER TABLE practitioners ADD COLUMN email_signature TEXT'); } catch {}
// Each person's new-email alerts (JSON, routes/email.js ALERT_DEFAULTS); NULL = the defaults.
try { db.exec('ALTER TABLE practitioners ADD COLUMN email_alerts TEXT'); } catch {}
// Full-text search over emails (subject, people, body), kept in step by triggers.
try { db.exec(`
  CREATE VIRTUAL TABLE IF NOT EXISTS email_fts USING fts5(
    subject, people, body_text, content='', contentless_delete=1, tokenize='unicode61 remove_diacritics 2'
  )
`); } catch (e) { console.error('email_fts creation failed:', e.message); }
try { db.exec(`
  CREATE TRIGGER IF NOT EXISTS email_messages_fts_insert AFTER INSERT ON email_messages BEGIN
    INSERT INTO email_fts (rowid, subject, people, body_text) VALUES (
      new.id, new.subject,
      COALESCE(new.from_name, '') || ' ' || COALESCE(new.from_address, '') || ' ' || COALESCE(new.to_json, '') || ' ' || COALESCE(new.cc_json, ''),
      new.body_text);
  END
`); } catch (e) { console.error('email_fts trigger failed:', e.message); }

// Merging duplicate client records (added 2026-10-01, services/clientMerge.js). The duplicate
// keeps its row, marked merged_into the kept client, and disappears from lists and pickers; what
// was moved is recorded in client_merges so a merge can be undone.
try { db.exec('ALTER TABLE clients ADD COLUMN merged_into INTEGER REFERENCES clients(id)'); } catch {}
try { db.exec('ALTER TABLE clients ADD COLUMN merged_at DATETIME'); } catch {}
try { db.exec(`
  CREATE TABLE IF NOT EXISTS client_merges (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    source_id INTEGER NOT NULL REFERENCES clients(id),
    target_id INTEGER NOT NULL REFERENCES clients(id),
    moved TEXT NOT NULL,                  -- JSON: { table: [row ids] } plus what else changed
    source_was_active INTEGER NOT NULL,
    merged_by INTEGER REFERENCES practitioners(id),
    merged_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    undone_at DATETIME,
    undone_by INTEGER REFERENCES practitioners(id)
  )
`); } catch {}

// Tasks (added 2026-10-01, services/tasks.js): the team's to-do list. A task usually follows one
// email conversation (several emails), or is created by hand. Status: todo (on us), waiting (on
// someone else, with a follow-up date), done. Every change is recorded in task_events.
try { db.exec(`
  CREATE TABLE IF NOT EXISTS tasks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    next_step TEXT,
    status TEXT NOT NULL DEFAULT 'todo',  -- todo | waiting | done
    assigned_to INTEGER REFERENCES practitioners(id),
    follow_up_at TEXT,                    -- YYYY-MM-DD (local): a waiting task comes back to To do then
    source TEXT NOT NULL DEFAULT 'manual',  -- manual | email
    created_by INTEGER REFERENCES practitioners(id),
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    done_at DATETIME,
    done_by INTEGER REFERENCES practitioners(id)
  )
`); } catch {}
// Priority (urgent | high | normal | low) and an optional due date (YYYY-MM-DD, local), set by staff.
try { db.exec("ALTER TABLE tasks ADD COLUMN priority TEXT NOT NULL DEFAULT 'normal'"); } catch {}
try { db.exec('ALTER TABLE tasks ADD COLUMN due_at TEXT'); } catch {}
try { db.exec(`
  CREATE TABLE IF NOT EXISTS task_clients (
    task_id INTEGER NOT NULL REFERENCES tasks(id),
    client_id INTEGER NOT NULL REFERENCES clients(id),
    PRIMARY KEY (task_id, client_id)
  )
`); } catch {}
try { db.exec(`
  CREATE TABLE IF NOT EXISTS task_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    task_id INTEGER NOT NULL REFERENCES tasks(id),
    kind TEXT NOT NULL,                   -- created | email_in | email_out | status | assigned | edited | note | follow_up | clients
    detail TEXT,
    message_id INTEGER REFERENCES email_messages(id),
    actor_id INTEGER REFERENCES practitioners(id), -- NULL = done automatically
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )
`); } catch {}
try { db.exec('ALTER TABLE email_messages ADD COLUMN task_id INTEGER REFERENCES tasks(id)'); } catch {}
for (const sql of [
  'CREATE INDEX IF NOT EXISTS idx_tasks_status ON tasks(status, follow_up_at)',
  'CREATE INDEX IF NOT EXISTS idx_task_events_task ON task_events(task_id, id)',
  'CREATE INDEX IF NOT EXISTS idx_task_clients_client ON task_clients(client_id)',
  'CREATE INDEX IF NOT EXISTS idx_email_messages_task ON email_messages(task_id)',
]) { try { db.exec(sql); } catch (e) { console.error('Index creation failed:', e.message); } }
// Defaults: file an email automatically when its client is certain; when someone moves an email out
// of the Outlook Inbox, leave its task alone (set to '1' to mark the task done).
try { db.prepare("INSERT OR IGNORE INTO settings (key, value) VALUES ('email_auto_file', '1')").run(); } catch {}
try { db.prepare("INSERT OR IGNORE INTO settings (key, value) VALUES ('tasks_done_when_left_inbox', '0')").run(); } catch {}
try { db.prepare("INSERT OR IGNORE INTO settings (key, value) VALUES ('tasks_follow_up_days', '3')").run(); } catch {}

// The New view works like an inbox: every incoming email stays there until a person deals with it
// (files it, replies or forwards, or marks it Done). Automatic filing doesn't count.
try { db.exec('ALTER TABLE email_messages ADD COLUMN actioned_at DATETIME'); } catch {}
try { db.exec('ALTER TABLE email_messages ADD COLUMN actioned_by INTEGER REFERENCES practitioners(id)'); } catch {}
try { db.exec('CREATE INDEX IF NOT EXISTS idx_email_messages_new ON email_messages(direction, actioned_at, received_at)'); } catch {}
// Only mail from when the inbox started counts (the copied-in history isn't a to-do list): the
// moment task tracking began, or now.
try { db.prepare("INSERT OR IGNORE INTO settings (key, value) SELECT 'email_new_since', COALESCE((SELECT value FROM settings WHERE key = 'tasks_started_at'), ?)").run(new Date().toISOString()); } catch {}
// One-time, when New is introduced: email a person already filed, or replied to / forwarded from
// Therapy, has been dealt with.
try {
  if (!db.prepare("SELECT 1 FROM settings WHERE key = 'email_new_backfilled'").get()) {
    db.transaction(() => {
      db.prepare("UPDATE email_messages SET actioned_at = COALESCE(filed_at, CURRENT_TIMESTAMP), actioned_by = filed_by WHERE actioned_at IS NULL AND direction = 'in' AND filed_by IS NOT NULL").run();
      for (const o of db.prepare("SELECT created_by, payload FROM email_outbox WHERE status = 'sent'").all()) {
        let src = null; try { src = JSON.parse(o.payload).source_id; } catch {}
        if (src) db.prepare('UPDATE email_messages SET actioned_at = CURRENT_TIMESTAMP, actioned_by = ? WHERE id = ? AND actioned_at IS NULL').run(o.created_by, src);
      }
      db.prepare("INSERT INTO settings (key, value) VALUES ('email_new_backfilled', '1')").run();
    })();
  }
} catch {}

// Undo for email filing (routes/email.js): what the emails looked like just before a filing.
try { db.exec(`
  CREATE TABLE IF NOT EXISTS email_filing_undo (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER REFERENCES practitioners(id),
    snapshot_json TEXT NOT NULL,
    used_at DATETIME,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )
`); } catch {}

// Ask (services/ask.js): questions answered by Claude from the records. A conversation keeps the
// full model exchange (messages_json, needed to ask follow-ups) and the questions and answers
// shown on screen (turns_json). ask_usage records every model call's tokens and cost, for the
// monthly spending limit.
try { db.exec(`
  CREATE TABLE IF NOT EXISTS ask_conversations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES practitioners(id),
    client_id INTEGER REFERENCES clients(id),  -- asked from a client's page
    title TEXT,
    messages_json TEXT NOT NULL,
    turns_json TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )
`); } catch {}
try { db.exec('CREATE INDEX IF NOT EXISTS idx_ask_conversations_user ON ask_conversations(user_id, updated_at)'); } catch {}
try { db.exec('ALTER TABLE ask_conversations ADD COLUMN model TEXT'); } catch {} // the model a conversation started on; follow-ups stay on it
try { db.exec("ALTER TABLE ask_conversations ADD COLUMN status TEXT NOT NULL DEFAULT 'done'"); } catch {} // 'answering' while a question is being worked out
// Which clients an Ask conversation is filed to: the client it was asked from ('started'),
// clients whose records its answers cited ('cited'), or added by a person ('manual'). Filed
// conversations show on the client's Communications tab to everyone with Ask access.
try { db.exec(`
  CREATE TABLE IF NOT EXISTS ask_conversation_clients (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    conversation_id INTEGER NOT NULL REFERENCES ask_conversations(id),
    client_id INTEGER NOT NULL REFERENCES clients(id),
    method TEXT NOT NULL,
    added_by INTEGER REFERENCES practitioners(id),
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    removed_at DATETIME,
    removed_by INTEGER REFERENCES practitioners(id)
  )
`); } catch {}
try { db.exec('CREATE INDEX IF NOT EXISTS idx_ask_conv_clients_client ON ask_conversation_clients(client_id, removed_at)'); } catch {}
try { db.exec('CREATE INDEX IF NOT EXISTS idx_ask_conv_clients_conv ON ask_conversation_clients(conversation_id)'); } catch {}
try { db.exec(`
  CREATE TABLE IF NOT EXISTS ask_usage (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    conversation_id INTEGER REFERENCES ask_conversations(id),
    user_id INTEGER REFERENCES practitioners(id),
    model TEXT,
    input_tokens INTEGER, output_tokens INTEGER, cache_write_tokens INTEGER, cache_read_tokens INTEGER,
    cost_usd REAL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )
`); } catch {}
try { db.exec('CREATE INDEX IF NOT EXISTS idx_ask_usage_created ON ask_usage(created_at)'); } catch {}
try { db.prepare("INSERT OR IGNORE INTO settings (key, value) VALUES ('ask_model', 'au.anthropic.claude-sonnet-5')").run(); } catch {}
try { db.prepare("INSERT OR IGNORE INTO settings (key, value) VALUES ('ask_monthly_limit_usd', '20')").run(); } catch {}
try { db.prepare("INSERT OR IGNORE INTO settings (key, value) VALUES ('ask_effort', 'low')").run(); } catch {}

// AI foundation (services/ai/): every AI call from any feature goes through one gateway and is
// logged in ai_usage (tokens, cost, how long, whether it worked), so spending can be seen and
// limited per feature. Ask's earlier ask_usage rows are copied in once.
try { db.exec(`
  CREATE TABLE IF NOT EXISTS ai_usage (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    feature TEXT NOT NULL,            -- 'ask', later 'email_filing', 'drafts', ...
    task TEXT,                        -- finer detail within the feature
    model TEXT,
    user_id INTEGER REFERENCES practitioners(id),
    ref_type TEXT, ref_id INTEGER,    -- what it was for, e.g. ('ask_conversation', 12)
    job_id INTEGER,                   -- set when run by the background queue
    input_tokens INTEGER DEFAULT 0, output_tokens INTEGER DEFAULT 0, cache_write_tokens INTEGER DEFAULT 0, cache_read_tokens INTEGER DEFAULT 0,
    cost_usd REAL DEFAULT 0,
    duration_ms INTEGER,
    ok INTEGER NOT NULL DEFAULT 1,
    error TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )
`); } catch {}
try { db.exec('CREATE INDEX IF NOT EXISTS idx_ai_usage_feature_created ON ai_usage(feature, created_at)'); } catch {}
try { db.exec('CREATE INDEX IF NOT EXISTS idx_ai_usage_created ON ai_usage(created_at)'); } catch {}
if (db.prepare("SELECT value FROM settings WHERE key = 'ai_usage_backfilled'").get()?.value !== '1') {
  db.transaction(() => {
    db.exec(`INSERT INTO ai_usage (feature, model, user_id, ref_type, ref_id, input_tokens, output_tokens, cache_write_tokens, cache_read_tokens, cost_usd, created_at)
      SELECT 'ask', model, user_id, 'ask_conversation', conversation_id, COALESCE(input_tokens,0), COALESCE(output_tokens,0), COALESCE(cache_write_tokens,0), COALESCE(cache_read_tokens,0), COALESCE(cost_usd,0), created_at FROM ask_usage`);
    db.prepare("INSERT INTO settings (key, value) VALUES ('ai_usage_backfilled', '1') ON CONFLICT(key) DO UPDATE SET value = excluded.value").run();
  })();
}
// Which model each tier uses (services/ai/models.js). Features ask for a tier, not a model, so a
// model can be swapped in one place.
try { db.prepare("INSERT OR IGNORE INTO settings (key, value) VALUES ('ai_tier_models', '{}')").run(); } catch {}
try { db.prepare("INSERT OR IGNORE INTO settings (key, value) VALUES ('ai_monthly_limit_usd', '0')").run(); } catch {} // all AI features together; 0 = no overall limit

// Background jobs (services/ai/jobs.js): AI and document work done outside a person's request,
// with retries. A dedupe_key stops the same work being queued twice while it's waiting or running.
try { db.exec(`
  CREATE TABLE IF NOT EXISTS ai_jobs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    kind TEXT NOT NULL,
    payload_json TEXT NOT NULL DEFAULT '{}',
    dedupe_key TEXT,
    status TEXT NOT NULL DEFAULT 'queued',  -- queued | running | done | failed
    priority INTEGER NOT NULL DEFAULT 0,    -- higher first
    attempts INTEGER NOT NULL DEFAULT 0,
    max_attempts INTEGER NOT NULL DEFAULT 3,
    run_after DATETIME DEFAULT CURRENT_TIMESTAMP,
    started_at DATETIME,
    finished_at DATETIME,
    last_error TEXT,
    result_json TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )
`); } catch {}
try { db.exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_ai_jobs_dedupe ON ai_jobs(dedupe_key) WHERE dedupe_key IS NOT NULL AND status IN ('queued', 'running')"); } catch {}
try { db.exec('CREATE INDEX IF NOT EXISTS idx_ai_jobs_pick ON ai_jobs(status, run_after, priority)'); } catch {}

// Text taken out of documents (services/documentText.js): client files, session-note files, email
// attachments and documents inside backup zips. Read once and kept, for Ask and later AI features.
// status: 'ok' (text found), 'none' (a type that can't be read, or no text in it), 'error'.
try { db.exec(`
  CREATE TABLE IF NOT EXISTS document_texts (
    key TEXT PRIMARY KEY,             -- 'file-12', 'notefile-3', 'att-88', 'zip-158-12', 'zip-158-list'
    status TEXT NOT NULL,
    text TEXT,
    chars INTEGER DEFAULT 0,
    error TEXT,
    extracted_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )
`); } catch {}

// Backfill the templates permission key (added 2026-10-06): who can create and edit all templates
// (email, session note, agreement, form, report). Starts on for owners and admins; a role that had
// the earlier report_templates permission keeps that choice.
{
  const row = db.prepare("SELECT value FROM settings WHERE key = 'role_permissions'").get();
  if (row) {
    try {
      const perms = JSON.parse(row.value);
      let changed = false;
      for (const role of Object.keys(perms)) {
        if (perms[role].templates === undefined) {
          perms[role].templates = perms[role].report_templates !== undefined ? !!perms[role].report_templates : (role === 'owner' || role === 'admin');
          changed = true;
        }
        if (perms[role].report_templates !== undefined) { delete perms[role].report_templates; changed = true; }
      }
      if (changed) db.prepare("UPDATE settings SET value = ? WHERE key = 'role_permissions'").run(JSON.stringify(perms));
    } catch {}
  }
}

// Backfill the ask permission key (added 2026-10-02): owners and admins to start with.
{
  const ASK_DEFAULT = { owner: true, admin: true, practitioner: false, finance: false };
  const row = db.prepare("SELECT value FROM settings WHERE key = 'role_permissions'").get();
  if (row) {
    try {
      const perms = JSON.parse(row.value);
      let changed = false;
      for (const role of Object.keys(perms)) {
        if (perms[role].ask === undefined) {
          perms[role].ask = ASK_DEFAULT[role] ?? false;
          changed = true;
        }
      }
      if (changed) {
        db.prepare("UPDATE settings SET value = ? WHERE key = 'role_permissions'").run(JSON.stringify(perms));
      }
    } catch {}
  }
}

module.exports = db;
