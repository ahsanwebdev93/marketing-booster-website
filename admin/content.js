const servicesList = document.querySelector("#services-list");

async function renderServices() {
    const { services } = await adminRequest("/api/admin/services");
    servicesList.innerHTML = services.map((service) => `
        <form class="service-edit-form" data-service-id="${service.id}">
            <div class="service-edit-heading">
                <div><p class="panel-kicker">SERVICE GUIDE</p><h2>${escapeContent(service.title)}</h2></div>
                <a href="/website/services-blog.html#${service.id}" target="_blank" rel="noopener noreferrer">Preview ↗</a>
            </div>
            <label>Service title <input name="title" maxlength="120" required value="${escapeContent(service.title)}"></label>
            <label>Short description <textarea name="summary" maxlength="500" rows="3" placeholder="Optional short description shown with this service">${escapeContent(service.summary)}</textarea></label>
            <button class="add-button" type="submit">Save service</button>
        </form>`).join("");
}

function escapeContent(value) {
    return String(value).replace(/[&<>"']/g, (character) => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[character]);
}

servicesList.addEventListener("submit", async (event) => {
    const form = event.target.closest("[data-service-id]");
    if (!form) return;
    event.preventDefault();
    try {
        const csrfToken = await getAdminCsrfToken();
        await adminRequest(`/api/admin/services/${form.dataset.serviceId}`, {
            method: "PUT",
            headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken },
            body: JSON.stringify({
                title: form.elements.title.value,
                summary: form.elements.summary.value
            })
        });
        showAdminSuccess("Service details saved.");
        await renderServices();
    } catch (error) {
        showAdminError(error);
    }
});

renderServices().catch(showAdminError);
