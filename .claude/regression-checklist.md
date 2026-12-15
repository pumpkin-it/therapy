# Therapy app regression checklist

Living list of day-to-day operations that must keep working. Maintained semi-automatically:
whenever a session builds or changes something that touches one of these flows, updating this
file is part of finishing that task — not something the user needs to remember to ask for.
The user can also add to it directly at any time.

Scope note: this is a smoke-test checklist for things the practice relies on every day, not a
full test suite. Not every route/feature needs an entry here — only flows where a silent
regression would actually disrupt someone's day (booking a client in, writing up a session,
sending an invoice), matching the reason this file exists in the first place.

Each item: the flow, the concrete steps to exercise it, and what "still works" looks like.

## 1. Add a new client
Clients → Add client → fill first/last name, DOB, contact details → Save → new client appears
in the list and opens correctly. If a similar name/DOB/phone/email already exists, the
duplicate-detection warning banner appears (non-blocking). It fires when first **and** last name
match an existing client **and** at least one of DOB / phone / email also matches — or the email
alone matches. It's checked ~0.5 s after typing stops (the banner reads "Possible duplicate:").

**Merging duplicates** (on UAT since 2026-10-01, owners/admins only): on the duplicate's page →
**Merge into…** → pick the client to keep (same-name clients listed first) → side-by-side details
(amber = only on the duplicate, not copied) and "Moves to …: 1 invoice, 3 appointments…" → Merge. You
land on the kept client, which now has those records; the duplicate disappears from the client list and
email suggestions, and its page shows "This duplicate record was merged into …" with **Undo merge**
(moves exactly those records back). Both clients' History tabs record it.

**Clients list** (in production since 2026-09-29): 50 per page with "1–50 of N clients" and
Previous / Next. Search (name, full name, email, phone, or client code like C0012) and the
Active / Inactive / All filter both go back to page 1.

**Contacts** (in production since 2026-10-02): the Details tab has a Contacts list
instead of the old Emergency contact / Case manager boxes. Existing emergency contacts appear in it
(with an Emergency badge). Add contact → pick a role, name, email → Save contact → it appears
straight away. Saving without a name shows "Name is required"; a bad email shows an error. Ticking
Primary on one contact removes it from any other. Edit and Remove (asks to confirm) work, and each
change appears on the History tab. On a new client, contacts added before "Create client" are saved
with it.

## 2. Book an appointment
Calendar → New appointment → pick Practitioner, Client, Funder (if the client has funding
periods), Start/End time, a real Service line item → Save → appointment appears on the
calendar at the right time/day, correct color per practitioner.

**Session note indicator** (added 2026-09-14, Day/Week/Month views): a fresh appointment with no
session note yet shows no icon next to the client name. Add a session note to it → the small
note icon appears next to the name in all three calendar views (the practice relies on this to
audit at a glance that every session has notes — a false icon, on either side, is a real bug).

**Service description on the block** (added 2026-09-14): the first line item's description (e.g.
"OT Session", "Report writing") shows under the suburb in Day/Week views, and combined with the
suburb on one line in Month view — lets you tell what an appointment is for without opening it.
Confirm it updates immediately after changing the service/description and saving.

## 3. Edit an appointment
Open an existing appointment → change time and/or a line item → Save → change persists on
reload (close and reopen the appointment, confirm the new value is still there — not just
optimistic UI).

**Window width** (in production since 2026-09-30): on a desktop-size screen the appointment window
is about 900px wide (`.fixed.inset-0 > div` width ≈ 896), and Cancel appointment, Notify
Practitioner, Notify Client, Close and Save all sit on **one row** at the bottom of the Details tab.

## 4. Cancel an appointment (no fee, outside the policy window)
Cancel an appointment booked well outside the cancellation-policy notice window (see item 5 for
the near-term/billable case) → appointment shows on the cancelled-only calendar toggle with the
plain "C" badge, hidden from the normal calendar view.

