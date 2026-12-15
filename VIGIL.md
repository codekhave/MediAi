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

## Before going live: owner steps
1. Deploy the `vigil` branch. **The live site still runs the old code and is exposed until then:** the
   otp-status takeover and the `admin123` account.
2. Add a Postgres database and set the variables in `.env.example` on the host.
3. Uploaded files need object storage (Render's disk is wiped on deploy): an S3-compatible bucket plus
   django-storages.
4. Create your staff account with `createsuperuser`. Then verify each doctor's MDCN number on the MDCN
   register before approving them.
5. Write the privacy notice and terms (NDPA 2023) with a lawyer. Payments stay OFF until you connect a
   processor.
