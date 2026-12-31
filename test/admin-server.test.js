const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const { createApp } = require("../admin/server");

test("admin login, protected APIs, website leads and service edits work end to end", async (t) => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "marketing-booster-test-"));
    const app = createApp({
        dataDir,
        env: {
            ADMIN_EMAIL: "owner@example.com",
            ADMIN_PASSWORD: "a-strong-test-password-2026",
            SESSION_SECRET: crypto.randomBytes(32).toString("hex"),
            SMTP_HOST: "smtp.gmail.com",
            SMTP_USER: "owner@example.com",
            SMTP_FROM: "Marketing Booster <no-reply@example.com>",
            NODE_ENV: "test"
        }
    });
    const server = app.listen(0);
    await new Promise((resolve) => server.once("listening", resolve));
    t.after(async () => {
        await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
        app.locals.closeDatabase();
        fs.rmSync(dataDir, { recursive: true, force: true });
    });

    const origin = `http://127.0.0.1:${server.address().port}`;
    const anonymousProfile = await fetch(`${origin}/api/user/session`);
    assert.deepEqual(await anonymousProfile.json(), { authenticated: false });
    const csrfResponse = await fetch(`${origin}/api/auth/csrf`);
    assert.equal(csrfResponse.headers.get("cache-control"), "no-store");
    const csrf = (await csrfResponse.json()).csrfToken;
    const cookie = csrfResponse.headers.get("set-cookie").split(";")[0];

    const resetUnavailable = await fetch(`${origin}/api/auth/forgot-password`, {
        method: "POST",
        headers: { Cookie: cookie, "Content-Type": "application/json", "X-CSRF-Token": csrf },
        body: JSON.stringify({ email: "someone@example.com" })
    });
    assert.equal(resetUnavailable.status, 503);
    assert.match((await resetUnavailable.json()).error, /App Password/);

    const blockedPage = await fetch(`${origin}/admin/dashboard.html`, {
        headers: { Cookie: cookie },
        redirect: "manual"
    });
    assert.equal(blockedPage.status, 302);
    assert.equal(blockedPage.headers.get("location"), "/auth/admin-login.html");
    const blockedApi = await fetch(`${origin}/api/admin/summary`, { headers: { Cookie: cookie } });
    assert.equal(blockedApi.status, 401);
    const invalidCsrf = await fetch(`${origin}/api/auth/login`, {
        method: "POST",
        headers: { Cookie: cookie, "Content-Type": "application/json", "X-CSRF-Token": "x".repeat(64) },
        body: JSON.stringify({ email: "owner@example.com", password: "a-strong-test-password-2026" })
    });
    assert.equal(invalidCsrf.status, 403);

    const invalidLogin = await fetch(`${origin}/api/auth/login`, {
        method: "POST",
        headers: { Cookie: cookie, "Content-Type": "application/json", "X-CSRF-Token": csrf },
        body: JSON.stringify({ email: "owner@example.com", password: "wrong-password" })
    });
    assert.equal(invalidLogin.status, 401);

    const login = await fetch(`${origin}/api/auth/login`, {
        method: "POST",
        headers: { Cookie: cookie, "Content-Type": "application/json", "X-CSRF-Token": csrf },
        body: JSON.stringify({ email: "owner@example.com", password: "a-strong-test-password-2026" })
    });
    assert.equal(login.status, 200);
    const adminCookie = login.headers.get("set-cookie").split(";")[0];
    const protectedPage = await fetch(`${origin}/admin/dashboard.html`, { headers: { Cookie: adminCookie } });
    assert.equal(protectedPage.status, 200);
    const legacyRedirect = await fetch(`${origin}/admin/dashbaord.html`, {
        headers: { Cookie: adminCookie },
        redirect: "manual"
    });
    assert.equal(legacyRedirect.status, 302);
    assert.equal(legacyRedirect.headers.get("location"), "/admin/dashboard.html");
    const adminCsrfResponse = await fetch(`${origin}/api/auth/csrf`, { headers: { Cookie: adminCookie } });
    const adminCsrf = (await adminCsrfResponse.json()).csrfToken;

    const leadResponse = await fetch(`${origin}/api/leads`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            name: "Test Visitor", email: "visitor@example.com", phone: "03123456789",
            message: "I would like to discuss a new online store."
        })
    });
    assert.equal(leadResponse.status, 201);

    const leadListResponse = await fetch(`${origin}/api/admin/leads`, { headers: { Cookie: adminCookie } });
    const leads = (await leadListResponse.json()).leads;
    assert.equal(leads.length, 1);
    assert.equal(leads[0].name, "Test Visitor");

    const statusUpdate = await fetch(`${origin}/api/admin/leads/${leads[0].id}`, {
        method: "PATCH",
        headers: { Cookie: adminCookie, "Content-Type": "application/json", "X-CSRF-Token": adminCsrf },
        body: JSON.stringify({ status: "contacted" })
    });
    assert.equal(statusUpdate.status, 200);
    const updatedLeadsResponse = await fetch(`${origin}/api/admin/leads`, { headers: { Cookie: adminCookie } });
    assert.equal((await updatedLeadsResponse.json()).leads[0].status, "contacted");

    const invalidLeadDelete = await fetch(`${origin}/api/admin/leads/not-an-id`, {
        method: "DELETE",
        headers: { Cookie: adminCookie, "X-CSRF-Token": adminCsrf }
    });
    assert.equal(invalidLeadDelete.status, 400);

    const serviceUpdate = await fetch(`${origin}/api/admin/services/online-store-development`, {
        method: "PUT",
        headers: { Cookie: adminCookie, "Content-Type": "application/json", "X-CSRF-Token": adminCsrf },
        body: JSON.stringify({ title: "Storefronts for growing brands", summary: "A tailored online shop." })
    });
    assert.equal(serviceUpdate.status, 200);
    const publicServicesResponse = await fetch(`${origin}/api/services`);
    const publicServices = (await publicServicesResponse.json()).services;
    assert.equal(publicServices[0].title, "Storefronts for growing brands");

    const createService = await fetch(`${origin}/api/admin/services`, {
        method: "POST",
        headers: { Cookie: adminCookie, "Content-Type": "application/json", "X-CSRF-Token": adminCsrf },
        body: JSON.stringify({
            title: "API Development",
            summary: "Build reliable APIs for connected products.",
            category: "development",
            image_url: "https://example.com/api.jpg"
        })
    });
    assert.equal(createService.status, 201);
    const createdService = (await createService.json()).service;
    assert.equal(createdService.id, "api-development");
    assert.equal(createdService.category, "development");
    assert.equal(createdService.image_url, "https://example.com/api.jpg");

    const editCreatedService = await fetch(`${origin}/api/admin/services/api-development`, {
        method: "PUT",
        headers: { Cookie: adminCookie, "Content-Type": "application/json", "X-CSRF-Token": adminCsrf },
        body: JSON.stringify({
            title: "API Integration",
            summary: "Connect systems with secure APIs.",
            category: "development"
        })
    });
    assert.equal(editCreatedService.status, 200);

    const deleteCreatedService = await fetch(`${origin}/api/admin/services/api-development`, {
        method: "DELETE",
        headers: { Cookie: adminCookie, "X-CSRF-Token": adminCsrf }
    });
    assert.equal(deleteCreatedService.status, 204);

    const trackResponse = await fetch(`${origin}/api/track`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ page: "/website/index.html" })
    });
    assert.equal(trackResponse.status, 204);
    const summaryResponse = await fetch(`${origin}/api/admin/summary`, { headers: { Cookie: adminCookie } });
    assert.deepEqual(await summaryResponse.json(), { leads: 1, newLeads: 0, pageViews: 1, services: 14 });

    const deleteLead = await fetch(`${origin}/api/admin/leads/${leads[0].id}`, {
        method: "DELETE",
        headers: { Cookie: adminCookie, "X-CSRF-Token": adminCsrf }
    });
    assert.equal(deleteLead.status, 204);
    const deletedLeadList = await fetch(`${origin}/api/admin/leads`, { headers: { Cookie: adminCookie } });
    assert.deepEqual((await deletedLeadList.json()).leads, []);

    const logout = await fetch(`${origin}/api/auth/logout`, {
        method: "POST",
        headers: { Cookie: adminCookie, "X-CSRF-Token": adminCsrf }
    });
    assert.equal(logout.status, 200);
    const blockedAfterLogout = await fetch(`${origin}/api/admin/summary`, { headers: { Cookie: adminCookie } });
    assert.equal(blockedAfterLogout.status, 401);
});

