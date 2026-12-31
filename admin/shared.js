async function adminRequest(url, options = {}) {
    const response = await fetch(url, {
        ...options,
        headers: { ...(options.headers || {}) }
    });
    if (response.status === 401) {
        window.location.assign("/auth/admin-login.html");
        throw new Error("Admin sign-in required.");
    }
    if (!response.ok) {
        const result = await response.json().catch(() => ({}));
        throw new Error(result.error || `Request failed (${response.status}).`);
    }
    if (response.status === 204) return null;
    return response.json();
}

async function getAdminCsrfToken() {
    const data = await adminRequest("/api/auth/csrf");
    return data.csrfToken;
}

async function logoutAdmin() {
    const csrfToken = await getAdminCsrfToken();
    const data = await adminRequest("/api/auth/logout", {
        method: "POST",
        headers: { "X-CSRF-Token": csrfToken }
    });
    window.location.assign(data.redirect);
}

document.querySelectorAll("[data-logout]").forEach((button) => {
    button.addEventListener("click", () => logoutAdmin().catch(showAdminError));
});

function showAdminError(error) {
    const message = document.querySelector("[data-admin-message]");
    if (!message) return;
    message.textContent = error.message;
    message.hidden = false;
    message.dataset.kind = "error";
}

function showAdminSuccess(text) {
    const message = document.querySelector("[data-admin-message]");
    if (!message) return;
    message.textContent = text;
    message.hidden = false;
    message.dataset.kind = "success";
}
