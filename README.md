# Marketing Booster website and admin

The public website is served from `website/`. The Express app serves the site and API together, including user registration and sign-in, the admin login, lead inbox, editable service-guide titles and summaries, page-view counts, and persistent sessions.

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

Open `http://localhost:3000/` for the public website, `http://localhost:3000/auth/signup.html` to create a user account, and `http://localhost:3000/auth/admin-login.html` for the admin login. Local development uses SQLite at `data/site.sqlite`; `.env` and `data/` are excluded from Git.

## Password recovery email

The user login page includes a one-time password reset flow. To deliver reset links, configure `APP_BASE_URL`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, and `SMTP_FROM` in `.env`, then restart the server. Gmail accounts need an app password; never use or commit your normal email password. Reset tokens expire after 30 minutes, are stored hashed, and can only be used once. Until SMTP is configured, the recovery form directs users to contact support.

When a visitor submits the website inquiry form, the app sends a confirmation email to the visitor and a notification to `ADMIN_EMAIL`. The inquiry remains saved even if email delivery is unavailable.

## Vercel deployment

The project exports its Express app from the root `server.js`, which Vercel detects and runs as a Node.js Function. Set the project Node.js version to 22.x or newer. Vercel's function filesystem is ephemeral, so production uses PostgreSQL instead of the local SQLite file.

1. Connect the GitHub repository `ahsanwebdev93/marketing-booster-website` to the Vercel project. Use the repository root as the Root Directory.
2. Provision a Neon PostgreSQL database and set its pooled connection string as the `DATABASE_URL` environment variable in Vercel. The app creates its tables and service seed rows on startup.
3. Configure these Vercel environment variables for Production and Preview as appropriate: `DATABASE_URL`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `SESSION_SECRET`, `APP_BASE_URL`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, and `SMTP_FROM`. Set `APP_BASE_URL` to the site's HTTPS origin (without a path). Keep secrets in Vercel's environment settings, never in Git.
4. Redeploy after saving environment variables. Check `/healthz`, `/api/auth/csrf`, and the account, lead, and admin flows on the deployment.

The PostgreSQL schema is initialized automatically; SQLite data in a local `data/site.sqlite` file is not copied to the hosted database.

## Checks

Run the backend integration tests with `npm.cmd test`.
