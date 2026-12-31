const userLoginForm = document.querySelector("#user-login-form");
const userPassword = document.querySelector("#user-password");
const userPasswordToggle = document.querySelector(".password-toggle");
const userLoginFeedback = document.querySelector("#user-login-feedback");
const userLoginButton = userLoginForm.querySelector('button[type="submit"]');

userLoginForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    userLoginButton.disabled = true;
    userLoginFeedback.textContent = "Signing in…";
    try {
        const csrfResponse = await fetch("/api/auth/csrf");
        if (!csrfResponse.ok) {
            throw new Error(`Secure session endpoint returned HTTP ${csrfResponse.status}. Open the site through the Node server and refresh.`);
        }
        const { csrfToken } = await csrfResponse.json();
        const response = await fetch("/api/auth/user-login", {
            method: "POST",
            headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken },
            body: JSON.stringify({
                email: userLoginForm.elements.email.value,
                password: userLoginForm.elements.password.value
            })
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Unable to sign in.");
        window.location.assign(result.redirect);
    } catch (error) {
        userLoginFeedback.textContent = error instanceof TypeError
            ? "Cannot reach the app server. Start it with npm.cmd start and open http://localhost:3000."
            : error.message;
    } finally {
        userLoginButton.disabled = false;
    }
});

userPasswordToggle.addEventListener("click", () => {
    const showPassword = userPassword.type === "password";
    userPassword.type = showPassword ? "text" : "password";
    userPasswordToggle.setAttribute("aria-label", showPassword ? "Hide password" : "Show password");
    userPasswordToggle.setAttribute("aria-pressed", String(showPassword));
});
