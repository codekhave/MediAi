# Vigil by Bright Capital

Medi-AI, rebuilt as a Bright Capital product: symptom triage, verified Nigerian doctors, video consultations,
chat, health records, emergency routing and a health journal. Release comes after the owner's own testing.

## What changed in the rebuild (branch `vigil`)

**Security (17 tests in `backend/apps/users/test_security.py`, each one attacks a hole):**
- The `otp-status` endpoint is removed. It handed out any account's live code, including password resets.
- A reset code can only reset a password; it never logs anyone in. Forgot-password doesn't reveal who has an
  account.
- Nobody can sign up as an admin. Doctors need an MDCN folio number and wait for staff approval.
- `users/access.py` is the one access layer:
  - A doctor sees only the patients they treat.
  - Only the patient can delete their own records.
  - Emergencies, notes, chat (REST and WebSocket) are visible only to the people in them.
- Files (records, chat attachments, doctor credentials) are reachable only through signed 10-minute links,
  never public `/media`.
- Payments: nothing is charged, and only staff can mark a fee as received.
- Production settings are safe by default:
  - DEBUG is off unless switched on.
  - A secret key is required (SECRET_KEY or DJANGO_SECRET_KEY), or the server refuses to start. Without
    DATABASE_URL it warns loudly and runs on SQLite, which the host wipes on deploy.
  - Hosts and CORS are strict, with HSTS and secure cookies.
- **The seed no longer creates accounts.** Earlier deploys created `admin@mediai.com / admin123` and doctor or
  patient logins with known passwords. The seed now locks any that exist.

**Honesty:**
- No invented doctors with real hospitals' names, no fake ratings, views or earnings. Guides are "Vigil
  Editorial: awaiting doctor review" until a verified doctor signs them.
- The "HIPAA" and "SOC-2" claims are removed. Vigil follows the Nigeria Data Protection Act 2023.
- The false "99.98% uptime" banner is removed.
- A credential upload needs the real document, never a placeholder image.

**Nigeria:** the emergency number is 112 everywhere (it was 911). Prices are in naira. The time zone is
Africa/Lagos, and doctors register with their MDCN number.

**Brand:** Vigil by Bright Capital. The Bright Capital palette is applied through the Tailwind theme (jade for
care, night for the house colour) with the house serif.

## Run it locally
    cd backend && copy .env.example .env   (DEBUG=1)
    ..\venv\Scripts\python manage.py migrate && ..\venv\Scripts\python manage.py seed_data
    ..\venv\Scripts\python manage.py createsuperuser      # your own staff account
    ..\venv\Scripts\python manage.py runserver 8000
    cd frontend && npm run dev                             # http://localhost:5173
    ..\venv\Scripts\python manage.py test apps.users.test_security   (with DEBUG=1)

## Where Vigil runs

Vigil runs on our own server, next to the Bright Capital sites. No free hosting tier is used. Xue's server is
used today, and the company's own VPS later. The full guide is [deploy/SERVER.md](deploy/SERVER.md).

- `bash deploy/build.sh` makes the package.
- `deploy/install.sh` installs or updates it, with:
  - Postgres;
  - private file storage on the server's own disk;
  - nightly backups;
  - automatic switch-back if a new build fails its health check;
  - a private login over the whole site until release.
- `venv/Scripts/python.exe deploy/test_install_rehearsal.py` runs the real installer end to end in a sandbox
  (9 scenarios). Run it after any change to `deploy/`.

The old free-tier copy (Render API + Vercel site) should be switched off once Vigil is up on our server.

## The triage Guard and Receipts

Every symptom check passes through the **Guard** after the triage engine. The Guard is hard rules in
`backend/apps/ai_engine/triage_guard.py`, and it can only make the answer safer.
- **Emergency signs.** One clear warning sign makes it an emergency, with "call 112": chest pain, breathing
  trouble, stroke signs, fainting or seizures, heavy bleeding, severe allergy, self-harm thoughts,
  poisoning, severe burns, warning signs in pregnancy, fever with a danger sign, and any fever under 3 months.
- **Fever.** Any fever is at least urgent, with a malaria test.
- **Medicine.** Doses are never printed. Medicine suggestions are removed for children and in pregnancy.
- **The patient sees why.** A "Safety checks" box on the result says what was raised.

**Every rule is a DRAFT.** A licensed doctor must review the rules and sign them off (`status='reviewed'`,
`reviewed_by=<name, MDCN no.>`) before Vigil opens to the public.

Each assessment stores:
- the engine's level;
- the rule set's label (`vigil-triage@<version>#<hash>`);
- the number of its **Receipt**.

Receipts are kept in `VIGIL_RECEIPTS_PATH`, sealed with `VIGIL_RECEIPT_KEY`, and included in the nightly
backup. A receipt holds which rules fired and a pseudonym, never the patient's words or name. The shared
library is `apps/ai_engine/brightguard`, copied from bright-guard.

Not built yet: a doctor queue for assessments flagged `needs_doctor_follow_up`. Until it exists, the patient
is told to book a doctor and is not promised a call.

## Continue with Bright ID

The sign-in and sign-up pages have a "Continue with Bright ID" button for the one Bright Capital account.
It is hidden until the server is configured; see deploy/SERVER.md.
- Code: `backend/apps/users/brightid.py`, plus the copied client `brightid_client.py`.
- Tests: `apps.users.test_brightid`, 12 tests. With `BRIGHTID_SRC` set, they include a full sign-in against a
  real Bright ID server.

## Before opening to the public: owner steps
1. Create your staff account. The installer prints the command.
2. Verify each doctor's MDCN number on the MDCN register before approving them.
3. Set up email (the SMTP lines in `/etc/vigil/vigil.env`) so sign-up codes reach people.
4. Write the privacy notice and terms (NDPA 2023) with a lawyer.
5. Keep payments OFF until a processor is connected.
6. Remove the private login (`VIGIL_PUBLIC=1`) only on release day.
