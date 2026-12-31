const resetForm = document.querySelector("#reset-password-form");
const resetFeedback = document.querySelector("#reset-feedback");
const resetButton = resetForm.querySelector('button[type="submit"]');
const resetToken = new URLSearchParams(window.location.search).get("token") || "";

history.replaceState(null, "", window.location.pathname);
if (!/^[A-Za-z0-9_-]{43}$/.test(resetToken)) {
    resetForm.querySelectorAll("input, button[type='submit']").forEach((control) => { control.disabled = true; });
    resetFeedback.textContent = "This reset link is invalid or expired. Request a new one.";
}

resetForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const password = resetForm.elements.password.value;
    if (password !== resetForm.elements.confirmPassword.value) {
        resetFeedback.textContent = "The passwords do not match.";
        return;
    }
    resetButton.disabled = true;
    resetFeedback.textContent = "Updating your password…";
    try {
        const response = await fetch("/api/auth/reset-password", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ token: resetToken, password })
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Could not update your password.");
        window.location.assign(result.redirect);
    } catch (error) {
        resetFeedback.textContent = error instanceof TypeError
            ? "Cannot reach the app server. Start it with npm.cmd start and open http://localhost:3000."
            : error.message;
    } finally {
        resetButton.disabled = false;
    }
});
