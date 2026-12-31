const contactForm = document.querySelector("#contact-form");
const contactStatus = document.querySelector("#contact-form-status");

contactForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const submitButton = contactForm.querySelector('button[type="submit"]');
    submitButton.disabled = true;
    contactStatus.textContent = "Sending your inquiry…";
    try {
        const response = await fetch("/api/leads", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(Object.fromEntries(new FormData(contactForm)))
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Your message could not be sent.");
        contactForm.reset();
        contactStatus.textContent = result.emailSent
            ? "Thanks — your inquiry was sent and a confirmation email is on its way."
            : "Thanks — your project inquiry was saved. Our team will contact you.";
    } catch (error) {
        contactStatus.textContent = error.message;
    } finally {
        submitButton.disabled = false;
    }
});