test("admin startup rejects missing or weak credentials", () => {
    assert.throws(() => createApp({ dataDir: os.tmpdir(), env: {} }), /ADMIN_EMAIL/);
    assert.throws(() => createApp({
        dataDir: os.tmpdir(),
        env: { ADMIN_EMAIL: "owner@example.com", ADMIN_PASSWORD: "short7", SESSION_SECRET: "x".repeat(32) }
    }), /ADMIN_PASSWORD/);
});

test("user registration, sign-in, and editable profile persist securely", async (t) => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "marketing-booster-users-test-"));
    const sentEmails = [];
    const app = createApp({
        dataDir,
        mailer: { sendMail: async (message) => { sentEmails.push(message); } },
        env: {
            ADMIN_EMAIL: "owner@example.com",
            ADMIN_PASSWORD: "a-strong-test-password-2026",
            SESSION_SECRET: crypto.randomBytes(32).toString("hex"),
            APP_BASE_URL: "https://app.example.test",
            SMTP_FROM: "Marketing Booster <no-reply@example.test>",
            NODE_ENV: "test"
        }
    });
    const server = app.listen(0);
    await new Promise((resolve) => server.once("listening", resolve));
    t.after(async () => {
        await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
        app.locals.closeDatabase();
        fs.rmSync(dataDir, { recursive: true, force: true });
    });

    const origin = `http://127.0.0.1:${server.address().port}`;
    const csrfResponse = await fetch(`${origin}/api/auth/csrf`);
    const csrfToken = (await csrfResponse.json()).csrfToken;
    const cookie = csrfResponse.headers.get("set-cookie").split(";")[0];
    const registration = await fetch(`${origin}/api/auth/user-register`, {
        method: "POST",
        headers: { Cookie: cookie, "Content-Type": "application/json", "X-CSRF-Token": csrfToken },
        body: JSON.stringify({ name: "Rana User", email: "rana@example.com", password: "secure-user-pass-2026" })
    });
    assert.equal(registration.status, 200);
    assert.equal((await registration.json()).redirect, "/website/index.html");
    const userCookie = registration.headers.get("set-cookie").split(";")[0];

    const currentProfile = await fetch(`${origin}/api/user/session`, { headers: { Cookie: userCookie } });
    assert.deepEqual((await currentProfile.json()).user, {
        id: 1, name: "Rana User", email: "rana@example.com"
    });

    const userCsrfResponse = await fetch(`${origin}/api/auth/csrf`, { headers: { Cookie: userCookie } });
    const userCsrf = (await userCsrfResponse.json()).csrfToken;
    const duplicate = await fetch(`${origin}/api/auth/user-register`, {
        method: "POST",
        headers: { Cookie: userCookie, "Content-Type": "application/json", "X-CSRF-Token": userCsrf },
        body: JSON.stringify({ name: "Another User", email: "RANA@example.com", password: "secure-user-pass-2026" })
    });
    assert.equal(duplicate.status, 409);

    const profileUpdate = await fetch(`${origin}/api/user/profile`, {
        method: "PATCH",
        headers: { Cookie: userCookie, "Content-Type": "application/json", "X-CSRF-Token": userCsrf },
        body: JSON.stringify({ name: "Rana Khan" })
    });
    assert.equal(profileUpdate.status, 200);
    assert.equal((await profileUpdate.json()).user.name, "Rana Khan");

    const logout = await fetch(`${origin}/api/auth/user-logout`, {
        method: "POST",
        headers: { Cookie: userCookie, "X-CSRF-Token": userCsrf }
    });
    assert.equal(logout.status, 200);
    const blockedProfile = await fetch(`${origin}/api/user/session`, { headers: { Cookie: userCookie } });
    assert.equal(blockedProfile.status, 200);
    assert.deepEqual(await blockedProfile.json(), { authenticated: false });

    const newCsrfResponse = await fetch(`${origin}/api/auth/csrf`);
    const newCsrf = (await newCsrfResponse.json()).csrfToken;
    const login = await fetch(`${origin}/api/auth/user-login`, {
        method: "POST",
        headers: {
            Cookie: newCsrfResponse.headers.get("set-cookie").split(";")[0],
            "Content-Type": "application/json",
            "X-CSRF-Token": newCsrf
        },
        body: JSON.stringify({ email: "rana@example.com", password: "secure-user-pass-2026" })
    });
    assert.equal(login.status, 200);
    const signedInProfile = await fetch(`${origin}/api/user/session`, {
        headers: { Cookie: login.headers.get("set-cookie").split(";")[0] }
    });
    assert.equal((await signedInProfile.json()).user.name, "Rana Khan");

    const forgotCsrfResponse = await fetch(`${origin}/api/auth/csrf`);
    const forgotCookie = forgotCsrfResponse.headers.get("set-cookie").split(";")[0];
    const forgotCsrf = (await forgotCsrfResponse.json()).csrfToken;
    const forgotPassword = await fetch(`${origin}/api/auth/forgot-password`, {
        method: "POST",
        headers: { Cookie: forgotCookie, "Content-Type": "application/json", "X-CSRF-Token": forgotCsrf },
        body: JSON.stringify({ email: "rana@example.com" })
    });
    assert.equal(forgotPassword.status, 200);
    const genericMessage = (await forgotPassword.json()).message;
    assert.match(genericMessage, /If an account matches that email/);

    const unknownEmailRequest = await fetch(`${origin}/api/auth/forgot-password`, {
        method: "POST",
        headers: { Cookie: forgotCookie, "Content-Type": "application/json", "X-CSRF-Token": forgotCsrf },
        body: JSON.stringify({ email: "nobody@example.com" })
    });
    assert.equal((await unknownEmailRequest.json()).message, genericMessage);
    for (let attempt = 0; attempt < 30 && sentEmails.length === 0; attempt += 1) {
        await new Promise((resolve) => setTimeout(resolve, 5));
    }
    assert.equal(sentEmails.length, 1);
    const resetToken = sentEmails[0].text.match(/reset-password\.html\?token=([A-Za-z0-9_-]{43})/)[1];

    const resetPage = await fetch(`${origin}/auth/reset-password.html`);
    assert.equal(resetPage.status, 200);
    const resetAttempts = await Promise.all([
        fetch(`${origin}/api/auth/reset-password`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ token: resetToken, password: "new-secure-user-password-2026" })
        }),
        fetch(`${origin}/api/auth/reset-password`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ token: resetToken, password: "another-new-user-password-2026" })
        })
    ]);
    assert.deepEqual(resetAttempts.map((response) => response.status).sort(), [200, 400]);
    const staleProfile = await fetch(`${origin}/api/user/session`, {
        headers: { Cookie: login.headers.get("set-cookie").split(";")[0] }
    });
    assert.deepEqual(await staleProfile.json(), { authenticated: false });

    const leadResponse = await fetch(`${origin}/api/leads`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            name: "Email Test Visitor",
            email: "visitor@example.test",
            phone: "03123456789",
            message: "Please send me information about a custom website."
        })
    });
    assert.equal(leadResponse.status, 201);
    assert.equal((await leadResponse.json()).emailSent, true);
    assert.equal(sentEmails.length, 3);
    assert.equal(sentEmails.some((message) => message.to === "visitor@example.test"), true);
});
