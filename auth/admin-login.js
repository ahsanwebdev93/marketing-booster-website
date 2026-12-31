const form = document.querySelector("#admin-login-form");
const password = document.querySelector("#admin-password");
const toggle = document.querySelector(".password-toggle");
const submitButton = form.querySelector('button[type="submit"]');

async function loadCsrfToken() {
    const response = await fetch("/api/auth/csrf");
    if (!response.ok) {
        throw new Error(`Secure session endpoint returned HTTP ${response.status}. Open the site through the Node server and refresh.`);
    }
    return (await response.json()).csrfToken;
}

let csrfToken;
const csrfReady = loadCsrfToken()
    .then((token) => { csrfToken = token; })
    .catch((error) => {
        const notice = document.createElement("p");
        notice.setAttribute("role", "alert");
        notice.textContent = error instanceof TypeError
            ? "Cannot reach the app server. Start it with npm.cmd start and open http://localhost:3000."
            : error.message;
        form.querySelector(".form-heading").append(notice);
    });

form.addEventListener("submit", async (event) => {
    event.preventDefault();
    await csrfReady;
    if (!csrfToken) return;

    const error = form.querySelector("[data-login-error]");
    if (error) error.remove();
    submitButton.disabled = true;
    try {
        const response = await fetch("/api/auth/login", {
            method: "POST",
            headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken },
            body: JSON.stringify({
                email: form.elements.email.value,
                password: form.elements.password.value
            })
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Unable to sign in.");
        window.location.assign(result.redirect);
    } catch (requestError) {
        const notice = document.createElement("p");
        notice.setAttribute("role", "alert");
        notice.dataset.loginError = "";
        notice.textContent = requestError.message;
        form.querySelector(".form-heading").append(notice);
    } finally {
        submitButton.disabled = false;
    }
});

toggle.addEventListener("click", () => {
    const showPassword = password.type === "password";
    password.type = showPassword ? "text" : "password";
    toggle.setAttribute("aria-label", showPassword ? "Hide password" : "Show password");
    toggle.setAttribute("aria-pressed", String(showPassword));
});
