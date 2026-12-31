const signupForm = document.querySelector("#user-signup-form");
const signupFeedback = document.querySelector("#signup-feedback");
const signupButton = signupForm.querySelector('button[type="submit"]');

async function getSignupCsrfToken() {
    const response = await fetch("/api/auth/csrf");
    if (!response.ok) {
        throw new Error(`Secure session endpoint returned HTTP ${response.status}. Open the site through the Node server and refresh.`);
    }
    return (await response.json()).csrfToken;
}

signupForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    signupButton.disabled = true;
    signupFeedback.textContent = "Creating your account…";
    try {
        const csrfToken = await getSignupCsrfToken();
        const response = await fetch("/api/auth/user-register", {
            method: "POST",
            headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken },
            body: JSON.stringify({
                name: signupForm.elements.name.value,
                email: signupForm.elements.email.value,
                password: signupForm.elements.password.value
            })
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Could not create your account.");
        window.location.assign(result.redirect);
    } catch (error) {
        signupFeedback.textContent = error instanceof TypeError
            ? "Cannot reach the app server. Start it with npm.cmd start and open http://localhost:3000."
            : error.message;
    } finally {
        signupButton.disabled = false;
    }
});
