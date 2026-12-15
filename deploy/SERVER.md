# Putting Vigil live on our own server

Vigil runs on one Ubuntu server, next to the other Bright Capital sites, and touches none of them. It gets its
own user, its own Postgres database, its own nginx site and its own local port. No free hosting tier is
involved. The same steps work on Xue's server today and on the company's own VPS later.

## What runs where

| Piece | Where |
|---|---|
| Website (React build) | `/opt/vigil/current/web`, served by nginx |
| API + live chat (Django/Channels on daphne) | `vigil-api` service, `127.0.0.1:18800` only |
| Database | Postgres database `vigil`, user `vigil` |
| Patient files | `/var/lib/vigil/media`, served **only** through signed 10-minute links, never directly |
| Settings + secrets | `/etc/vigil/vigil.env` (created on the server, readable by root and vigil only) |
| Backups | `/var/backups/vigil`, nightly at 02:30 and before every update, kept 14 days |
| Releases | `/opt/vigil/releases/<build>`; `current` and `previous` point at two of them |

## First install (about 10 minutes)

1. Point the domain's DNS A record at the server, for example `vigil.<company-domain>`.
2. Build the package on the laptop: `bash deploy/build.sh`. It prints the file and its SHA-256.
3. Copy it to the server and check the SHA-256 matches.
4. On the server:

   ```
   tar -xzf vigil-<build>.tar.gz deploy/install.sh -O > /tmp/vigil-install.sh
   sudo bash /tmp/vigil-install.sh vigil-<build>.tar.gz vigil.<company-domain>
   ```

5. The installer ends by printing the **private preview login** (once). Until release, the whole site sits
   behind it, so only the owner and testers can reach it.
6. Create the staff account: the installer prints the exact command.
7. Fill the `EMAIL_*` lines in `/etc/vigil/vigil.env` (any SMTP provider), then `sudo systemctl restart vigil-api`.
   Until then, sign-up codes can't be delivered.

## Continue with Bright ID

Vigil can sign people in with their Bright Capital account. Bright ID is installed separately; its guide is
the Bright ID README. To switch the button on:

1. On the Bright ID server, register Vigil. The command prints the secret once:

   ```
   python3 -m brightid.admin add-product vigil Vigil https://vigil.<domain>/api/auth/brightid/callback/
   ```

2. In `/etc/vigil/vigil.env`, set `BRIGHTID_ISSUER=https://id.<domain>` and `BRIGHTID_CLIENT_SECRET=<the secret>`,
   then run `sudo systemctl restart vigil-api`.

The rules for matching people to Vigil accounts:
- A verified email that matches an existing Vigil account links to that account.
- If Vigil never confirmed that account's email, its password is wiped. Nobody proved they owned it.
- Staff and deactivated accounts are never linked.
- New people become patients. Doctors still register through Vigil with their MDCN number.

## Updating

Build a new package and run the same install command with it. The installer:
- backs up the database;
- installs into a new release folder;
- migrates;
- switches over;
- checks the API answers.

If the new build doesn't answer, it switches back to the old one by itself. To go back by hand:
`sudo bash /opt/vigil/current/deploy/rollback.sh`.

## Opening to the public (owner's call, not before)

Run the install again with `VIGIL_PUBLIC=1` in front of `sudo bash ...`. Before that day:

- Each doctor is approved by staff after their MDCN licence is checked.
- The payment provider is connected. Payments stay off until then.
- The privacy notice is reviewed against NDPA 2023.

## Moving to the company VPS later

1. Install on the new server as above.
2. Copy `/etc/vigil/vigil.env`, then restore the latest database and files backup:
   ```
   gunzip -c vigil-db-*.sql.gz | sudo -u vigil psql vigil
   sudo tar -xzf vigil-files-*.tar.gz -C /var/lib/vigil
   ```
3. Move the DNS record.
