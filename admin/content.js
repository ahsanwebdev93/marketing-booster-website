const servicesList = document.querySelector("#services-list");
const createForm = document.querySelector("#service-create-form");

async function renderServices() {
    const { services } = await adminRequest("/api/admin/services");
    servicesList.innerHTML = services.map((service) => `
        <form class="service-edit-form" data-service-id="${service.id}">
            <div class="service-edit-heading">
                <div><p class="panel-kicker">SERVICE GUIDE</p><h2>${escapeContent(service.title)}</h2></div>
                <a href="/website/services-blog.html#${service.id}" target="_blank" rel="noopener noreferrer">Preview ↗</a>
            </div>
            <label>Service title <input name="title" maxlength="120" required value="${escapeContent(service.title)}"></label>
            <label>Category
                <select name="category" required>
                    <option value="ecommerce" ${service.category === "ecommerce" ? "selected" : ""}>E-commerce Software House</option>
                    <option value="development" ${service.category === "development" ? "selected" : ""}>Development Software House</option>
                </select>
            </label>
            <label>Short description <textarea name="summary" maxlength="500" rows="3" placeholder="Optional short description shown with this service">${escapeContent(service.summary)}</textarea></label>
            <label>Service image URL <input name="image_url" type="url" maxlength="2000" value="${escapeContent(service.image_url || "")}" placeholder="https://example.com/service.jpg"></label>
            <div class="service-form-actions">
                <button class="add-button" type="submit">Save service</button>
                <button class="lead-delete-button" type="button" data-delete-service="${service.id}">Delete</button>
            </div>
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
                summary: form.elements.summary.value,
                category: form.elements.category.value,
                image_url: form.elements.image_url.value
            })
        });
        showAdminSuccess("Service details saved.");
        await renderServices();
    } catch (error) {
        showAdminError(error);
    }
});

servicesList.addEventListener("click", async (event) => {
    const button = event.target.closest("[data-delete-service]");
    if (!button) return;
    if (!window.confirm("Delete this service permanently?")) return;
    button.disabled = true;
    try {
        const csrfToken = await getAdminCsrfToken();
        await adminRequest(`/api/admin/services/${button.dataset.deleteService}`, {
            method: "DELETE",
            headers: { "X-CSRF-Token": csrfToken }
        });
        showAdminSuccess("Service deleted.");
        await renderServices();
    } catch (error) {
        showAdminError(error);
        button.disabled = false;
    }
});

createForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const submitButton = createForm.querySelector('button[type="submit"]');
    submitButton.disabled = true;
    try {
        const csrfToken = await getAdminCsrfToken();
        const service = await adminRequest("/api/admin/services", {
            method: "POST",
            headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken },
            body: JSON.stringify({
                title: createForm.elements.title.value,
                summary: createForm.elements.summary.value,
                category: createForm.elements.category.value,
                image_url: createForm.elements.image_url.value
            })
        });
        createForm.reset();
        showAdminSuccess(`Service created: ${service.service.title}`);
        await renderServices();
    } catch (error) {
        showAdminError(error);
    } finally {
        submitButton.disabled = false;
    }
});

renderServices().catch(showAdminError);
