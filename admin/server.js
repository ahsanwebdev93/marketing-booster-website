require("dotenv").config();

const crypto = require("node:crypto");
const { promisify } = require("node:util");
const path = require("node:path");
const express = require("express");
const rateLimit = require("express-rate-limit");
const session = require("express-session");
const helmet = require("helmet");
const nodemailer = require("nodemailer");
const { createDatabase } = require("./database");

const rootDir = path.resolve(__dirname, "..");
const scrypt = promisify(crypto.scrypt);
const serviceSeeds = [
    ["online-store-development", "Online Store Development"],
    ["mobile-apps-ecommerce", "E-commerce Mobile Apps"],
    ["integrations", "E-commerce Integrations"],
    ["marketplace-management", "Marketplace Management"],
    ["marketing-and-design", "E-commerce Marketing and Design"],
    ["youtube-automation-ai", "YouTube Automation with AI"],
    ["web-development", "Web Development"],
    ["mobile-app-development", "Mobile App Development"],
    ["custom-software", "Custom Software"],
    ["ui-ux-design", "UI/UX Design"],
    ["ai-and-automation", "AI and Automation"],
    ["cloud-and-devops", "Cloud and DevOps"],
    ["testing-and-security", "Testing and Security"],
    ["maintenance-and-support", "Maintenance and Support"]
];

