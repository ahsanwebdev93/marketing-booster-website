# Marketing Booster website and admin

The public website is served from `website/`. The Node.js server provides user registration and sign-in, a header profile menu for changing the display name, the admin login, lead inbox, editable service-guide titles and summaries, basic page-view counts, and SQLite persistence.

## Local setup

Requires Node.js 22.13 or newer (the server uses the built-in `node:sqlite` module).

1. Copy `.env.example` to `.env`.
2. Set `ADMIN_EMAIL` and a unique `ADMIN_PASSWORD` of at least 8 characters.
3. Generate a random `SESSION_SECRET` of at least 32 characters. In PowerShell, one option is:

   ```powershell
   node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"
   ```

4. Install and start the app:

   ```powershell
   npm.cmd install
   npm.cmd start
   ```

Open `http://localhost:3000/` for the public website, `http://localhost:3000/auth/signup.html` to create a user account, and `http://localhost:3000/auth/admin-login.html` for the admin login. User accounts, website inquiries, and sessions are stored in `data/site.sqlite`; `.env` and `data/` are excluded from Git.

## Password recovery email

The user login page includes a one-time password reset flow. To deliver reset links, configure `APP_BASE_URL`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, and `SMTP_FROM` in `.env`, then restart the server. Gmail accounts need an app password; never use or commit your normal email password. Reset tokens expire after 30 minutes, are stored hashed, and can only be used once. Until SMTP is configured, the recovery form directs users to contact support.

For deployment, use Node-capable hosting with HTTPS and a persistent disk. Configure the environment variables on the host rather than committing `.env`. The SQLite-backed session store is intended for a single server instance.

## Checks

Run the backend integration tests with `npm.cmd test`.