**Must use the dedicated "Cancel appointment" button** (bottom of the appointment modal, only
shown when editing a non-cancelled appointment) — NOT the generic Status dropdown + Save. They
are different code paths: only the dedicated button calls the cancel-policy check and shows the
confirmation popup; manually setting Status to "cancelled" and clicking Save updates the
appointment but skips the popup entirely. Confirmed 2026-09-08 by reading the source
(`AppointmentModal.jsx`'s `del()` vs the generic save handler) after live testing showed a
discrepancy — this is a real distinction in the app, not a bug in either path.

**Confirmation window** (updated 2026-09-29): since 2026-09-26 this no-fee path uses the in-app
confirm window (title "Cancel appointment", buttons **Keep it** / **Cancel appointment**) instead of
the browser's native confirm(), so it IS automatable now. Check both: **Keep it** leaves the
appointment untouched; **Cancel appointment** cancels it and then shows the "Appointment cancelled"
window with Notify Practitioner / Notify Client / Done — click **Done**, don't notify. Escape on the
confirm closes only the confirm, not the appointment window.

## 5. Late cancellation — billed and unbilled, verify the invoice extract
Added 2026-09-08 after a real historical bug (memory: "Late-cancellation billing dropped
travel/km/notes", fixed 2026-09-02) where a billed late cancellation silently under-charged —
exactly the kind of silent regression this checklist exists to catch, since it's real money.

Check the practice's current policy first — `Settings → Cancellation Policy`, or read
`settings.cancellation_policy` directly (a JSON array of `{days, percent}` tiers). As of
2026-09-08 it's a single tier: **2 business days' notice, 100% fee**. Book (or reuse) an
appointment inside that window (e.g. today or tomorrow) so the cancel-policy check reliably
returns a tier — this routes through the **custom in-app `lateCancelConfirm` UI**
(`AppointmentModal.jsx`'s `confirmCancel(applyPolicy)`), not the native `confirm()` dialog, so
both variants below are fully automatable through this tool, unlike item 4.

**Billed**: click "Cancel appointment" on a real (ideally same-day/next-day) appointment that
also has real travel/km/notes on its item → the policy prompt appears, showing the correct
tier % and notice period → click "Apply N% late cancellation fee" → confirm the appointment now
shows the **"LC" badge** (not plain "C") on the cancelled-only calendar view → open **Invoices →
MYOB Invoices** (or To Send) and confirm this appointment appears with a **non-zero amount** that
correctly reflects the fee-percentage line **plus** any travel/km/notes lines (this is exactly
the combination the historical bug dropped — don't just check that *an* amount shows, check that
travel/km/notes weren't silently zeroed).

**Unbilled**: click "Cancel appointment" on a second same-window appointment → at the same
policy prompt, click "Go back" / decline the fee instead → confirm it shows the plain **"C"**
badge (not "LC") → confirm this appointment does **NOT** appear on Invoices → MYOB Invoices at all
(cancelled + not billable should be fully excluded from the outstanding-to-bill list, unlike the
billed case above).

**Billing adjustment on a billed late cancellation** (fixed 2026-09-30 — a real bug on APT-00247,
where a $0 adjustment was ignored and the full fee still showed): open the **billed** one →
Billing adjustment tab → halve the Session rate → Save → OK. On MYOB Invoices its amount must drop
to the fee on the **adjusted** rate (e.g. 100% of $96.99 instead of $193.99), plus any
travel/km/notes. Then **Don't bill** → it shows $0 under **No charge** (see item 9). Revert to
original afterwards.

## 6. Session notes — add, from both entry points
- Via the appointment modal's own Session Notes section: add a note, Save → appears in the list.
- Via the client profile's Session Notes tab: add a note, Save → appears in the list.
Both entry points write to the same place — a note added one way must be visible the other way
(open the same appointment/client from both sides and confirm).

**Draft recovery** (added 2026-09-14, both entry points): start typing a note, then navigate away
without Save or Cancel (simulates an accidental tab/window close) → return to the same
client/appointment → the compose box reopens on its own with the typed text restored. Saving or
explicitly clicking Cancel must clear the recovered draft (retype something small, Save, navigate
away and back → compose box should stay closed, not resurrect the old text).

**Session date display + linking** (added 2026-09-14, client profile's Session Notes tab only):
a note added via the appointment modal (so it's linked to that appointment) shows that
appointment's date/time (e.g. "Monday 14/09/2026 at 10am") instead of when it was typed. A note
added standalone via the client profile tab has no appointment link, shows when it was typed
instead, and gets a **Link to appointment** action → opens a picker of that client's
appointments → pick one → the note's displayed date switches to the appointment's date/time and
the Link action disappears (now linked).

**Word-style note editor** (2026-09-26, replaces the Quill editor; both entry points, compose
and edit): the note is an A4 page with page guides and "N pages" underneath (in the appointment
window it's shown scaled down, "shown at NN%"). **Expand** fills the window at full size; Escape
or Done shrinks it back **without closing the appointment**. Type a note, apply bold, a colour,
a font and a bulleted list, paste a picture (it uploads and appears) → Add/Save → the note shows
in the list with the same formatting and picture → Edit reopens it intact. **Use template**
fills the composer with the template, fields filled in. **Older notes** must still display and
edit correctly: a plain-text note keeps its line breaks; a note written in the old editor shows
real bullets/numbering (nested where it was indented), no raw HTML or "ql-" leftovers.

## 7. Session notes — download / email
Select a note (appointment modal or client profile, both have this) → Download PDF succeeds
(real 200 response, real PDF bytes) → the PDF's date matches the actual session date, not
today, formatting, lists and pictures carry into the PDF, a page break in the note starts a new
page, and every page has the footer "<client> · Session notes · Page X of Y". Email button opens the pre-filled modal with the correct
recipient/subject/body, including the same correct session date in the body — **do not actually
click Send** (would dispatch a real email); confirming the pre-filled preview is correct is
sufficient.

## 7b. Client files — share a report and notify the client
Added 2026-09-14. Client → Files → upload a PDF/JPG/PNG → "Share file" → a "Draft shared" badge
appears with Copy link / Notify client / Mark as released / Stop sharing
controls.

Click **Notify client** while still in draft → modal title reads "Notify client (draft shared)"
→ preview body must NOT mention payment, must say it's a preview, and must include a working
`{{report_link}}` (`/report/<token>`) → **do not actually click Send** (would dispatch a real
email); confirming the pre-filled preview is correct is sufficient, unless the user has
explicitly asked for a real send test as part of this run.

Click **Mark as released** → status badge flips to "Released" → open Notify client again → title
drops the "(draft shared)" suffix, body now says the report is finalised and ready to download —
confirm the link itself is unchanged from the draft version (same token, just what it serves
changes server-side).

## 8. Fill in a form
Client → Forms → Fill in a form → pick a template through the folder picker (if the template
list has folders, confirm it's still navigable, not just a flat list) → leave a required field
blank and try Save → blocked with the missing fields highlighted → fill everything in → Save
succeeds → reopen the saved response, confirm the answers persisted correctly (including any
calculated/derived field, e.g. LEFS's auto-summed total).

## 9. Invoicing — reach the confirm step
Invoices → To Send (or MYOB Invoices, depending on `invoicing_mode`) → open a real unbilled
appointment → confirm the line items and total look right. Do not actually complete a real MYOB
export or send a real invoice email unless the user has explicitly asked for that as part of
this run.

**Note on `export_only` mode** (confirmed 2026-09-14): there is no separate confirm/preview
screen in this mode — clicking "Export MYOB CSV" is a single action that immediately calls the
export endpoint and stamps the appointment as exported. In this mode, **stop at "select the row
and verify the line items/total in the list view"** — do not click Export, since that would
complete a real (if harmless, QA-only-data) export rather than just previewing it.

**MYOB Invoices screen** (in production since 2026-09-29, `export_only` mode): seven status tiles (Not exported,
Exported, Unpaid, Part paid, Paid, No charge — added 2026-09-30 — and All) each show a count and $ that follow the date / client /
practitioner filters; clicking a tile filters the list. Dates default to **This week** (the whole week to Sunday, nothing after); check Last week, This
month, a Custom range and **All dates** — none of them show appointments after this week unless
**Include future appointments** is ticked. Each tile reads "chosen dates / all dates" (e.g. Not
exported 2 / 26), counts and $, both following the client/practitioner filters. Every row has a tick box; **select all** shows
only on Not exported, Unpaid and Part paid. Ticking an already-exported row and clicking Export
asks "Export again?" first (click Cancel). **Mark paid** appears only when every ticked row is
Unpaid/Part paid. Clicking a row's MYOB invoice cell (owner/admin/finance) opens the edit window:
invoice number, and payment — No payment / Part paid (amount paid ↔ amount due, worked out from the
invoice total) / Paid in full.

**Invoice number format** (in production since 2026-09-30): the number accepts letters and spaces as well as digits:
typing `inv 12a` shows `INV 12A`, saves, and the row then shows `INV 12A`. An all-digit number is
padded like MYOB's and shown with its zeros everywhere (MYOB Invoices list, the edit window, the
client's Reports tab): `2222` saves and shows as `00002222`. On QA data only — afterwards clear the
number (empty box → Save) so the row goes back to Not exported.

**No charge / Don't bill** (in production since 2026-09-30; QA data only): open a not-exported appointment → Billing adjustment tab →
**Don't bill** → confirm. A "Billing updated" popup appears; OK closes the appointment window and
the MYOB Invoices list refreshes by itself (no page reload). Reopen it: the tab now says "No charge", every Current subtotal is $0, and the Don't
bill button is gone. On the MYOB Invoices screen the row moves from Not exported to the **No charge**
tile (its own tile; also under All), with no tick box and "—" for the invoice number; the
Not exported count drops by one. Repeat on a **billable late cancellation** (e.g. Cancelled — 100%):
it must also go to $0 / No charge (a billing adjustment used to be ignored on cancellation fees).
**Revert to original** puts it back to Not exported at its full amount (same popup and refresh).
Saving an ordinary adjustment (change a rate → Save) also shows "Billing updated" and closes.
Budget and Reports follow the adjusted amount too: a No charge appointment adds $0 to the client's
funding budget spend and to Reports "$ Invoiced". Leave every QA appointment back at its original
billing (Revert to original) when done.

**Overdue report invoices** (in production since 2026-09-30): a report invoice is overdue
when a report entry (client → Reports tab billing) is still not paid in full `report_overdue_days`
after the entry's date (Settings → Overdue Report Invoices; empty = 14). Counts whether or not it
has reached MYOB; leaves out voided entries, No charge ($0) ones and paid invoices. Entries on one
MYOB invoice are one item, aged from the earliest. Check with a report entry dated 15+ days ago
(QA data only — on a local copy, seed report entries with past dates: one with no invoice number,
two on one unpaid invoice number, one part paid, one paid, one recent, one voided):
- **Calendar banner** (first screen after sign-in): red "N report invoices overdue — $X not paid
  14+ days after the report entry". Each line: client (link → that client's Reports tab), report,
  (practitioner for finance), entry date and days ago, invoice number, status, amount due.
  Hide/Show collapses it; more than 5 → "Show all N". Owner/admin/finance see every one plus
  "Open in MYOB Invoices"; a **therapist** (practitioner role) sees only the reports they write,
  with "Please follow up with the client", and no sidebar number. The paid, recent and voided
  seeds must not appear; the two entries on one invoice show as one line.
- **Sidebar**: a red number on Invoices (finance roles only) = number of overdue invoices; clicking
  the number opens Invoices → MYOB Invoices on the **Overdue reports** tile.
- **MYOB Invoices → Overdue reports tile**: red while anything is overdue, one count (no "/ all" —
  it ignores the date filter) and "$X still due"; the list shows those entries, oldest first,
  each with an "Overdue · N days" badge; select all works; Mark paid on them → back on the
  Calendar the banner and the sidebar number drop (they refresh on each page change).
- Lettered invoice numbers show once ("INV 77", not "INV INV 77"); all-digit ones as "INV 00002222".

## 10. Templates & Settings pages load cleanly
Templates page — all five tabs (Email, Session Note, Agreement, Forms, Report) load without a
console error, consistent full-page width. Editing an **email** template: a plain box (no pages,
no picture or page-break buttons) with each {{variable}} shown as a named chip; Insert field adds
one. **Session note / agreement** templates: an A4 page with page guides and Insert field. Saving
and reopening keeps the chips; an agreement drafted from the template shows the real values. Settings page loads. **Budget Alerts → Send to** (in production since 2026-09-30):
tick boxes for The client's practitioners, Owners, Admins, All practitioners and Finance (default:
the first three) plus the Practice alert inbox; untick/tick some, Save, reload — the choice is kept.
Put it back as it was afterwards. (Don't trigger a real alert email.) Reports page loads and returns data for
a normal date range.

## 11. Report billing (client → Reports tab)
Start a report on the QA client, log hours at a running total % (e.g. 50%), confirm the entry
shows the right hours × rate amount and does NOT appear on the calendar. On UAT every email is
redirected to the test mailbox, so billing a real entry is safe there — check the accounts email
arrived with a MYOB CSV whose line note reads "Report: <title> — 50% complete". Confirm a lower
% than the current total is rejected. Upload a PDF, confirm the Files tab shows it as a billed
report with no "Mark as released"/delete controls, and that the client link shows the draft
watermarked “DRAFT ONLY” on every page. As owner/admin/finance, click the entry's invoice number ("Add inv #") → the MYOB invoice
window opens (invoice number + payment); set a number and Part paid → the entry's status updates
(in production since 2026-09-29). Void the entry (admin/finance) and delete the QA report data afterwards.

**Delete a fully voided report** (in production since 2026-09-29): once every entry on
the report is voided, the report's **Delete** button appears even though it has a file. The
confirm text says the voided entries stay in the history and the client's link will stop working.
Delete → the report leaves the Reports tab; the client link (/report/<token>) now shows "not
found"; the file stays in Files as a plain unshared file (a "Share file" button, no "billed report"
label), and it can now be deleted there. The voided entry still does NOT appear on the calendar.
A report with a live (not voided) entry still has no Delete button (the API returns 409).

## 12. Report writing and report templates (in production since 2026-09-26)
Added 2026-09-25. **Templates → Report Templates tab** (owner/admin) → open "Standard report" → fields show
as green labels, logo shows, Save stays greyed until something changes. Client → Reports → Start
report with a template → Continue writing → every field on the cover page shows the client's real
values (missing ones in amber), the footer shows words · pages, and "Saved <time>" appears a few
seconds after typing stops. **Insert field mid-sentence and keep typing** — the typed text must
land AFTER the inserted field (found broken 2026-09-25: the field menu stole focus). History opens
and lists saved copies. Page guides ("Page 2" etc.) appear when the text passes an A4 page.

**Commit / lock / versions** (added 2026-09-26): click Commit → the dialog has no "pages shown"
choice (removed 2026-11-17) → Commit → lands on the client's Reports tab with the draft email open
(don't send unless asked). The card shows "version 1 committed, locked"; Files has "<title>
(version 1)"; the client link shows the “DRAFT ONLY” draft. Open the report → "Locked" banner, no
toolbar. Unlock to revise → a reason is required → edit → Commit again → version 2. The client
keeps **the same link for the whole report** (since 2026-09-26): the link from the version 1 email
still works and now shows version 2 as a “DRAFT ONLY” draft. History → version 2 → Changes
shows the edit (added green/underlined, removed red/struck through); PDF buttons download each
version.

The Standard template's cover shows "Prepared by" (name) and "Position" (title) on separate
rows, "Plan dates" as one field, and the practice contact line — no stray "," "·" or "–" when a
value is missing (fixed 2026-09-26).

**Forms note (2026-09-25):** UAT's current form templates have no required fields and no folders
(the LEFS form was lost in an earlier UAT data refresh), so item 8's "blocked with missing fields"
and folder-picker checks can't be exercised on UAT until such a template exists there again.

## 13. Audit log (in production since 2026-09-29)
Audit Log page shows the newest 200 entries; **Load older** adds the next 200 ("showing 400").
Changing the type filter starts again from the newest.
**Owner/admin/finance only** (in production since 2026-10-02): a practitioner
sign-in has no Audit Log link, /audit-log goes back to their home page, and GET /api/audit-logs
without entity_id returns 403. A client's or appointment's own History still works for them.
Also GET /api/settings for a role without the Settings permission has no bank_*, graph_*, smtp_*,
accounts_email, remittance_email, role_permissions, budget_alert_to, email_reasons_to_tags or
invoice_counter (practice details, invoicing_mode and the Maps key remain).

## 14. Sign-in security (in production since 2026-09-29)
- **Lockout:** 10 wrong passwords for one email → the 11th attempt (even with the RIGHT password)
  shows "Too many attempts — try again in 15 minutes." Other emails can still sign in. Use a
  throwaway QA account, never a real user's email. (Limits are per server process and reset when
  the service restarts.)
- **Forgot password:** more than 5 requests for one email in an hour → "Too many attempts".
- **Password length:** the reset-password page and Users → edit (own password, or a user with no
  email) reject anything under 8 characters.
- **Reset links:** sending a new set-password link makes any earlier unused link for that user
  stop working ("Invalid or expired reset link"); using a link also retires the others.
- **No password hashes sent to the browser:** signed in as owner/admin/finance, DevTools → Network
  → GET /api/practitioners (Users page) and GET /api/practitioners/<id> → the JSON has no
  `password_hash` field. Users page still lists, edits and saves users normally.

---

## 15. Email — filing (in production since 2026-10-02)
UAT copies mail from the test mailbox (therapy-test@i2solutions.org.au). On a local copy, seed sample
emails through the real sync with a fake Graph server.
- **Email** in the sidebar (owner/admin only by default — Settings → Permissions → Email). The amber
  number beside it = emails waiting to be filed. Tabs Unfiled / Filed / No client / All, newest first.
- Opening an email shows who it's from/to, the body, attachments and other emails in the same
  conversation. Pictures from the internet stay hidden until "show them" is clicked.
- **Clients**: suggested clients are listed with why — client's email, contact, plan manager, Outlook
  folder, same conversation, "Named in the email: …" (full name), "First name in the email: …" (for a
  client linked to the sender, or a unique first name), "Filed here before (N emails…)". Pre-ticking
  errs towards too many: every named client is ticked (two named → both); with nobody named, all of a
  known sender's clients (up to 3) are ticked. Search adds any other client. Inactive clients are
  still suggested, shown as "Name - INACTIVE"; one is ticked like anyone else unless an active client
  with the same name is also suggested (a duplicate record — then only the active one is ticked).
  Hyphens and spaces in names match each other ("Yong Sheng" = "Yong-Sheng").
- **Tags** (separate from clients, any number): Invoice / payment, Referral / enquiry, Appointment /
  scheduling, Report, Quote / equipment, Plan / funding, Practice admin, Supplier, NDIS / general,
  Newsletter / marketing, Spam, plus "+ New tag". Suggested tags have a sparkle and come first; strong
  ones (word in the subject, invoice/quote attachment, newsletter, sender usually tagged so) start
  selected, body-only ones are dashed and unselected.
- **File** (Ctrl/⌘+Enter) → the email leaves Unfiled, the next one opens, the sidebar number drops;
  unfiled emails in the same conversation are filed too. With no client ticked the button is
  "File — no client" (goes to No client, keeps its tags). "Move back to Unfiled" undoes either.
- After filing an email from someone not on file: "…isn't on file for <client>. Add them as a
  contact?" (role guessed: school domain → School, gmail etc. → Family, else Support coordinator);
  adding makes their other unfiled emails suggest that client.
- The **All tags** filter (with counts) narrows any tab. Search highlights the words in the list and
  in the open email (scrolls to the first). Rows show clients (solid) and tags (coloured).
- Tick several emails → bulk bar: file all to client(s) or "No client", and/or add tags ("Only add tags").
- Client → **Communications** tab lists that client's emails (with tags), newest first; opening one
  allows changing its filing. Filing shows on the client's History tab.
- A practitioner sign-in doesn't see Email or the Communications tab (API answers 403).

## 16. Email — writing and sending (in production since 2026-10-02)
On UAT every email is redirected to UAT_TEST_MAILBOX (peterchen@flexisupport.com.au) with the real
recipients listed in a yellow box at the top — never to real people. Sent from the test mailbox.
- Email page → **New email**; an open email → **Reply / Reply all / Forward**; client page → **Email**
  (To = primary contact, else the client's email; filed to that client); Communications → **New email**.
- Reply fills To (the sender), Reply all adds the others as Cc, subject "RE: …"/"FW: …"; the original
  is quoted below (expandable preview). Signature ("My signature" to edit) is added at the end.
- To/Cc/Bcc suggest the chosen clients' contacts first, then anyone on file / who has emailed us.
- **File the sent email to**: clients (pre-filled) or "No client", plus tags — required to send.
- Attach files (or drag onto the window); forward keeps the original's attachments.
- Send (or Ctrl/⌘+Enter) → bottom bar "Sending in 10s … Undo". Undo reopens the email unchanged
  ("Sending was undone"). After sending: "Sent: …", and it appears on the client's Communications tab
  (outgoing arrow) within seconds, threaded under the original in Outlook.
- Closing the window keeps the draft in this browser ("Restored your unsent draft" next time).
- **Schedule send**: the arrow next to Send → Tomorrow morning / Tomorrow afternoon / Monday morning
  (with dates shown) or a chosen date and time (at least a minute ahead) → "Scheduled for …". Email page
  → **Scheduled** tab (count) lists them; each can be **Send now**, **Edit or reschedule** (the original
  stays scheduled until the edit is sent/scheduled; closing the editor leaves it as it was), or
  **Cancel**.
- Failure: a red box "Couldn't send …" with Open / Try again / Discard. If it says "may or may not have
  finished", check the mailbox's Sent Items before trying again.

## 17. Tasks — the to-do list (in production since 2026-10-02)
Tasks start from what's in the Outlook Inbox once it has been fully copied in (one task per
conversation; newsletters skipped); past mail never creates tasks.
- Sidebar **Tasks** (red number = To do). Tabs To do / Waiting / Done with counts; Everyone / Mine /
  Unassigned / a person; search; **New task** (title, next step, clients, To do or Waiting + follow-up
  date, assignee).
- A task shows: title (click to edit), To do / Waiting (with follow-up date) / Done, assignee, next
  step, clients (add/remove), its emails (open, or "Reply to the latest"), notes and a history of every
  change (who, or "automatic").
- Automatic: a new email starts a task (or puts its conversation's task back to To do); a reply sent
  from Outlook puts it to Waiting (follow up in 3 working days) — never Done; a Waiting task whose
  follow-up date arrives comes back to To do ("No reply since …").
- Writing an email: **After sending** — Waiting for a reply (+ date, the default for replies) / Done /
  Keep as To do / Leave as it is ("Don't track" for a new email).
- An open email shows its task ("Task: … · Open task") or "+ Create a task for this email"; email list
  rows show To do / Waiting / Done.
- Client → Communications tab → **Open tasks** for that client (+ New task).
- **Auto-filed** (badge "Auto-filed"): from someone on file for one client only (own email, a contact,
  or filed there twice before by people) and naming no other client. An organisation's address (not
  personal webmail like gmail) must also name that client. An address whose emails people have filed to
  two or more clients is treated as shared: auto-filed only when exactly one client is named in full.
  Moving an email back to Unfiled sticks (never auto-filed again).
- Name matching copes with run-together / spaced / hyphenated names and bracketed nicknames: "Tian Yun
  Li", "TianYun Li" and "Jupiter Li" all match "TianYun (Jupiter) Li"; "ManNa" matches "Man Na";
  "Alex Woo" / "Alexander Woo" match "Alexander (Alex) Kaizeng Woo".
- Moving an email out of the Outlook Inbox does NOT close its task (setting tasks_done_when_left_inbox,
  off by default). Therapy never moves anything in Outlook.

## 18. Agreements — mark as signed on paper (in production since 2026-10-02)
Client → Agreements → open a **sent** or **viewed** agreement → **Mark as signed**. The dialog has
Date signed (today by default; future dates are blocked), Signed by (the client's name by default)
and an optional Signed copy file. Back-date it a few days, attach a PDF, Mark as signed:
- Status badge turns **Signed**; a green box says "Signed by … on <date> · on paper, marked as
  signed by <you>", with **Download** (gets the same file) and **Replace copy**. No Resend email
  button. The list row shows "Signed <date>". History shows "Marked as signed (on paper) …".
- The file appears in the client's Files tab, labelled "Signed: <agreement title>".
- **Download PDF** ends with an audit trail saying "Signed on paper: <date>" / "Marked as signed by".
- No more reminders: the agreement isn't in the sent/viewed list the reminder job reads. The client
  gets no email.
Also: a **draft** agreement has Mark as signed too (no link or email is created); marking it with no
file shows "No signed copy uploaded yet" and **Upload signed copy** adds it later. Signed, declined
and voided agreements have no Mark as signed button.

## 19. Ask (AI) — questions answered from the records (in production since 2026-10-02)
Claude Sonnet 5 on Amazon Bedrock in Australia reads Therapy's records (read-only) and answers with
numbered links to its sources. **Every question costs real money (about 1–30 US cents)** and counts
toward the monthly limit — ask **no more than 6 questions** in a run. UAT only (option A): a local
copy has no Bedrock access; on a local copy check only the permission/menu points marked (local).
- Sidebar **Ask** (owner/admin by default). Settings → Role Permissions has an **Ask (AI)** column;
  practitioner and finance off by default. (local) A practitioner sees no Ask menu, no Ask button on a
  client page, and `GET /api/ask/status` returns 403.
- Ask page → "When did Jupiter go for his equipment trial?": grey status lines appear while it
  searches ("Looking up…", "Searching for…", "Reading file …"), then the answer: **3 September 2026**,
  recliner and hi-low bed trial at Back to Sleep Balwyn, with a numbered source chip. The chip and the
  source list under the answer link to the record (file → client's Files tab, note → Session Notes,
  appointment → the appointment, email → Email page with that email open).
- Follow-up in the same conversation ("What was quoted for him?") answers without re-asking who
  "him" is; the conversation appears in the left list and reopens with all its questions and answers.
- Client page → **Ask** button → Ask page shows "About <client>" above the box; the question is about
  that client. The × on the chip (before asking) switches back to all clients.
- A question the records can't answer (e.g. "How high is the recommended step for Nai-Shing's back
  door?") says it isn't recorded and what IS on file — it must not invent a figure.
- Settings → **Ask (AI)**: Model (Claude Sonnet 5 default; Claude Opus 5.5, Claude Haiku 4.5 and
  Amazon Nova Pro also listed), Monthly spending limit (US$20), "Spent this month" — goes up after
  questions. The Ask page header shows the model and US$ used this month.
- Limit reached: temporarily set the limit to 0.01 (below what's been spent), Save, ask anything →
  "This month's Ask spending limit … has been reached" and no answer. **Set it back to 20 and Save.**
- Don't change the Model setting permanently; if you try another model, set it back to Claude Sonnet 5.
- (In production since 2026-10-02 21:38, not yet regression-tested.) Ask list: **search** box (questions and answers,
  with the matching snippet), **My questions / Everyone's (filed to clients)**, **client filter**. **New
  question** always clears the screen (an answer still arriving for the old one is dropped). A new
  question first checks earlier questions for free: close matches show as "This looks like it's been
  asked before" cards (Open this answer / Ask anyway / Edit my question); status questions (delivered,
  approved, latest…) carry a "may have changed since" warning.
  Each question shows "Asked <date time>" and each reply "Answered <date time>". A new question appears
  in the list straight away marked "Answering…"; switching to another chat (or asking another question
  there) while it's answering keeps each answer in its own chat; reopening an answering chat shows
  "Answering…" until it lands. Ask won't take a second question in a chat that's still answering. A
  restart mid-answer marks the question "interrupted — please ask it again" (red).
- (In production since 2026-10-02 20:42.) Settings → Ask (AI) has **How hard it works**
  (Low default / Medium / High). Answers are short: the answer first, about 120 words, no repeated
  summary line, "not recorded" with one short phrase of where it looked. Client history lists the last
  12 months by default and Ask looks further back by itself when needed (status line "Reading the
  client's history from <date>").
- **Filed to clients** (in production since 2026-10-02 14:16): each conversation is
  filed automatically to the client it was asked from, clients whose records its answer cited, and
  clients it looked up specifically. Inactive (past) clients are filed too, shown "<name> - INACTIVE" —
  except an inactive record whose name matches an active client in the same conversation (same
  rule as email). A "Filed to" bar above the
  conversation shows them; × takes one off, **Add client** adds one. Client → **Communications** tab
  → **Ask conversations** lists every conversation filed to that client, from anyone with Ask
  access ("You" or the asker's name). Opening someone else's conversation shows it read-only ("Asked
  by …", no follow-up box). Filing / unfiling adds "Ask conversation filed / removed" to the client's
  history with who did it. The Communications tab shows for anyone with Email **or** Ask access (Ask
  only → no emails section).

## How to run this (read first)
**Claude can't sign in to UAT or production** — it may not type a password into a non-local site,
and token injection counts as the same thing. So there are two ways to run the checklist:

**A. On UAT, with the user signed in.** Ask the user to open https://therapy-uat.pumpkinit.com.au
in the Browser pane and sign in themselves (allowing the site first if asked), then drive the
pane. Every email UAT sends is redirected to UAT_TEST_MAILBOX (peterchen@flexisupport.com.au) with
the real recipients listed at the top, so item 11's accounts email can be checked there. Don't send
client-facing emails even so — stop at the preview (item 16 has its own rule, below).
UAT's Email page holds real mail copied from the test mailbox (therapy-test@i2solutions.org.au) and
its Tasks page real tasks. For items 1, 15–17: create test data on clearly-named **ZZ QA** clients,
tasks and contacts; if you file/tag a real email to check something, put it back as it was
(Move back to Unfiled / untick tags) and say which emails you touched. Don't merge real clients —
merge two ZZ QA clients, then Undo merge.

**B. On a local copy of the current build (no sign-in needed).** Same code as UAT; nothing leaves
the machine. Follow memory `process_local_ui_qa.md`:
1. `cd client && npx vite build` (the build UAT is running).
2. Copy `server/pm.db` into the scratchpad as `qa.db` (plain `cp` — `sqlite3 -readonly .backup`
   fails when there's no -shm file). Never touch `server/pm.db` itself.
3. A wrapper server that redirects better-sqlite3 to qa.db, blocks every non-localhost
   fetch/http/https request, sets PORT=3001 and APP_URL=http://localhost:4173, then requires
   `server/index.js`. Serve the client with `client/node_modules/.bin/vite preview <client> --port
   4173`. Add both to **/Users/peterchen/Claude/.claude/launch.json** (the workspace-root file the
   preview tool reads) and start them with preview_start.
4. The local DB is nearly empty, so seed qa.db before starting:
   - a test **owner** (random bcrypt password saved to a scratchpad credentials file, not shown in
     chat);
   - a **practitioner** to book with (the owner doesn't show in practitioner pickers) — give it a
     login too (random password in the same credentials file) for item 9's therapist view;
   - for item 9's overdue report invoices: two `billable_reports` (one written by that
     practitioner, one by the owner) with report-entry appointments (`billable_report_id`, an
     `appointment_items` row each) dated in the past: 35 days, no invoice number; 23 and 21 days
     on one unpaid invoice number (`myob_status` 'open'); 16 days part paid (`myob_amount_due`
     less than the total); 40 days paid (`myob_status` 'closed'); 5 days (too recent); 30 days
     voided (`status` 'cancelled'). Expect 3 overdue: the no-number one, the shared invoice as one
     line, and the part-paid one;
   - NDIS `service_rates` with travel_rate_per_hour, km_rate, notes_rate and cancel/travel/km/notes
     codes (item 5 needs them);
   - `cancellation_policy` = `[{"days":2,"percent":100}]`;
   - `invoicing_mode` = `export_only` (production's mode);
   - `accounts_email`;
   - a session_note template;
   - a form_template with a `folder` (e.g. "Assessments/Mobility"), required fields and a
     `calculated_sum` over two dropdowns (item 8);
   - a small multi-page PDF in the scratchpad for uploads.
   The existing sample appointments are referenced by old invoices, so mark them
   `is_invoiced = 1` rather than deleting them.
5. Uploading files: the pane has no file picker. Build a `File`, put it in a `DataTransfer`, set
   `input.files` and dispatch `change`; paste pictures with a synthetic `ClipboardEvent`.
6. The local server logs "JWT_SECRET is not set" — expected locally (no .env); it uses a random
   secret, so restarting the API server signs the browser out. Tool quirks: date inputs need the native value setter plus input/change events; the pane's own
   Escape key doesn't reach the page, so dispatch a `KeyboardEvent`; screenshots can lag a step
   behind, so check the DOM; `document.querySelector('h2')` can hit editor headings, so use
   `.fixed.inset-0 h2` for pop-up windows.
7. **Email, Tasks, Communications (items 15–17).** After the step-4 seed, run
   `server/scripts/qa/seed-email.js` through the same wrapper (it refuses to touch server/pm.db):
   it adds ZZ QA clients with contacts and 9 emails covering each filing case, and starts tasks.
   Set MAIL_LOCAL_DIR to a scratch folder in the wrapper (stored email files go there, not
   uploads/). For sending (item 16): run `node server/scripts/qa/fake-graph.js` (port 4597; add it
   to launch.json too), set GRAPH_BASE_URL=http://localhost:4597/v1.0 in the wrapper, and make the
   wrapper answer `https://login.microsoftonline.com…` fetches with
   `{"access_token":"qa","expires_in":3600}` (all other non-localhost requests stay blocked). Sent
   emails are printed in the fake server's log (preview_logs) and appear on the client's
   Communications tab. Merge (item 1) and practitioner-permission checks need two ZZ QA clients and
   a practitioner sign-in from the step-4 seed.
8. Afterwards: stop all servers, delete files the run created under `uploads/` (find newer
   than the seed script), the qa folder (incl. the MAIL_LOCAL_DIR folder), and the launch.json
   entries.
With B, emails can't be checked (they're blocked). Check item 11's accounts email on UAT with
option A, or skip it and say so.

## Standing rules for whoever runs this (human or agent)
- Run against **UAT** (`https://therapy-uat.pumpkinit.com.au`) with the user signed in, or a
  local copy of the current build (see "How to run this") — never production, unless the user
  explicitly asks for a specific check to be run against production too.
- On UAT, work as the user's own sign-in, and put all test data on a clearly-named QA client.
  On a local copy, use the seeded test accounts. Never reuse or overwrite a real practitioner's
  credentials.
- Never actually send a real email or complete a real financial transaction during this run —
  stop at the confirmation/preview step for anything like that. Item 16 exception: test sending with
  **Undo** (press Undo within the 10 seconds — nothing is sent) and **Schedule send → Cancel**; on a
  local copy, send freely to the fake mail server. On UAT, a real (redirected) send only if the user
  says yes in this session.
- Clean up every piece of test data (notes, appointments, clients, the QA account itself)
  created during the run before finishing, regardless of pass/fail outcome. Things the app can't
  delete (ZZ QA clients, tasks, contacts): deactivate clients, mark tasks Done, remove contacts, and
  list what's left in the report.
- Report a clear pass/fail per checklist item, not just an overall verdict — flag anything that
  didn't fully match "what still works" above with enough detail to reproduce.

## Changed since the last full run (check these first)

- **New-email alerts (2026-12-15, on UAT)** — Have Therapy open on a page other than Email, and wait for a new email to reach the Inbox (or send one to the synced mailbox). Within about 1½ minutes: (a) the tab title becomes "(1) Therapy" and the tab icon (an indigo "T") gets a red dot; (b) a pop-up appears bottom-right with sender, subject and preview; clicking it opens that email, X dismisses it, and it goes by itself after 30 s (not while the mouse is over it); 4+ at once show 3 and "+ n more"; (c) a chime plays (after you've clicked on the page once); (d) with Therapy not the active window and desktop notifications allowed, a Windows/Mac notification appears and clicking it opens the email. Opening Email clears the badge in every tab. Junk and sent mail don't alert; mail landing in an Inbox subfolder (e.g. Inbox/Clients/…) DOES alert (since the 2026-12-15 fixes). With 4+ new, the newest show first; the badge counts every new email even past 50. A background Therapy tab gives no desktop notification while you're using another Therapy tab. Two Therapy tabs: one chime and notification, and the pop-up in both. Close Therapy for more than 3 minutes, reopen: no burst of alerts for mail that came in meanwhile. The bell next to "Email" opens Email alerts: All (default) / Only my clients (filed or suggested client with my appointment in the last 6 months or later) / Nothing (no badge either); Pop-up / Sound ("Play it") / Desktop each on or off; "Allow desktop notifications" asks the browser. Saved per person (practitioners.email_alerts).

- **Microsoft email secret expiry reminder (2026-12-15, on UAT)** — Settings → Integrations shows "Microsoft 365 email connection: The secret expires on 14 December 2028 (N days)…" (only for users who can open Settings). The date comes from Microsoft each day (setting graph_secret_expires). Reminders go to active owners and admins at 60/30/14/7/1 days, each once (setting graph_secret_reminders), and are logged in the Audit Log as reminder_sent. Don't fake a near date on UAT unless asked: a reminder from UAT goes to the test mailbox. Renewing: entra.microsoft.com → Therapy App Mailer → new secret → `update-graph-secret.sh`.

- **Report drafts watermarked “DRAFT ONLY”, not blurred (2026-11-17, LIVE in production 2026-11-17)** — Share a PDF report (Files → Share file, a report Upload, or a report Commit) and open the client link: (a) EVERY page is readable, with “DRAFT ONLY” in faint red repeated across it; nothing is blurred; (b) the text can't be selected or copied (it's a picture of each page); (c) no "pages shown in full" choice anywhere (Share, Upload, Commit, Files tab); (d) a JPG/PNG share is watermarked too, including a small image; (e) mark the report released → the same link gives the original, no watermark; revert to draft → watermark again; (f) links sent before this change still work and now show the watermarked copy (UAT mirrored from prod 2026-11-17 00:42 UTC, backup `/opt/therapy-uat/server/pm.db.pre-mirror-20261117`; all 10 real previews, 4 pending and 6 released, 210 pages, were remade in about a minute at start-up: "Report previews: 10 of 10 remade"). Live drafts to check: Kristian Saburido (Home and Living v2, FCA v1) and Alan Ping Fang (Home and Living v1, FCA_PingF v2); (g) a 30+ page report shares in a reasonable time. (h) Reports tab: the download icon next to Copy link gives "<name> (DRAFT ONLY).pdf", the watermarked copy, while unreleased, and the original once released (the Files tab download still gives the original).

- **Report page count: editor vs PDF (2026-11-02, on UAT for testing)** — Open a report from the FCA template and from the OT Report template. For each Layout > Margins preset and Landscape, wait a few seconds, then compare "Page N of X" with the PDF ("Check PDF" or draft PDF): (a) X matches the PDF's page count (Wide on FCA is now about 40 pages, not 28: the PDF used to shrink all the text to fit one wide table, so check the PDF's text is the same size at every margin); (b) page by page the same content starts each page, or within a row or a few lines (a small difference can still appear on some margin settings); (c) no text is hidden at the bottom of a page; (d) on Wide, no table runs off the page and every column is readable; (e) Undo after changing margins restores the margins and the column widths; (f) a table dragged or pasted wider than the page shrinks to fit; (g) a heading stays with the table or text after it; rows with merged cells break sensibly over pages.

- **UAT is on Node 24 with a fresh copy of production data (2026-11-02); production is still on Node 20** — this is the test before upgrading the whole server, so run the full checklist, especially: report PDFs (Check PDF + commit, with pictures), agreement and invoice PDFs, MYOB CSV, sending email (must redirect to the test mailbox), email sync and attachments, Ask/AI, document upload and text extraction, form PDFs, calendar sync and feed. Log in again first: UAT's accounts now match production, so test accounts made on UAT before 2026-11-02 are gone. UAT-only test reports are also gone (backup: `/opt/therapy-uat/server/pm.db.pre-mirror-20261102`).

- **Report editor fixes (2026-10-29)** — (a) open a long report and scroll: the page text, header/footer and ruler stay UNDER the toolbar (nothing shows above it); the ruler stays above the text; (b) in a table, drag across two or more cells, right-click inside them → they stay selected and "Merge cells" in the menu merges them; right-click in a cell that isn't selected still just opens the menu at that cell.

- **Blocked time in the practitioner's calendar feed (2026-10-29)** — Calendar: add blocked time for a practitioner with a reason (e.g. "Admin") and one with no reason. Open that practitioner's calendar feed link (the .ics). (a) both blocks are there, titled with the reason / "Blocked time", at the right times; (b) blocks that came in from the practitioner's own calendar (external sync) are NOT in the feed; (c) edit a block's time → the feed shows the new time; delete it → gone from the feed; (d) appointments still appear as before.
- On UAT 2026-10-28 (not yet in production): **report editor works more like Word** (reports and report templates;
  notes/email templates share the text and table parts). Check each in the editor AND in the PDF ("Check PDF" side
  panel or a commit on a test report):
  (a) **Text:** subscript/superscript buttons (Ctrl+= / Ctrl+Shift+=), Grow/Shrink font (Ctrl+Shift+> / <, Ctrl+] / [),
  Change case menu + Shift+F3, Symbols (Ω), Format painter (click = once, double-click = keeps painting until Esc;
  click on a word paints the whole word), Clear formatting also clears spacing/indents, Ctrl+K link with nothing
  selected inserts the address. Ctrl+E/L/R/J align; Ctrl+Space clears character formatting.
  (b) **Paragraph:** Line & paragraph spacing menu (1.0/1.15/1.5/2.0/2.5/3.0, space before/after 0–24 pt);
  Tab key types a tab (stops every 1.27 cm) outside lists/tables; Increase/Decrease indent on a normal paragraph
  steps 1.27 cm (Ctrl+M / Ctrl+Shift+M); in a list it still changes the list level.
  (c) **Ruler** above the pages: drag ▽ first-line, △ hanging, ▭ left (moves both), △ right indent — the
  paragraph moves; the ruler stays in view when scrolling (report editor).
  (d) **Tables:** Insert table grid (up to 8×10, no header row); right-click in a cell → table menu (insert/delete
  rows/columns, merge/split, align top/middle/bottom, borders, repeat header row); Borders menu (all / none / outside
  / inside / single sides); "Repeat header row" → the first row shows again at the top of each page the table runs
  on to (editor copy can't be clicked; PDF repeats it too).
  (e) **Layout menu:** Portrait/Landscape and margin presets (Standard 1.9 cm = the old layout, Normal, Narrow,
  Moderate, Wide) and Custom margins… → the pages, the ruler and the PDF all change; same lines on the same pages
  in the PDF. Saved with the report (reload keeps it); a report started from a template gets the template's layout.
  (f) **Header & footer** (Layout › Header & footer…, or double-click a header/footer on the page): left/centre/right
  text with fields (page number, number of pages, client, report title, date) → shows on every page and in the PDF
  in the same place. "Standard footer" = the old one (client · title, Page X of Y); "Clear" removes it. Undo works.
  Old reports with no layout set: pages, footer and PDF exactly as before.
- On UAT 2026-10-28 (not yet in production): **tables across pages behave like Word** ("Allow row to break across
  pages"), in the report/template/notes editor AND the PDF. FCA template ("Ambulation/ Wheelchair" merged down over
  items 0–5): push the table down with blank lines so it crosses a page end → only the lines that don't fit carry on
  at the top of the next page, in each cell (merged cell too); every row keeps all its columns (item "5" still has
  its description beside it); a row with no line that fits moves whole. The grey gap between pages shows nothing
  (no table lines/text) and each footer is visible. Check PDF: same lines on the same pages. Type in a split cell →
  the pages re-flow.
- On UAT 2026-10-28 (not yet in production): **report attachments** (quotes, doctors' reports…). Report editor
  header: paperclip (count shown); client Reports tab: "Attachments (n)" on each report. In it: **Upload new**
  (one or several files) → popup ALWAYS asks which Files folder (Top level / a folder / New folder…, no default) and
  shows "Will be saved in: Files › …" → file appears in the client's Files tab there, and on the report. **Add
  from Files** → search/tick files already in Files (any folder; the report itself isn't offered). ✕ removes it from
  the report only (stays in Files); deleting the file in Files takes it off the report. Can't change after release.
  ON RELEASE (automatic or manual) the release email to the report's To/Cc has them ATTACHED, plus a line naming
  them; if the total is over ~2.8 MB the ones that don't fit are listed as "too large to attach" and are
  downloadable on the client's report page (/report/…, "Documents sent with this report", released only). Template
  "Report Released (Final)" now has Insert field → Attachments to place that line (else it goes at the end).
  Notify on a released report (Files tab) sends them too. Audit: attach/remove/sent rows. CHECK on UAT with a test
  contact address only.
  Update 2026-10-28: the popup has a **Done** button. Attachments can now be added/removed AFTER release (amber note
  says they aren't sent until re-sent) → **Send release email again** (confirm names the To/Cc) re-sends the release
  email with the current attachments to the same contacts; audit "Release email sent again…". A released report
  with no contacts says to use Notify in the Files tab.
  Update 2026-10-28 (b): the **"Report Released (Final)" template now contains the Attachments field** (added once on
  start-up, just before "Regards", unless already placed) — Templates → Email shows the "Attachments" chip there. The
  email lists them as bullets: "Attached documents:" • … and, if any were too large, "These documents are too large
  to attach — download them from the report link above:" • …; with no attachments the line disappears. The Files-tab
  Notify popup for a released billed report explains {{attachments}} under the message box.
- On UAT 2026-10-28 (not yet in production): **several files at once** — client Files tab "Upload file" (into the open
  folder), "Attach file" on a new session note, and the paperclip on a saved note (appointment window and client
  Notes tab). Pick ONE file → the name prompt as before; pick SEVERAL → all added/uploaded straight away, each named
  after its file ("Uploading files…" shown; any that fail are listed). Final report upload, signed agreement copy,
  logo and CSV/Excel imports stay one file.
- On UAT 2026-10-28 (not yet in production): **blank lines kept everywhere** (same rule as reports). Besides notes
  (above): the agreement signing page and agreement PDF; **emails sent from templates** (appointment notifications,
  invoice + payment reminder, agreement reminder, report ready/shared, session notes email) — an empty line in the
  template now arrives as a blank line (paragraph gaps unchanged); the **report-notify and session-notes email
  popups** keep a template's blank lines in the editable text, and extra blank lines typed there are sent.
  CHECK: put an empty line in a template (e.g. session notes email) → open the popup → the text shows it → send to
  a test address → it arrives. Composed emails unchanged.
- On UAT 2026-10-28 (not yet in production): **Expanded session note has its own save button** — next to Done: "Add note" (appointment window), "Save note" (client Notes tab), "Save" when editing a note. CHECK: it saves the same as the button below (draft cleared, attached files saved with it), greys out while empty/saving, and the editor shrinks back.
- On UAT 2026-10-28 (not yet in production): **session notes (and note/agreement templates) use the same Word-style
  pages as the report editor** — separate A4 sheets with a gap and "Page X of Y", text flows to the next sheet;
  page breaks show as a new sheet; Expand still works; shown scaled down in the appointment window. **Blank lines
  in saved notes now show** in the note list (appointment window and client Notes tab) and in the session notes
  PDF — before, empty lines collapsed (reported on APT-00547). CHECK: write a note with blank lines and a page
  break → save → the saved note shows the blank lines; download the notes PDF → same; editing an old note doesn't
  change it; email compose (plain box) unchanged.
- On UAT 2026-10-28 (not yet in production): **pictures can be placed** in the report editor (reports, report
  templates, session notes, email/signature editor — same editor). Click a picture → a **Picture** bar under the
  toolbar: **On its own line / In line with text**; for own-line pictures **Left / Centre / Right**; for in-text
  pictures **On the line / Centred on the text** (the toolbar's alignment buttons move the whole line). Pictures can be
  **dragged** to a new place, e.g. right after "Signature:" in the FCA template. CHECK: survives save/reload; Check
  PDF / commit PDF shows the same placement; resizing still works in both kinds; existing reports/templates unchanged
  (their pictures stay left on their own line); an email with a centred / in-text signature picture looks the same
  when received; undo works. Not supported: free placement / text wrapping around a picture.
- On UAT + production 2026-10-27: **blank page opening the report/template editor after a release** fixed — the
  page reloads itself once to pick up the new release. Test: open Therapy, leave the tab open through a deploy, then
  open a report template from that tab → it reloads once and opens (no blank page).
- On UAT 2026-10-27 (not yet in production): **series billing adjustments are saved on the series** (replaces the
  short-lived "copy from the previous session"). Billing adjustment with "apply to future" → also saved on the series
  (audit "New SER-… sessions will be billed: …"), so sessions the series creates later get it; a one-off adjustment
  (no "apply to future") stays on that session only; clearing with "apply to future" clears the series too; editing
  the series' lines ("this and future") keeps its saved adjustment. Verified on UAT in rolled-back tests.
- On UAT 2026-10-27 (not yet in production): **billing lines no longer shown/saved twice** for clients with two
  overlapping funding periods (Nai-Shing Shih C0040, Joanne Cushing C0048). Open their appointments: each shows the
  real number of lines; rates/codes still fill in; MYOB export, invoices, budgets and reports unchanged for everyone
  else. **Series "this and future" edits** (change a time) no longer rewrite billing lines that didn't change, keep
  finance's billing adjustments, and never touch sessions already sent to MYOB / invoiced.
- On UAT 2026-10-22 (not yet in production): **tables in the report editor** (also report templates, notes and
  email/note/agreement templates, same editor). With the cursor in a table, the Table bar has:
  **Cell shading** (paint-bucket: Word-style palette — theme colours with shades, standard colours, recent
  colours, "More colours…" for any colour, "No shading"; applies to the cell, or to all cells selected by dragging
  across them); **Row height** (cm; blank = automatic; also by dragging a row's bottom edge — the cursor changes
  to ↕); **Column width** (cm, for the column(s) the cursor/selection is in; dragging the column edge still works);
  **Even columns**. Text colour and Highlight now use the same wide palette (colour bar under each button shows the
  current colour). CHECK: all of it survives save/reload, Check PDF / commit PDF shows the shading, row heights and
  widths; shading pasted from a Word table is kept; undo works; page layout still matches the PDF with tall rows.
  Fixes 2026-10-22: (a) dragging a COLUMN edge now works in reports too (it only worked where the editor
  started editable — reports load read-only first); (b) the Highlight button in a table colours the WHOLE CELL when
  no words are selected or cells are dragged across (title says "Cell colour"); with words selected it still
  highlights just the words. (c) pointing at / dragging a row's bottom edge shows a blue bar across the table, like the column
  handle.
- On UAT 2026-10-13 (not yet in production): **report editor works like Word's page view** (reports AND report
  templates). Instead of dotted page-guide lines, the report shows separate A4 sheets with a grey gap, each with
  the PDF's footer ("client · title", "Page X of Y"). Text flows to the next sheet as you type (~0.1 s after you
  stop). Rules = the PDF's: lines, table rows and pictures never split; ≥2 lines of a paragraph stay at the bottom
  and top of a page; a heading isn't left alone at the bottom of a page (also before a table); Ctrl+Enter page
  break starts a new sheet. CHECK: on a long real report (10+ pages, with tables/pictures/headings) compare every
  page's first and last line with **Check PDF** (header button → the real PDF opens on the right; Refresh after
  edits) — they should match. Also: typing, deleting, undo/redo, selecting across a page gap, arrow keys across a
  gap, pasting a big chunk, and that autosave/"Saved" still behave (page gaps are never saved into the report).
  **Zoom** (header: Fit / 75% / 100% / 125% / 150%, remembered per browser; wider than the window scrolls
  sideways). **Contents** (header list icon): left panel of Heading 1–3, click to jump, current section
  highlighted; remembered open/closed per browser; hidden on narrow windows. **Find** (Ctrl+F or the search icon)
  and **Replace** (Ctrl+H): matches highlighted, "n of N", Enter/Shift+Enter next/previous, Replace / Replace all
  (keeps the formatting), Escape closes; replace only when the report can be edited.
- On UAT 2026-10-13 (not yet in production): **report editor remembers where you were.** Click somewhere deep in a
  long report (e.g. page 5), wait 2 s, leave (Back to the client / close the tab / reload) and reopen: the cursor is
  back at that spot and the page is scrolled to it. Per person (another person keeps their own place) and follows
  them to another browser/computer (server copy, the newer one wins). A report that got shorter since puts the
  cursor at the nearest valid point. Read-only/locked reports still scroll to your last place.
- On UAT 2026-10-13 (not yet in production): **Tasks: priority + due date + filters.** Each task has a
  Priority (Urgent / High / Normal / Low; Normal shows no tag) and an optional Due date, set in New task and
  in the task panel (changes go in the task's History). The list shows Urgent/High/Low tags and "Due <day>"
  (red when today or past). To do is sorted most urgent first, then earliest due, then oldest. A "Sort" choice (no filters):
  Usual order / Priority / Due date / Newest first / Oldest first / Recently updated / Follow-up date, plus a
  priority filter (All / Urgent and high / Urgent only / High only / Normal only / Low only) — e.g. Urgent only +
  Sort by Due date. Both stay in the address bar. New **All** tab (after Done) lists every task with a To do /
  Waiting / Done tag on each row; usual order there is To do, then Waiting, then Done, most urgent first.
- On UAT 2026-10-13: **agreement PDF file name** is "<title> - <client name>.pdf" (e.g. "Service Agreement -
  Cameron Noble.pdf") — from the client's Agreements tab and from the client's signing page.
- On UAT 2026-10-13: **side menu collapses** to icons with the button at the top (Hide/Show the menu); badges
  shrink to small corner numbers; remembered per browser; a window under 1100px wide starts collapsed when
  nothing is saved. Pages use the freed width.
- On UAT 2026-10-08 (not yet in production): **PDF table header lines** — the grey header row of tables in
  agreement / session-note / report PDFs was missing some column lines (e.g. between Code and Qty in the
  agreement pricing table). Download an agreement PDF with a linked budget: every header and body column line
  shows, including on a page where the table continues.
- On UAT 2026-10-08 (not yet in production): **agreement budgets can't silently change after sending**.
  Draft: link/unlink/switch/create budget as before. Sent/viewed: any of those asks first ("Agreement already
  sent… takes it back to draft"); confirming puts it back to Draft, the client's old link shows "This link is no
  longer valid…", reminders stop, NOTHING is emailed; then Send it again by hand. Signed/voided: no
  Link/Unlink/Switch/Create budget controls (API refuses with 409). Every sent/signed budget-linked agreement
  shows "Sent/Signed for $X" — amber when the linked budget now differs or was revised, with (signed) "Create a
  new agreement from the current budget" or "Open the draft agreement on the current budget (#N)" if one exists.
  Real case: Stuart Nethercott agreement #22 (signed for $4,402.52, budget now $5,082.54) → button should open
  existing draft #23. DO NOT send agreements to real clients while testing.
- On UAT 2026-10-08 (not yet in production): **client → Billing → Billed period by discipline**. A "By
  discipline" table under the Invoiced / Scheduled / Total boxes splits the chosen range (rows add up to the
  total; services with no discipline show as "No discipline"). No dropdown filter (user: the table is enough). Joanne Cushing (C0048),
  08/10/2025–08/10/2026: OT $4,676.09 (matches her OT budget), Physio $9,373.73 + $695.98 scheduled.
- On UAT 2026-10-07 (not yet in production): **email window no longer says "Email isn't connected" when the
  status check simply failed** (e.g. during a restart) — it retries for ~15 s, then says Therapy can't reach
  email right now; Send stays disabled until the mailbox is known. Deploy scripts now clear the old build and
  skip macOS "._" files (UAT cleaned up: 1,164 stray files and 441 old build files removed).
- On UAT 2026-10-07 (not yet in production): **Reports tab → "Add calendar billing"** on a report: lists the
  client's past billed appointments not on any report (report services first, invoice # / MYOB status shown,
  % pre-filled from an invoice note like "FCA 60% done"). Adding one: it shows in the report's entries with
  a "calendar" tag, counts towards progress/total/release, leaves the calendar, nothing is emailed to
  accounts, invoice line unchanged. Progress must fit in date order among the other entries (error
  otherwise). "Take off" puts it back on the calendar. Real case: Cameron Noble APT-00597 (17 Sep 2026,
  5 hrs NDIS OT Report, inv 00000984, "FCA 60% done") → create an FCA report, add it at 60%.
- On UAT 2026-10-06 (not yet in production): **AI foundation** (front desk stage 1). Ask now calls AI
  through one gateway (server/services/ai/gateway.js) and its usage goes to the new ai_usage table
  (old ask_usage rows copied in). Check: Ask still answers with sources, streaming text, follow-ups,
  spending shown in Settings → Ask matches before. Documents (client files, note files, email
  attachments, backup zips) are now read once into a stored text table by a background queue
  (every 5 min) — Ask search over PDFs/zips must still find the same documents. New **Settings → AI
  overview** section: this month's cost per feature and model, overall limit, models per job type
  (Quick jobs / Everyday / Hardest cases — saved with Settings), documents read/waiting, background
  work. Nothing else in the app changes.
- On UAT 2026-10-06 (not yet in production): **Ask reads only the relevant pages** of long documents
  (read_record look_for / pages; documents over 6,000 characters come back in pages). Check answers
  still cite the right documents and find details deep inside long reports.
- On UAT 2026-10-06 (not yet in production): **Ask answer clean-up** — answers never start with a comment on
  the record just read ("This letter doesn't mention…") and don't end by asking staff to confirm/clarify;
  a quote headed "urgent order" is described as quoted (ordered only with a PO/confirmation/invoice/email).
  Re-ask "Which equipment did Jupiter end up getting?" → quoted, no record of order/delivery.
- On UAT 2026-10-06 (fixes from the AI regression run): Ask limit block shows ONE message and keeps the typed
  question; AI overview limit updates right after Save; no flicker after a follow-up answer finishes;
  Nai-Shing step answer has no "in this note…" opener or "if it exists elsewhere" closer; "what was
  recommended" answers come from the assessment, not quote line items.
- On UAT 2026-10-06 (not yet in production): **Email list shows the time** each email arrived — today's show
  only the time ("4:30 pm"), earlier this year "6 Oct, 4:30 pm", older ones with the year.
- UAT email setup changed 2026-10-06: UAT now **reads and sends from the real practice mailbox
  ahp@i2solutions.org.au** (UAT_MAIL_SYNC_MAILBOX; the therapy-test@ mailbox was removed). It only reads
  (never moves/deletes in Outlook). Every UAT send is still redirected to UAT_TEST_MAILBOX
  (peterchen@flexisupport.com.au) with "[UAT TEST]", but its copy lands in ahp@'s Sent Items — so
  production Therapy will also copy it in. Real UAT sends still only with the user's yes.
- On UAT 2026-10-06 (not yet in production): **email body and My signature use the Word-style
  editor** (same as notes/templates): fonts, sizes, **font colour**, highlight, alignment, tables and
  **pictures** (picture button, paste or drag — e.g. a logo in the signature). Pictures are sent as inline
  attachments (show without "download pictures"); check on a local copy with the fake mail server that a
  sent email's pictures arrive (the [fake-graph] log lists attachments). Line spacing matches Outlook: no gap between
  lines (paragraphs) in the editor and in the sent email; an empty line stays a blank line. Email templates
  keep their paragraph gaps. Templates → pictures in email /
  note / agreement templates now upload for anyone with the Templates permission (was owner/admin only).
- On UAT 2026-10-06 (not yet in production): Email **New** tab (now the default, and the sidebar Email
  number): every incoming email since the inbox started (2 Oct) stays in New — even when filed
  automatically (it shows where it went) — until a person deals with it: files it (any way, incl. bulk
  and the client's Communications tab), replies/forwards from Therapy, or clicks **Done** (above the
  email; bulk **Mark N done**). A dealt-with email shows "Dealt with <date> · Move back to New". Undo
  filing also restores whether it was in New. Emails already filed by a person or replied to before this
  release start as dealt with.
- Released to production 2026-10-06 13:02 (not yet regression-tested): one **Templates** permission (Settings → Role Permissions;
  owner/admin on, practitioner/finance off by default; replaces the short-lived "Report templates" one —
  a role that had it ticked keeps it). With it, the sidebar **Templates** page shows all tabs (Email,
  Session Note, Agreement, Forms, Report) and the person can create, edit and delete templates; without
  it there's no Templates item, but templates are still used (note templates, email pre-fill, starting a
  report). The owner can always manage templates. Settings is no longer needed for templates.
- Released to production 2026-10-05 12:28 (not yet regression-tested): **practitioners can now read templates.** As a practitioner:
  Session Notes → select a note → **Email** → Subject and Message are pre-filled from the session notes
  email template (they were blank before); session-note templates are offered when writing a note;
  Reports → Notify client uses the practice's template. Creating/editing/deleting templates still needs
  Settings (a practitioner gets 403 on POST/PUT/DELETE /api/templates).
- Item 19, released to production 2026-10-02 14:16: Ask conversations are **filed to
  clients** and listed on the client's Communications tab (shared with everyone who has Ask); see
  item 19 "Filed to clients". Test with existing conversations where possible (questions cost money).
- Released to production 2026-10-02 13:55 (user requests):
  - Item 15: **Undo filing.** After filing (File, File — no client, Move back to Unfiled, or the
    bulk bar) the green message names what happened and has **Undo**; Undo puts the email (and any
    earlier emails of its conversation filed with it) back exactly as before — clients, status, tags
    — and reopens it. Also on a client's Communications tab when an email is taken off that client.
    Undo works once, for your own filings, for 24 hours. The **Filed** and **No client** tabs now
    list the most recently filed first.
  - Item 19: Ask source links open in a **new tab**; file / backup-document / note-attachment /
    email-attachment sources open the document itself (PDFs in a new tab, other types download)
    instead of the client's Files tab. The source list shows the document's name.
  - Items 13 and 18: every history entry now records **who** made the change: "… · by <name>" in
    each record's Change History (client, agreement, appointment) and on the Audit Log page. Entries
    from before 2026-10-02, automatic changes and the client's own actions (signing link) show no
    name. "Marked as signed (on paper) by staff" now reads "Marked as signed (on paper)", with the
    person's name beside the time.
    Includes changes made through upload forms with no file attached (fixed 03:50 UTC after the
    re-test found "Mark as signed" with no file had no name). Audit Log type filter now also has
    Agreements, Reports, Client files, Client file folders, Session note files, Budgets, Time blocks,
    Report templates, Settings (email filing entries are under Clients).
- Item 19 (new, in production since 2026-10-02 13:55): **Ask (AI)** — sidebar Ask page, client page Ask
  button, Settings → Ask (AI) model + monthly limit, new **Ask (AI)** permission. Costs real money per
  question: max 6 questions in a run, and restore the limit (US$20) and model afterwards.
- Item 18 (new, released 2026-10-02 straight to production): Agreements → **Mark as signed** for
  paper-signed agreements, with optional signed copy upload.
- Agreements (released 2026-10-02): a **draft** has no "Reminder end date" field any more, just the
  line "Once sent, a signing reminder is emailed every 3 days for 10 days, or until it's signed."
  After sending, the signing-link box shows **Stop signing reminders after** <send date + 10 days,
  local date> and "Every 3 days until <date>"; changing the date updates that text and History.
Released to production 2026-10-02 — check these first on the next run:
- Bug fixes from the 2026-10-01 run (UAT, fixed 2026-10-01 evening):
  - Item 1: a contact with a bad email is rejected at **Save contact** on a NEW client ("… is not
    a valid email address"); any Create client failure now shows a red message by the button.
    After Create client, the new client's page shows no stale duplicate banner (a banner that
    lists only the OTHER matching client is correct). A merged duplicate's page has no
    Reactivate/Deactivate button and no duplicate banner (Undo merge only); the API refuses to
    reactivate it (409).
  - Item 13: Audit Log owner/admin/finance only; settings trimmed for non-Settings roles (see item 13).
  - Item 15: **Move back to Unfiled** (also from the All view, where the URL doesn't change)
    updates the sidebar Email number straight away.
  - Item 16: clicking anywhere in the empty compose body (not just the first line) puts the
    cursor there.
  - Item 11 accounts email: not a code change. On UAT the email is sent FROM the graph_mailbox
    setting (production's copy — ahp@i2solutions.org.au since 2026-10-01), so its Sent Items
    copy is in that mailbox, which UAT's email sync (UAT_MAIL_SYNC_MAILBOX) does not read. The
    email itself does arrive (confirmed by the user 2026-10-01): check for "[UAT TEST] Report
    billing…" in the UAT test mailbox's inbox (UAT_TEST_MAILBOX), not on the Email page's Sent Items.
- Item 1: client **Contacts** list (replaces the Emergency contact / Case manager boxes) and
  **Merge into…** for duplicate clients (with Undo merge; owners/admins only).
- Item 15: **Email** page — filing emails to clients and tags, suggestions (incl. names, nicknames,
  inactive clients), automatic filing, search highlighting; client **Communications** tab; new
  **Email** permission (practitioner/finance off by default — needs a practitioner sign-in to check).
- Item 16: writing, replying, forwarding, attachments, signature, Undo send, **Schedule send** and
  the **Scheduled** tab.
- Item 17: **Tasks** (to-do list) from email and by hand; After-sending choice; follow-ups.
- Production data changed 2026-10-01 (not code): sending address and practice email are now
  ahp@i2solutions.org.au, accounts/remittance emails accounts@i2solutions.org.au — item 11's
  accounts email goes to the new address. Man Na Adhofer, Stanley Stanton and Ross Martin had a
  shared organisation address moved from their own email to a contact (case manager in production).

Released to production 2026-09-30 — not yet covered by a full run:
- Item 3: wider appointment window, buttons on one row.
- Item 5: billing adjustments now apply to late-cancellation fees.
- Item 9: invoice numbers with letters/spaces and zero-padded display; Don't bill button;
  No charge tile/status; "Billing updated" popup that closes the window and refreshes the list.
- Item 9: overdue report invoices — Calendar banner, sidebar number, Overdue reports tile,
  Settings → Overdue Report Invoices. The **therapist view** needs a practitioner-role sign-in:
  on UAT (option A) ask the user whether they have one to sign in with, otherwise check it on a
  local copy (option B) and say which way it was checked.
- Item 10: Settings → Budget Alerts "Send to" choices (default: client's practitioners, owners,
  admins — no finance).

## New-email alerts + secret expiry reminder run — 2026-12-15 (UAT option A, owner sign-in, nothing sent; not yet in production)
Result: alerts core **PASS**; 6 bugs found (1 medium, 5 low), all FIXED and re-tested PASS on UAT; secret
expiry display PASS. Memory file: `project_therapy_regression_bugs_2026-12-15.md`.

| Check | Result | Evidence / notes |
|---|---|---|
| Delay after arrival (≤ ~1½ min) | PASS (59 s, 8 s, 35 s) | real mail, before the fixes |
| Tab title "(n)" + red dot, opening Email clears it | PASS | |
| Pop-up content, click opens email, X dismisses | PASS | |
| Auto-hide 30 s, held while hovered, after X too | PASS after fix | 10 s grace after mouse leaves |
| 4+ at once: newest 3 + "+ n more" (incl. 26 and 70) | PASS after fix | simulated/replay |
| Chime + "Play it"; desktop notification only when no tab focused | PASS in code | audible sound and OS notification NOT verified |
| Two tabs: one chime/notification, pop-up in both; Email tab shows no badge | PASS after fix | second tab was a same-origin frame |
| Sent no alert; Inbox subfolders DO alert (behaviour change); junk no alert | PASS | junk by code review (not synced) |
| No burst after >3 min closed; bell All/Nothing/toggles persist | PASS | "Only my clients" matching not verified |
| Settings → Integrations secret expiry 14 December 2028 | PASS | near-expiry reminders and renewal script by code review |

Still needs a human / real browser: audible chime, OS desktop notification, real new mail after the fixes,
a real 4+ burst, two real tabs, live junk, "Only my clients" (needs a practitioner with appointments).
Side effects: already-read emails 2163, 2171, 2174 opened (no change); alert settings restored to All with
Pop-up/Sound/Desktop on (may now be stored explicitly).

## Node 24 full run — 2026-11-02 (UAT on Node 24.22.2, option A, owner sign-in; UAT mirrored from prod 2026-11-02 09:04 UTC)
Verdict: **production can move to Node 24 — yes, with caveats** (nothing blocking; no failure looks
specific to Node 24). 19 of 19 items PASS on their core flows (some only partly testable, see below).
3 low bugs, all probably pre-existing logic. Memory file: `project_therapy_regression_bugs_2026-11-02.md`.
Test data on ZZ QA clients 67/68. Not Node-comparable: nothing was run on Node 20 this time.

| Item | Result | Notes |
|---|---|---|
| Changed-since (Node 24, editor scroll, right-click Merge cells, blocked time in feed) | PASS | Feed: blocks titled "Admin"/"Blocked time" at right Sydney times; external-sync-block exclusion not testable (no external calendars) |
| 1 Add client | PASS | Pagination not exercisable (49 active clients) |
| 2 Book / 3 Edit / 4 Cancel / 5 Late cancel | PASS | Window 896px, five buttons on one row; $285.47 → $188.47 (halved) → $0 (Don't bill) → $285.47 |
| 6 Session notes | PASS | Use template and old-style notes not exercised |
| 7 Download / email | PASS | Send not clicked |
| 7b Client files | PASS | |
| 8 Form | PASS | ZZ template with folder, required fields, calculated sum (7) |
| 9 Invoicing | PASS (therapist view not tested) | |
| 10 Templates/Settings/Reports | PASS | |
| 11 Report billing | PASS (email arrival not seen) | Test mailbox unreadable |
| 12 Report writing | PASS with bug A | |
| 13 Audit log | PASS | Non-owner restrictions not tested |
| 14 Sign-in security | NOT TESTED | Only "no password_hash in /practitioners" checked; lockout/limits need the login page |
| 15 Email filing | PASS (core) | Bug B |
| 16 Email writing | PASS | Undo send, Schedule send, Send now (redirected) |
| 17 Tasks | PASS (partial) | Automatic task rules not tested |
| 18 Mark as signed | PASS | |
| 19 Ask | PASS | 4 questions, US$0.00 → US$0.12 |

Node 24 evidence: report PDFs (headless Chrome, fonts embedded, 24 pages = editor, picture centred);
blurred draft/re-encode (mupdf, sharp); agreement PDF (5 pages, audit trail); session-notes PDF; MYOB CSV
(valid, dd/mm/yyyy, totals right); email send redirected to the test mailbox ("[UAT TEST]" banner) and
copied in; email sync (~54 folders OK, 7MB zip/PNG attachments served); document upload + text
extraction (read 1465 → 1474, 0 failed); calendar feed; en-AU dates/timezone; better-sqlite3; no
Node-related console/network errors. Invoice PDF n/a (export_only mode); form-response PDF endpoint
does not exist.
Not exercised: calendar sync (node-ical; no external calendars), fresh inbound email ingest, practitioner-
role checks (no login), item 14 login flows, Ask limit/model checks, anything that would send email.
Advice: after switching production, watch the first calendar sync cycle and one real inbound email.

Bugs (all unfixed, none Node-24-specific):
- A (medium-low, item 12): editor page count differs from the PDF with some margin presets — FCA template,
  Wide margins: editor "Page N of 45" vs PDF 28; Normal (Word) margins 26 vs 27; Standard 24=24 and
  Landscape 31=31 match. Suspect client pagination vs server/services/reportHtml.js.
- B (FIXED 2026-11-04, on UAT): Undo filing leaves the task's client link — file an unfiled email that already has
  a task to a client, Undo: email restored, task keeps "Client added: <client>". Suspect server/routes/email.js
  or services/tasks.js.
- C (FIXED 2026-11-04, on UAT): deleting a funding period used by appointments returns 500 instead of a friendly 409
  (DELETE /api/funding-periods/64; server/routes/fundingPeriods.js:79).
- Minor: Commit dialog caps "pages shown in full" at 10; Notify-client draft email auto-opens after Upload
  final report/Commit (cancelled, not sent); UAT sends from the real ahp@ mailbox with only the To
  redirected, so test sends land in ahp@'s Sent Items.

Sent this run (only): item 11's report billing email to accounts (redirected to the test mailbox, with MYOB
CSV) and one "ZZ QA Node24 send test" compose email (recipient rewritten to the test mailbox). No agreement
sends, WhatsApp/SMS or notify/release emails.
Real data touched and restored: real email 1527 filed to a ZZ client then Undone (exact); real task 80's ZZ
client link removed by hand (history keeps rows); Ask conversations 13/14 taken off real clients; Budget
Alerts tick and Settings save restored.
Leftovers (can't delete): ZZ clients 67/68 (inactive), funding period 64, appointments 684–689 (688/689 carry
an Exported stamp), report 7 (soft-deleted), form response 15, signed agreement 30, report images, the sent
test email (in ahp@'s Sent Items), Ask conversations 13–15, audit/task history rows.

## Agreements, billing, compose, calendar billing run — 2026-10-08 (UAT option A, nothing sent)
Result: all 4 changes **PASS**; 3 bugs (A–C) found, all FIXED and re-tested PASS on UAT. Memory file:
`project_therapy_regression_bugs_2026-10-08.md` (sections for the run and "Re-test of bugs A–C").
Nothing was sent (no agreement sends/resends, emails, WhatsApp/SMS); no real data changed (Stuart
Nethercott #22/#23 and Joanne Cushing's Billing opened read-only).

| Check | Result | Notes |
|---|---|---|
| Agreements: budget changes after sending | PASS | Draft free; Sent/Viewed Link/Unlink/Switch/+Create budget ask first, confirm → Draft, old /sign link "no longer valid", nothing emailed; Signed/Voided controls hidden + API 409; "Sent/Signed for $X" green, amber when revised; "Create a new agreement from the current budget" → "Open the draft agreement on the current budget (#N)" |
| Bug A: paper-signed draft stored no amount | PASS after fix | Mark as signed now shows "Signed for $X"; older #27/#28 backfilled |
| Bug B: "+ Create budget" on Sent/Viewed saved before asking | PASS after fix | Asks first; Cancel creates nothing; Continue + save → Draft with the new budget linked |
| Bug C: Change History stale until reload | PASS after fix | Updates after budget action, Mark as signed, Void |
| Voided agreement signing-link box | PASS after fix | Voided shows only Download PDF |
| Client → Billing → "By discipline" | PASS | Joanne Cushing C0048, 08/10/2025–08/10/2026: OT $4,676.09; Physio $9,373.73 + $695.98 scheduled; total $14,745.80; no dropdown. "No discipline" row not testable |
| Email compose connection state | PASS | From ahp@; failing /email/status → retries ~12 s → "Therapy can't reach email right now…", Send/Schedule disabled; no false "isn't connected" |
| Reports "Add calendar billing" | PASS | Picker, "FCA 60% done" prefill, "calendar" tag, appointment leaves calendar, out-of-order/blank % rejected, Take off restores. MYOB status text for exported appointments and release on payment not tested |

Open points: real Stuart Nethercott agreement #22 is **Viewed** on UAT (mirror 2026-10-02), so the
"Open the draft (#23)" button (signed agreements only) was only seen on the ZZ equivalent; a signed-by-link
agreement still shows its "Signing link" box (decision pending with the dev session); "Resend" on a
never-exported linked report entry is by design (emails accounts). Agent cleared localStorage "draft"
keys in the UAT tab — may have removed an unsent email draft of the user.
Leftovers (can't delete): ZZ QA client 67 (inactive), agreements #27–#32, budgets #23–#29, appointments
APT-00626–629 (cancelled).

## AI features run — 2026-10-06 (UAT option A; item 19 + AI foundation, not yet in production)
Result: **mostly PASS**; 4 bugs found, all since FIXED and re-tested PASS on UAT. Bugs: memory file
`project_therapy_regression_bugs_2026-10-02.md`, sections "AI features regression — 2026-10-06",
"AI bug fixes re-test — 2026-10-06", "Nai-Shing closing sentence re-test — 2026-10-06".
Spend approved by the user; 13 questions in total (US$4.74 → US$5.27 spent this month).

| Check | Result | Notes |
|---|---|---|
| Streaming status/text, Asked/Answered times | PASS | |
| Known-answer questions (Jupiter trial 3 Sep 2026 [file 191], Bibo bed, Joanne, Jarrod annual) | PASS | Jarrod detail found deep in a long report and via the backup-zip search |
| Jupiter "end up getting" | PASS | Described as quoted; no order/delivery claim; no leading/trailing comment |
| Follow-ups, several chats at once, already-asked cards, list search/filters | PASS | "Everyone's" only checked with a single asker |
| Source links (new tab; file/zip/attachment open) | PASS | Downloads stubbed; appointment sources not exercised; non-PDF download path not testable (no such source) |
| Filing (auto, manual add/remove, inactive "- INACTIVE", Communications tab, History "· by") | PASS | Old inactive duplicate (C0003) correctly left unfiled |
| Settings → Ask limit block | PASS | After fix: one message, typed question kept, AI overview Limit cell updates after Save |
| AI overview (month by feature/model, doc counts, model per job type persists) | PASS | "Past months" not shown (no earlier data) |
| Reads only relevant pages of long documents | PASS | |
| Answer clean-up (opener/closer) | PASS after fix | Nai-Shing "not recorded" answer needed 2 fixes: closing "…search more broadly?" removed |
| Home-mod answers from the assessment, not quote line items | PASS after fix | |
| Follow-up thread flicker | PASS after fix | Sampled every ~200 ms for 35 s |
| Email list arrival times | PASS | Today "4:30 pm", earlier this year "5 Oct, 11:33 am"; older-with-year not testable (oldest email Mar 2026) |

Not tested: practitioner/Ask-only role checks for the AI changes (need a local copy), restart
mid-answer ("interrupted"), auto-filing of an inactive client, "Past months".
Settings changed and restored: Ask limit 20 → 0.01 → 20; Quick jobs model Haiku 4.5 → Nova Pro →
Haiku 4.5 (saving now stores ai_tier_models {"fast": Haiku 4.5} explicitly).
Leftovers on UAT: Ask conversations 83–92 (no delete control; all taken off the real clients they
auto-filed to, History keeps filed/removed rows); ZZ QA client 66 (inactive).
Tip for the next run: a "similar question asked before" card appears when re-asking — use "Ask anyway".

## Last full run — 2026-10-01 (UAT option A + local copy option B)
Result: **items 1–17 incl. 7b all PASS on their core flows**; 7 minor bugs (1 security), all
unfixed at the time of the run — see memory file `project_therapy_regression_bugs_2026-10-01.md`.
UAT test data on ZZ QA clients 91 and 92. Local copy covered practitioner-role checks, item 14
(by API), sending via the fake Graph server, PDF text, and item 8's required/folder/calculated checks.

| Item | Result | Notes |
|---|---|---|
| 1 Add client | PASS | Contacts, Merge/Undo merge, pagination OK. Bugs: bad-email contact makes Create fail silently (400, no message); duplicate banner stays after create and lists itself; merged duplicate still offers Reactivate + banner |
| 2 Book appointment | PASS | |
| 3 Edit appointment | PASS | Wide window, five buttons on one row |
| 4 Cancel, no fee | PASS | |
| 5 Late cancellation | PASS | Billing adjustments apply to the late fee; Don't bill / Revert OK |
| 6 Session notes | PASS | Legacy notes tested with synthetic data only (no genuine old-style notes on UAT) |
| 7 Download / email | PASS | Send never clicked |
| 7b Client files | PASS with gap | "Notify client" on Files tab not clicked (denied by classifier); the auto-opened draft email preview after Upload final report / Commit was checked |
| 8 Fill in a form | PASS | Required/folder/calculated checks on local copy |
| 9 Invoicing | PASS | Letters/zero-padded invoice numbers, No charge, "Billing updated", overdue reports (practitioner view on local copy). "Export again?" not clicked |
| 10 Templates/Settings/Reports | PASS | Budget Alerts "Send to" persisted; real templates not saved over |
| 11 Report billing | PASS, part unverified | Accounts email not seen in the test mailbox after ~25 min — check peterchen@flexisupport.com.au (possible 2026-10-01 sender change) |
| 12 Report writing | PASS | Version PDFs checked by page count only |
| 13 Audit log | PASS | |
| 14 Sign-in security | PASS (local, by API) | Lockout, forgot-password limit, 8-char minimum, reset-link invalidation, no password_hash |
| 15 Email filing | PASS | Bug: sidebar Email count stale after "Move back to Unfiled". Fresh inbound auto-filing only seen on local seed |
| 16 Email writing/sending | PASS | No real send on UAT; Undo send, Schedule send → Cancel on UAT; real send via fake Graph locally. Bug: only first line of compose body clickable. "Send now" not tested |
| 17 Tasks | PASS | Waiting→To do on follow-up date and Done/Keep after a real send not tested |

Security (low-medium, probably older): a practitioner-role login gets 200 from GET /api/audit-logs
(no permission check) and GET /api/settings (bank details, Maps key, Graph ids).

Real data touched: six real emails (shelley@qscs.com.au thread) filed to QA client 91 then moved
back to Unfiled via the app — now carry the "never auto-filed" flag. No real tasks changed.
Cleanup gaps (can't hard-delete): QA clients 91–92 (deactivated), 6 cancelled appointments,
funding periods 66–67, form response 17, 2 uploaded images, voided report entries, APT-00637
"No charge" row on MYOB Invoices, an extra billing email.

Re-test of the fixes, 2026-10-01 (post-fix, UAT option A + local copy for practitioner roles): bugs
#1, #2, #3, #4, #6, #7 all PASS, no new bugs; #5 not a code change and not verifiable from the
browser (the email goes to the UAT test inbox). Details in the bug memory file, "Re-test 2026-10-01
(post-fix)". Notes: finance and admin also get the trimmed /api/settings (default role permissions
give them no settings access); the duplicate banner on the new-client form behind the "Client
created" popup briefly lists the client itself, then disappears (cosmetic). Test leftovers: ZZ QA
clients 93–95 deactivated, task 23 Done.

## Previous full run — 2026-09-29 (UAT, option A, user's own sign-in)
Result: **items 1–13 incl. 7b all PASS**; no functional failures, no console/network errors.
Test data was on QA client "ZZ QA Regression 2026-09-29" (id 87). Bugs: see memory file
`project_therapy_regression_bugs_2026-09-29.md`.

| Item | Result | Notes |
|---|---|---|
| 1 Add client | PASS | Duplicate-client warning appears on re-entering existing name + email ("matched on email") |
| 2 Book appointment | PASS | |
| 3 Edit appointment | PASS | |
| 4 Cancel, no fee | PASS | A billed late-cancel (LC) appointment stays visible (faded red) — looks intentional; wording above may need an LC exception |
| 5 Late cancellation | PASS | Billed and unbilled paths |
| 6 Session notes | PASS | Incl. legacy notes, drafts, templates |
| 7 Download / email | PASS | Both entry points; Send not clicked |
| 7b Client files | PASS | |
| 8 Fill in a form | PASS (limited) | UAT has no required fields, folders or calculated field — those checks not exercisable there (use a local copy) |
| 9 Invoicing | PASS | Manual MYOB edits, MYOB Invoices tiles ("chosen / all dates", future appointments hidden) all OK |
| 10 Templates/Settings/Reports | PASS | |
| 11 Report billing | PASS (part unverified) | Accounts email + MYOB CSV not verified — no access to the UAT test mailbox |
| 12 Report writing | PASS | |
| 13 Audit log | PASS | "Load older" 200 → 400, filter resets |

Also verified: Clients pagination (1–50 of 51, Prev/Next, filter resets to page 1).

Known issue (low): voiding the only billed entry on a report leaves the report file "Draft shared"
with a live link that can't be deleted/unshared (409 "billed report"). **Fixed on UAT 2026-09-29**
— see item 11 "Delete a fully voided report" (report 7 / file 203 can now be cleaned up that way).

Cleanup gaps (app cannot hard-delete): QA client 87 + filler clients 88–90 still active, form
response 16, funding period 65, billed report 7 (file 203), two /api/report-images uploads.

## Fixes released to production 2026-11-04 (re-test these)
- Item 15/17, **Undo filing and tasks:** file an unfiled email that has a task to a client, then Undo: the client
  comes off the task, and task history says "Client removed: <name>". A client already on the task before the
  filing stays, as does a client another email on that task still links to. Filings made before this release
  undo as before and leave the task alone.
- Clients > Funding, **deleting a period in use:** delete a period used by appointments or reports: a "Can't
  delete funding period" window gives the counts, and the period stays. An unused period still deletes.

## Released to production 2026-11-05 (re-test these)
- Item 16, **keys while composing:** with a reply open, arrow keys and j/k must not change the email behind it,
  and Cmd+Enter must send only (the email behind must not get filed). With the window closed, arrows still move
  through the list.
- Item 16, **original email in reply/forward:** shows open under the editor with its formatting (HTML email, not
  only plain text). Remote pictures stay blocked. Sent copy still has the original below the reply text.
- Item 18, **agreement budget:** a signed agreement with a linked budget shows that budget's figure in the header
  and the bar (C0006: $11,490.14, 104%, not $3,879.80, 308%). Older agreements with no linked budget keep their
  typed figure. The appointment window's budget warning uses the same figure.
- Item 16, **compose in a new window:** the arrow icon in the compose header opens the email in its own browser
  window with the draft and original email; the first window's compose closes. Refresh keeps it. Send shows the
  countdown and Undo there, then the window closes itself; Undo brings the draft back in that window. Blocked
  pop-ups show a message and the draft stays. A failed send keeps the window open.
- Item 13, **Who's on:** Audit Log has a Who's on panel: names, Active now, first/last times, active minutes, IP;
  click a name for minute-by-minute pages and clients; pick an earlier day. Real client IPs should show (not
  127.0.0.1). An open idle tab must not count as active. **login** and **login_failed** rows appear in the log
  with name and IP. Practitioners get 403 on /api/audit-logs/activity.


## Released to production 2026-11-17 (re-test these)

- **Report drafts watermarked “DRAFT ONLY”** (1f6f6be2): see the first item under "Changed since the last full run" (a)–(h). On production all 10 existing previews were remade at start-up ("Report previews: 10 of 10 remade"); 2 pending and 8 released at the time.