function createApp(options = {}) {
    const env = options.env || process.env;
    const email = String(env.ADMIN_EMAIL || "").trim().toLowerCase();
    const password = String(env.ADMIN_PASSWORD || "");
    const secret = String(env.SESSION_SECRET || "");

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        throw new Error("Set ADMIN_EMAIL to a valid administrator email.");
    }
    if (password.length < 8) {
        throw new Error("Set ADMIN_PASSWORD to a unique password of at least 8 characters.");
    }
    if (secret.length < 32) {
        throw new Error("Set SESSION_SECRET to a random value of at least 32 characters.");
    }

    const appBaseUrl = String(env.APP_BASE_URL || `http://localhost:${env.PORT || 3000}`).replace(/\/+$/, "");
    let parsedAppBaseUrl;
    try {
        parsedAppBaseUrl = new URL(appBaseUrl);
    } catch {
        throw new Error("Set APP_BASE_URL to a valid HTTP(S) origin.");
    }
    if (!["http:", "https:"].includes(parsedAppBaseUrl.protocol)
        || parsedAppBaseUrl.pathname !== "/" || parsedAppBaseUrl.search || parsedAppBaseUrl.hash
        || (env.NODE_ENV === "production" && parsedAppBaseUrl.protocol !== "https:")) {
        throw new Error("APP_BASE_URL must be an HTTP(S) origin, and HTTPS in production.");
    }

    const smtpFields = [env.SMTP_HOST, env.SMTP_USER, env.SMTP_PASSWORD, env.SMTP_FROM];
    const smtpConfigured = smtpFields.every((value) => String(value || "").trim());
    const smtpPartiallyConfigured = smtpFields.some((value) => String(value || "").trim()) && !smtpConfigured;
    const smtpPort = Number(env.SMTP_PORT || 587);
    if (smtpConfigured && (!Number.isInteger(smtpPort) || smtpPort < 1 || smtpPort > 65535)) {
        throw new Error("SMTP_PORT must be a valid port number.");
    }
    const mailer = options.mailer || (smtpConfigured
        ? nodemailer.createTransport({
            host: String(env.SMTP_HOST).trim(),
            port: smtpPort,
            secure: String(env.SMTP_SECURE || "").toLowerCase() === "true" || smtpPort === 465,
            auth: {
                user: String(env.SMTP_USER),
                pass: String(env.SMTP_PASSWORD)
            },
            tls: { minVersion: "TLSv1.2" },
            connectionTimeout: 15000,
            greetingTimeout: 15000,
            socketTimeout: 15000
        })
        : null);

    const dataDir = options.dataDir || path.join(rootDir, "data");
    const db = createDatabase({ env, dataDir, databasePath: options.databasePath, serviceSeeds });

    class DatabaseSessionStore extends session.Store {
        get(sid, callback) {
            Promise.resolve(db.get("SELECT sess, expires FROM sessions WHERE sid = ?", [sid]))
                .then(async (row) => {
                    if (!row) return callback(null, null);
                    if (row.expires <= Date.now()) {
                        await db.run("DELETE FROM sessions WHERE sid = ?", [sid]);
                        return callback(null, null);
                    }
                    callback(null, JSON.parse(row.sess));
                })
                .catch(callback);
        }

        set(sid, sess, callback = () => {}) {
            const expires = sess.cookie && sess.cookie.expires
                ? new Date(sess.cookie.expires).getTime()
                : Date.now() + 86400000;
            Promise.resolve(db.run(`
                    INSERT INTO sessions (sid, sess, expires) VALUES (?, ?, ?)
                    ON CONFLICT(sid) DO UPDATE SET sess = excluded.sess, expires = excluded.expires
                `, [sid, JSON.stringify(sess), expires]))
                .then(() => callback(null), callback);
        }

        destroy(sid, callback = () => {}) {
            Promise.resolve(db.run("DELETE FROM sessions WHERE sid = ?", [sid]))
                .then(() => callback(null), callback);
        }

        touch(sid, sess, callback = () => {}) {
            const expires = sess.cookie && sess.cookie.expires
                ? new Date(sess.cookie.expires).getTime()
                : Date.now() + 86400000;
            Promise.resolve(db.run("UPDATE sessions SET expires = ? WHERE sid = ?", [expires, sid]))
                .then(() => callback(null), callback);
        }
    }

    const app = express();
    app.disable("x-powered-by");
    app.set("trust proxy", env.NODE_ENV === "production" ? 1 : false);
    app.use((req, res, next) => {
        db.ready.then(() => next(), next);
    });
    app.use(helmet({
        contentSecurityPolicy: {
            directives: {
                defaultSrc: ["'self'"],
                baseUri: ["'self'"],
                fontSrc: ["'self'", "https://cdnjs.cloudflare.com", "data:"],
                formAction: ["'self'"],
                frameAncestors: ["'none'"],
                imgSrc: ["'self'", "data:", "https://images.unsplash.com"],
                scriptSrc: ["'self'"],
                styleSrc: ["'self'", "'unsafe-inline'", "https://cdnjs.cloudflare.com"],
                connectSrc: ["'self'"],
                objectSrc: ["'none'"],
                upgradeInsecureRequests: env.NODE_ENV === "production" ? [] : null
            }
        }
    }));
    app.use(session({
        name: "mb.admin",
        secret,
        store: new DatabaseSessionStore(),
        resave: false,
        saveUninitialized: false,
        cookie: {
            httpOnly: true,
            sameSite: "strict",
            secure: env.NODE_ENV === "production",
            maxAge: 8 * 60 * 60 * 1000
        }
    }));
    app.use(express.json({ limit: "20kb", type: "application/json" }));

    const loginLimiter = rateLimit({
        windowMs: 15 * 60 * 1000,
        limit: 8,
        standardHeaders: "draft-7",
        legacyHeaders: false,
        message: { error: "Too many sign-in attempts. Try again in 15 minutes." }
    });
    const leadLimiter = rateLimit({
        windowMs: 15 * 60 * 1000,
        limit: 5,
        standardHeaders: "draft-7",
        legacyHeaders: false,
        message: { error: "Too many messages. Please try again later." }
    });
    const trackingLimiter = rateLimit({
        windowMs: 15 * 60 * 1000,
        limit: 120,
        standardHeaders: "draft-7",
        legacyHeaders: false,
        message: { error: "Page-view limit reached. Try again later." }
    });
    const userLoginLimiter = rateLimit({
        windowMs: 15 * 60 * 1000,
        limit: 8,
        standardHeaders: "draft-7",
        legacyHeaders: false,
        message: { error: "Too many sign-in attempts. Try again in 15 minutes." }
    });
    const registrationLimiter = rateLimit({
        windowMs: 60 * 60 * 1000,
        limit: 5,
        standardHeaders: "draft-7",
        legacyHeaders: false,
        message: { error: "Too many account creation attempts. Try again later." }
    });
    const passwordResetLimiter = rateLimit({
        windowMs: 60 * 60 * 1000,
        limit: 5,
        standardHeaders: "draft-7",
        legacyHeaders: false,
        message: { error: "Too many password recovery attempts. Try again later." }
    });
    const passwordSalt = crypto.randomBytes(16);
    const configuredPasswordHash = crypto.scryptSync(password, passwordSalt, 64);
    const dummyUserSalt = crypto.randomBytes(16);

    function csrfToken(req) {
        if (!req.session.csrfToken) req.session.csrfToken = crypto.randomBytes(32).toString("hex");
        return req.session.csrfToken;
    }
    function requireAdmin(req, res, next) {
        if (req.session.admin !== true) return res.status(401).json({ error: "Admin sign-in required." });
        next();
    }
    function requireAdminPage(req, res, next) {
        if (req.session.admin !== true) return res.redirect("/auth/admin-login.html");
        next();
    }
    function requireUser(req, res, next) {
        if (!Number.isSafeInteger(req.session.userId)) {
            return res.status(401).json({ error: "Sign in to your account to continue." });
        }
        next();
    }
    function startUserSession(req, res, next, userId) {
        req.session.regenerate((error) => {
            if (error) return next(error);
            req.session.userId = userId;
            req.session.csrfToken = crypto.randomBytes(32).toString("hex");
            req.session.save((saveError) => {
                if (saveError) return next(saveError);
                res.json({ ok: true, redirect: "/website/index.html" });
            });
        });
    }
    function requireCsrf(req, res, next) {
        const token = req.get("X-CSRF-Token") || (req.body && req.body.csrfToken);
        const expected = req.session.csrfToken;
        if (typeof token !== "string" || typeof expected !== "string") {
            return res.status(403).json({ error: "Your session token expired. Refresh and try again." });
        }
        const tokenBuffer = Buffer.from(token);
        const expectedBuffer = Buffer.from(expected);
        if (tokenBuffer.length !== expectedBuffer.length || !crypto.timingSafeEqual(tokenBuffer, expectedBuffer)) {
            return res.status(403).json({ error: "Your session token expired. Refresh and try again." });
        }
        next();
    }

    app.get("/", (_req, res) => res.redirect("/website/index.html"));
    app.get("/healthz", (_req, res) => res.json({ status: "ok" }));
    app.get("/api/auth/csrf", (req, res) => {
        res.set("Cache-Control", "no-store");
        res.json({ csrfToken: csrfToken(req) });
    });
    app.post("/api/auth/login", loginLimiter, requireCsrf, (req, res, next) => {
        const submittedEmail = String(req.body && req.body.email || "").trim().toLowerCase();
        const submittedPassword = String(req.body && req.body.password || "");
        crypto.scrypt(submittedPassword, passwordSalt, 64, (hashError, submittedHash) => {
            if (hashError) return next(hashError);
            const credentialsMatch = submittedEmail === email
                && crypto.timingSafeEqual(submittedHash, configuredPasswordHash);
            if (!credentialsMatch) return res.status(401).json({ error: "Email or password is incorrect." });

            req.session.regenerate((error) => {
                if (error) return next(error);
                req.session.admin = true;
                req.session.csrfToken = crypto.randomBytes(32).toString("hex");
                req.session.save((saveError) => {
                    if (saveError) return next(saveError);
                    res.json({ ok: true, redirect: "/admin/dashboard.html" });
                });
            });
        });
    });
    app.post("/api/auth/logout", requireAdmin, requireCsrf, (req, res, next) => {
        req.session.destroy((error) => {
            if (error) return next(error);
            res.clearCookie("mb.admin", { httpOnly: true, sameSite: "strict", secure: env.NODE_ENV === "production" });
            res.json({ ok: true, redirect: "/auth/admin-login.html" });
        });
    });
    app.get("/api/auth/session", requireAdmin, (_req, res) => res.json({ authenticated: true }));
    app.post("/api/auth/user-register", registrationLimiter, requireCsrf, async (req, res, next) => {
        const name = String(req.body && req.body.name || "").trim();
        const userEmail = String(req.body && req.body.email || "").trim().toLowerCase();
        const userPassword = String(req.body && req.body.password || "");
        if (name.length < 2 || name.length > 80
            || userEmail.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(userEmail)
            || userPassword.length < 8 || userPassword.length > 128) {
            return res.status(400).json({ error: "Enter a name, valid email, and password between 8 and 128 characters." });
        }

        const salt = crypto.randomBytes(16);
        const hash = await scrypt(userPassword, salt, 64);
        const result = await db.run(`
            INSERT INTO users (name, email, password_salt, password_hash)
            VALUES (?, ?, ?, ?)
            ON CONFLICT(email) DO NOTHING
            RETURNING id
        `, [name, userEmail, salt.toString("hex"), hash.toString("hex")]);
        if (Number(result.changes) === 0) {
            return res.status(409).json({ error: "An account with this email already exists. Sign in instead." });
        }
        startUserSession(req, res, next, Number(result.lastInsertRowid));
    });
    app.post("/api/auth/user-login", userLoginLimiter, requireCsrf, async (req, res, next) => {
        const userEmail = String(req.body && req.body.email || "").trim().toLowerCase();
        const userPassword = String(req.body && req.body.password || "");
        if (userEmail.length > 254 || userPassword.length > 128) {
            return res.status(401).json({ error: "Email or password is incorrect." });
        }
        const user = await db.get(
            "SELECT id, password_salt, password_hash FROM users WHERE email = ?",
            [userEmail]
        );
        const salt = user ? Buffer.from(user.password_salt, "hex") : dummyUserSalt;
        const submittedHash = await scrypt(userPassword, salt, 64);
        const passwordMatches = user
            && crypto.timingSafeEqual(submittedHash, Buffer.from(user.password_hash, "hex"));
        if (!passwordMatches) return res.status(401).json({ error: "Email or password is incorrect." });
        startUserSession(req, res, next, Number(user.id));
    });
    app.get("/api/user/session", async (req, res) => {
        if (!Number.isSafeInteger(req.session.userId)) {
            return res.json({ authenticated: false });
        }
        const user = await db.get("SELECT id, name, email FROM users WHERE id = ?", [req.session.userId]);
        if (!user) return res.json({ authenticated: false });
        res.set("Cache-Control", "no-store");
        res.json({ authenticated: true, user });
    });
    app.patch("/api/user/profile", requireUser, requireCsrf, async (req, res) => {
        const name = String(req.body && req.body.name || "").trim();
        if (name.length < 2 || name.length > 80) {
            return res.status(400).json({ error: "Your name must be between 2 and 80 characters." });
        }
        const result = await db.run("UPDATE users SET name = ? WHERE id = ?", [name, req.session.userId]);
        if (Number(result.changes) === 0) return res.status(401).json({ error: "Account not found. Sign in again." });
        const user = await db.get("SELECT id, name, email FROM users WHERE id = ?", [req.session.userId]);
        res.json({ ok: true, user });
    });
    app.post("/api/auth/user-logout", requireUser, requireCsrf, (req, res, next) => {
        req.session.destroy((error) => {
            if (error) return next(error);
            res.clearCookie("mb.admin", { httpOnly: true, sameSite: "strict", secure: env.NODE_ENV === "production" });
            res.json({ ok: true, redirect: "/website/index.html" });
        });
    });
    app.post("/api/auth/forgot-password", passwordResetLimiter, requireCsrf, async (req, res) => {
        if (!mailer) {
            const error = smtpPartiallyConfigured
                ? "SMTP setup is incomplete. Add the Gmail App Password to SMTP_PASSWORD in .env, then restart the server."
                : "Password recovery email is not configured. Please contact support.";
            return res.status(503).json({ error });
        }
        const userEmail = String(req.body && req.body.email || "").trim().toLowerCase();
        if (userEmail.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(userEmail)) {
            const user = await db.get("SELECT id, email FROM users WHERE email = ?", [userEmail]);
            if (user) {
                const token = crypto.randomBytes(32).toString("base64url");
                const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
                const expiresAt = Date.now() + 30 * 60 * 1000;
                await db.run(
                    "DELETE FROM password_resets WHERE user_id = ? OR expires_at <= ?",
                    [user.id, Date.now()]
                );
                await db.run(
                    "INSERT INTO password_resets (token_hash, user_id, expires_at) VALUES (?, ?, ?)",
                    [tokenHash, user.id, expiresAt]
                );
                const resetUrl = `${appBaseUrl}/auth/reset-password.html?token=${token}`;
                const message = {
                    from: String(env.SMTP_FROM).trim(),
                    to: user.email,
                    subject: "Reset your Marketing Booster password",
                    text: `Use this one-time link within 30 minutes to reset your password:\n${resetUrl}\n\nIf you did not request this, you can ignore this email.`,
                    html: `<p>Use this one-time link within 30 minutes to reset your password:</p><p><a href="${resetUrl}">Reset your password</a></p><p>If you did not request this, you can ignore this email.</p>`,
                    disableFileAccess: true,
                    disableUrlAccess: true
                };
                try {
                    await mailer.sendMail(message);
                } catch (error) {
                    await db.run("DELETE FROM password_resets WHERE token_hash = ?", [tokenHash]);
                    console.error("Password-reset email delivery failed.", { code: error.code || "UNKNOWN" });
                    return res.status(502).json({ error: "The reset email could not be delivered. Please try again or contact support." });
                }
            }
        }
        res.set("Cache-Control", "no-store");
        res.json({
            ok: true,
            message: "If an account matches that email, reset instructions will be sent shortly. Contact support if they do not arrive."
        });
    });
    app.post("/api/auth/reset-password", passwordResetLimiter, async (req, res) => {
        const token = String(req.body && req.body.token || "");
        const newPassword = String(req.body && req.body.password || "");
        if (!/^[A-Za-z0-9_-]{43}$/.test(token) || newPassword.length < 8 || newPassword.length > 128) {
            return res.status(400).json({ error: "The reset link is invalid or expired, or the password is not valid." });
        }

        const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
        const salt = crypto.randomBytes(16);
        const passwordHash = await scrypt(newPassword, salt, 64);
        const resetSucceeded = await db.transaction(async (transaction) => {
            const reset = await transaction.get(`
                    DELETE FROM password_resets
                    WHERE token_hash = ? AND expires_at > ?
                    RETURNING user_id
                `, [tokenHash, Date.now()]);
            if (!reset) return false;

            await transaction.run(
                "UPDATE users SET password_salt = ?, password_hash = ? WHERE id = ?",
                [salt.toString("hex"), passwordHash.toString("hex"), reset.user_id]
            );
            await transaction.run("DELETE FROM password_resets WHERE user_id = ?", [reset.user_id]);
            const activeSessions = await transaction.all("SELECT sid, sess FROM sessions");
            for (const activeSession of activeSessions) {
                if (JSON.parse(activeSession.sess).userId === reset.user_id) {
                    await transaction.run("DELETE FROM sessions WHERE sid = ?", [activeSession.sid]);
                }
            }
            return true;
        });
        if (!resetSucceeded) return res.status(400).json({ error: "The reset link is invalid or expired." });
        res.json({ ok: true, redirect: "/auth/user-login.html" });
    });

    app.post("/api/leads", leadLimiter, async (req, res) => {
        const name = String(req.body && req.body.name || "").trim();
        const leadEmail = String(req.body && req.body.email || "").trim().toLowerCase();
        const phone = String(req.body && req.body.phone || "").trim();
        const message = String(req.body && req.body.message || "").trim();
        if (name.length < 2 || name.length > 100
            || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(leadEmail) || leadEmail.length > 254
            || phone.length > 40 || message.length < 10 || message.length > 3000) {
            return res.status(400).json({ error: "Please enter a valid name, email, and message (10-3000 characters)." });
        }
        let result;
        let databaseError;
        for (let attempt = 0; attempt < 3; attempt += 1) {
            try {
                result = await db.run(
                    "INSERT INTO leads (name, email, phone, message) VALUES (?, ?, ?, ?) RETURNING id",
                    [name, leadEmail, phone, message]
                );
                break;
            } catch (error) {
                databaseError = error;
                if (attempt < 2) await new Promise((resolve) => setTimeout(resolve, 750 * (attempt + 1)));
            }
        }
        if (!result) throw databaseError || new Error("Could not save the inquiry.");
        const leadId = Number(result.lastInsertRowid);
        let emailSent = false;
        if (mailer) {
            const safeText = (value) => String(value).replace(/[&<>"']/g, (character) => ({
                "&": "&amp;",
                "<": "&lt;",
                ">": "&gt;",
                "\"": "&quot;",
                "'": "&#39;"
            })[character]);
            const userMessage = {
                from: String(env.SMTP_FROM).trim(),
                to: leadEmail,
                replyTo: email,
                subject: "We received your Marketing Booster inquiry",
                text: `Hi ${name},\n\nThank you for contacting Marketing Booster. We received your inquiry and our team will get back to you soon.\n\nYour message:\n${message}\n\nInquiry reference: #${leadId}\n`,
                html: `<p>Hi ${safeText(name)},</p><p>Thank you for contacting <strong>Marketing Booster</strong>. We received your inquiry and our team will get back to you soon.</p><p><strong>Your message:</strong></p><p>${safeText(message).replace(/\r?\n/g, "<br>")}</p><p>Inquiry reference: <strong>#${leadId}</strong></p>`
            };
            const adminMessage = {
                from: String(env.SMTP_FROM).trim(),
                to: email,
                replyTo: leadEmail,
                subject: `New website inquiry #${leadId} from ${name}`,
                text: `New project inquiry\n\nName: ${name}\nEmail: ${leadEmail}\nPhone: ${phone || "Not provided"}\n\nMessage:\n${message}\n`,
                html: `<h2>New website inquiry #${leadId}</h2><p><strong>Name:</strong> ${safeText(name)}<br><strong>Email:</strong> ${safeText(leadEmail)}<br><strong>Phone:</strong> ${safeText(phone || "Not provided")}</p><p><strong>Message:</strong></p><p>${safeText(message).replace(/\r?\n/g, "<br>")}</p>`
            };
            try {
                await mailer.sendMail(userMessage);
                await mailer.sendMail(adminMessage);
                emailSent = true;
            } catch (deliveryError) {
                console.error("Inquiry email delivery failed.", { code: deliveryError.code || "UNKNOWN" });
            }
        }
        res.status(201).json({ ok: true, id: leadId, emailSent });
    });

    app.post("/api/track", trackingLimiter, async (req, res) => {
        const page = String(req.body && req.body.page || "");
        if (!/^\/website\/[a-z0-9/_-]{1,160}\.html$/i.test(page)) {
            return res.status(400).json({ error: "Invalid page path." });
        }
        await db.run("INSERT INTO page_views (page) VALUES (?)", [page]);
        res.status(204).end();
    });

    app.get("/api/admin/summary", requireAdmin, async (_req, res) => {
        const leads = await db.get(`
            SELECT COUNT(*) AS total,
                SUM(CASE WHEN status = 'new' THEN 1 ELSE 0 END) AS new
            FROM leads
        `);
        const views = await db.get("SELECT COUNT(*) AS total FROM page_views");
        const services = await db.get("SELECT COUNT(*) AS total FROM services");
        res.json({
            leads: Number(leads.total),
            newLeads: Number(leads.new || 0),
            pageViews: Number(views.total),
            services: Number(services.total)
        });
    });
    app.get("/api/admin/leads", requireAdmin, async (_req, res) => {
        const rows = await db.all(`
            SELECT id, name, email, phone, message, status, created_at AS createdAt
            FROM leads ORDER BY id DESC LIMIT 200
        `);
        res.json({ leads: rows });
    });
    app.patch("/api/admin/leads/:id", requireAdmin, requireCsrf, async (req, res) => {
        const status = String(req.body && req.body.status || "");
        const id = Number(req.params.id);
        if (!Number.isSafeInteger(id) || id < 1 || !["new", "contacted", "closed"].includes(status)) {
            return res.status(400).json({ error: "Invalid lead status." });
        }
        const result = await db.run("UPDATE leads SET status = ? WHERE id = ?", [status, id]);
        if (Number(result.changes) === 0) return res.status(404).json({ error: "Lead not found." });
        res.json({ ok: true });
    });
    app.delete("/api/admin/leads/:id", requireAdmin, requireCsrf, async (req, res) => {
        const id = Number(req.params.id);
        if (!Number.isSafeInteger(id) || id < 1) {
            return res.status(400).json({ error: "Invalid lead ID." });
        }
        const result = await db.run("DELETE FROM leads WHERE id = ?", [id]);
        if (Number(result.changes) === 0) return res.status(404).json({ error: "Lead not found." });
        res.status(204).end();
    });
    app.get("/api/admin/services", requireAdmin, async (_req, res) => {
        res.json({ services: await db.all("SELECT id, title, summary, category, image_url FROM services ORDER BY sort_order") });
    });
    app.post("/api/admin/services", requireAdmin, requireCsrf, async (req, res) => {
        const title = String(req.body && req.body.title || "").trim();
        const summary = String(req.body && req.body.summary || "").trim();
        const category = String(req.body && req.body.category || "development");
        const imageUrl = String(req.body && req.body.image_url || "").trim();
        if (title.length < 2 || title.length > 120 || summary.length > 500 || imageUrl.length > 2000
            || !["ecommerce", "development"].includes(category)) {
            return res.status(400).json({ error: "Use a valid title, summary, and category." });
        }
        const idBase = title.toLowerCase().normalize("NFKD")
            .replace(/[\u0300-\u036f]/g, "")
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-+|-+$/g, "")
            .slice(0, 80);
        if (!idBase) return res.status(400).json({ error: "The service title must include letters or numbers." });
        let id = idBase;
        for (let suffix = 2; ; suffix += 1) {
            const existing = await db.get("SELECT id FROM services WHERE id = ?", [id]);
            if (!existing) break;
            id = `${idBase}-${suffix}`;
        }
        const order = await db.get("SELECT COALESCE(MAX(sort_order), -1) + 1 AS next_order FROM services");
        await db.run(
            "INSERT INTO services (id, title, summary, category, sort_order, image_url) VALUES (?, ?, ?, ?, ?, ?)",
            [id, title, summary, category, Number(order.next_order), imageUrl]
        );
        res.status(201).json({ service: await db.get("SELECT id, title, summary, category, image_url FROM services WHERE id = ?", [id]) });
    });
    app.put("/api/admin/services/:id", requireAdmin, requireCsrf, async (req, res) => {
        const id = String(req.params.id);
        const title = String(req.body && req.body.title || "").trim();
        const summary = String(req.body && req.body.summary || "").trim();
        const category = String(req.body && req.body.category || "");
        const imageUrl = String(req.body && req.body.image_url || "").trim();
        const existing = await db.get("SELECT id FROM services WHERE id = ?", [id]);
        if (!existing) return res.status(404).json({ error: "Service not found." });
        if (title.length < 2 || title.length > 120 || summary.length > 500 || imageUrl.length > 2000
            || (category && !["ecommerce", "development"].includes(category))) {
            return res.status(400).json({ error: "Use a title (2-120 characters) and a summary up to 500 characters." });
        }
        if (category) {
            await db.run("UPDATE services SET title = ?, summary = ?, category = ?, image_url = ? WHERE id = ?", [title, summary, category, imageUrl, id]);
        } else {
            await db.run("UPDATE services SET title = ?, summary = ?, image_url = ? WHERE id = ?", [title, summary, imageUrl, id]);
        }
        res.json({ ok: true });
    });
    app.delete("/api/admin/services/:id", requireAdmin, requireCsrf, async (req, res) => {
        const id = String(req.params.id);
        const result = await db.run("DELETE FROM services WHERE id = ?", [id]);
        if (Number(result.changes) === 0) return res.status(404).json({ error: "Service not found." });
        res.status(204).end();
    });
    app.get("/api/services", async (_req, res) => {
        res.set("Cache-Control", "no-store");
        res.json({ services: await db.all("SELECT id, title, summary, category, image_url FROM services ORDER BY sort_order") });
    });

    for (const legacyPage of ["analytics.html", "campaigns.html", "audience.html", "reports.html", "settings.html"]) {
        app.get(`/admin/${legacyPage}`, requireAdminPage, (_req, res) => res.redirect("/admin/dashboard.html"));
    }
    app.get("/admin/dashbaord.html", requireAdminPage, (_req, res) => res.redirect("/admin/dashboard.html"));
    for (const adminPage of ["dashboard.html", "leads.html", "content.html"]) {
        app.get(`/admin/${adminPage}`, requireAdminPage, (_req, res) => {
            res.sendFile(path.join(rootDir, "admin", adminPage));
        });
    }
    app.use("/admin", requireAdminPage, express.static(path.join(rootDir, "admin"), { index: false }));
    app.use("/website", express.static(path.join(rootDir, "website")));
    app.use("/auth", express.static(path.join(rootDir, "auth")));
    app.use(express.static(rootDir, { index: false, dotfiles: "deny" }));

    app.use((error, _req, res, _next) => {
        console.error(error);
        res.status(500).json({ error: "An unexpected server error occurred." });
    });

    app.locals.ready = db.ready;
    app.locals.closeDatabase = () => db.close();
    return app;
}

if (require.main === module) {
    const app = createApp();
    const port = Number(process.env.PORT || 3000);
    app.listen(port, () => console.log(`Marketing Booster admin server listening on port ${port}`));
}

module.exports = { createApp };
