const forgotForm = document.querySelector("#forgot-password-form");
const forgotFeedback = document.querySelector("#forgot-feedback");
const forgotButton = forgotForm.querySelector('button[type="submit"]');

forgotForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    forgotButton.disabled = true;
    forgotFeedback.textContent = "Requesting reset instructions…";
    try {
        const csrfResponse = await fetch("/api/auth/csrf", { cache: "no-store" });
        if (!csrfResponse.ok) {
            throw new Error(`Secure session endpoint returned HTTP ${csrfResponse.status}. Open the site through the Node server and refresh.`);
        }
        const { csrfToken } = await csrfResponse.json();
        const response = await fetch("/api/auth/forgot-password", {
            method: "POST",
            headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken },
            body: JSON.stringify({ email: forgotForm.elements.email.value })
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Could not request a password reset.");
        forgotFeedback.textContent = result.message;
    } catch (error) {
        forgotFeedback.textContent = error instanceof TypeError
            ? "Cannot reach the app server. Start it with npm.cmd start and open http://localhost:3000."
            : error.message;
    } finally {
        forgotButton.disabled = false;
    }
});
