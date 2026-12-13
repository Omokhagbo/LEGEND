# LEGEND HOTEL | P Rooms — Setup, Configuration & Verification Guide

## 1. Current Configuration Status (Action Required Before Live Sign-In)

1. **Firebase Project Provisioned**: `gen-lang-client-0469484587` (Firestore Database ID: `ai-studio-0fdcc05b-773c-4f75-be03-372999cfb200`), with hardened `firestore.rules` deployed.
2. **Project Ownership & IAM (Pending Confirmation / Setup)**:
   - Because the Node.js server uses **Firebase Admin SDK** for server-side Firestore transactions, token revocation checks (`verifyIdToken(token, true)`), and owner-only staff account creation (`createUser`, `updateUser`, `generatePasswordResetLink`), the Firebase project must be a **standard user-owned Google Cloud / Firebase project** with Cloud Billing enabled (not a Google-hosted Starter Tier project).
   - If `gen-lang-client-0469484587` is currently a Starter Tier project, upgrade ("grow out") the project in the Google Cloud Console (`https://console.cloud.google.com/welcome`, see `https://docs.cloud.google.com/docs/starter-tier`).
   - Grant the AI Studio preview service account **only** these minimum IAM roles in **Google Cloud Console → IAM & Admin → IAM** for project `gen-lang-client-0469484587`:
     - Service Account Email: `ais-sandbox@ais-europe-west2-bb4cfe14c2774.iam.gserviceaccount.com`
     - `roles/datastore.user` (Cloud Datastore User — for server-side Firestore reads/writes)
     - `roles/firebaseauth.admin` (Firebase Authentication Admin — for owner-only staff account provisioning, disabling, token revocation, and password reset links)
   - *(Note: When deploying to production Cloud Run/App Hosting under a different runtime service account, grant `roles/datastore.user` and `roles/firebaseauth.admin` to that production service account as well.)*
3. **Firebase Authentication / Identity Platform Settings (Manual Console Steps)**:
   - Open **Firebase Console → Authentication → Sign-in method** for `gen-lang-client-0469484587`:
     1. Enable **Email/Password** provider (keep **Email link (passwordless sign-in)** disabled unless desired).
   - Upgrade/enable **Identity Platform** in **Google Cloud Console → Identity Platform → Settings → Security**:
     1. **Uncheck / Disable "Enable create (sign-up)"** under **User actions** so public end-user account creation is blocked at the provider level (only the server's Firebase Admin SDK can create accounts).
     2. Keep **Disable user** / token revocation active.
4. **Configure Sole Owner Environment Secrets (Outside the Browser)**:
   - In **Firebase Console → Authentication → Users**, create your sole owner account (or choose an existing UID), and copy its **User UID**.
   - In AI Studio **Settings → Secrets** (or server `.env` in deployment):
     - `OWNER_UID=<your-fixed-firebase-auth-uid>`
     - `OWNER_EMAIL=<your-work-email>`
     - `OWNER_NAME=<your-full-name>`
5. **Run the One-Time Trusted Owner Setup Command**:
   ```bash
   npm run setup-owner -- --uid="<OWNER_UID>" --email="<OWNER_EMAIL>" --name="<OWNER_NAME>"
   ```
   This binds the sole owner account in `/staff/{OWNER_UID}`, logs `owner_setup` in `/adminAuditLog`, and idempotently seeds all **31 P Rooms** (`P037`–`P541`) without overwriting existing room data.

---

## 2. Two-Account Verification Checklist

1. **Owner Sign-In & Seeding**:
   - Sign in with the owner email/password on the Sign-In screen.
   - Confirm the Room Board opens directly with all **31 rooms** (`P037`–`P541`) sorted by floor (`Ground` through `Fifth`) and room number, with `—` for unset statuses and totals `All Rooms: 31`, `Occupied: 0`, `Vacant: 0`, `Vacant + Inspected: 0`.
2. **Create Housekeeping & Front Office Accounts**:
   - Open **Staff & Audit** (owner-only), create one **Housekeeping** account and one **Front Office** account. Confirm no Admin/Owner role option exists in the form.
   - Copy each generated expiring password setup link to set their passwords.
3. **Role Enforcement & Real-Time Sync**:
   - Sign in on Device/Browser A as **Housekeeping** and Device/Browser B as **Front Office**.
   - On Device A, tap `—` in **Housekeeping** for `P037` and choose `Dirty`. Confirm immediate save indicator, no change to Front Office (`—`), and instant real-time update on Device B.
   - Confirm Housekeeping cannot edit Front Office (read-only display, easy to read) and Front Office cannot edit Housekeeping.
4. **Simultaneous Edits & Conflict Handling**:
   - On `P240`, edit **Housekeeping** from Device A (`Clean`) and **Front Office** from Device B (`Vacant`): confirm both save cleanly without conflict.
   - Attempt a stale edit to the same field from a second owner/HK tab before refreshing: confirm the conflict alert shows the latest status so the user can decide again.
5. **History & Revocation**:
   - Click **History** on `P037` and verify newest-first entries with `Africa/Lagos` (`WAT`) timestamps and staff attribution.
   - As Owner, disable the Housekeeping account in **Staff & Audit**. Confirm their open session is immediately signed out and blocked from reading/updating data, while their past history entries remain preserved.

---

## 3. Deployment Steps

1. Run automated checks locally:
   ```bash
   npm test
   npm run lint
   npm run lint:rules
   npm run build
   ```
2. Ensure `OWNER_UID`, `OWNER_EMAIL`, and `OWNER_NAME` are set in the production runtime environment (never in `VITE_*` client vars).
3. Deploy `firestore.rules` to Firebase (`firebase deploy --only firestore:rules` or via AI Studio).
4. Start the production server (`NODE_ENV=production npm start`).
