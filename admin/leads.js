const leadsTable = document.querySelector("#leads-table");

function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, (character) => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[character]);
}

async function renderLeads() {
    const { leads } = await adminRequest("/api/admin/leads");
    if (!leads.length) {
        leadsTable.innerHTML = '<p class="empty-state">No inquiries yet. New website messages will appear here.</p>';
        return;
    }
    leadsTable.innerHTML = leads.map((lead) => `
        <article class="lead-row">
            <div class="lead-person">
                <strong>${escapeHtml(lead.name)}</strong>
                <a href="mailto:${encodeURIComponent(lead.email)}">${escapeHtml(lead.email)}</a>
                <span>${escapeHtml(lead.phone || "No phone provided")}</span>
            </div>
            <p class="lead-message">${escapeHtml(lead.message)}</p>
            <div class="lead-meta">
                <time>${escapeHtml(new Date(`${lead.createdAt}Z`).toLocaleString())}</time>
                <label>Status
                    <select data-lead-status="${lead.id}">
                        ${["new", "contacted", "closed"].map((status) =>
                            `<option value="${status}" ${status === lead.status ? "selected" : ""}>${status}</option>`
                        ).join("")}
                    </select>
                </label>
            </div>
        </article>`).join("");
}

leadsTable.addEventListener("change", async (event) => {
    const select = event.target.closest("[data-lead-status]");
    if (!select) return;
    try {
        const csrfToken = await getAdminCsrfToken();
        await adminRequest(`/api/admin/leads/${select.dataset.leadStatus}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken },
            body: JSON.stringify({ status: select.value })
        });
        showAdminSuccess("Lead status updated.");
    } catch (error) {
        showAdminError(error);
    }
});

renderLeads().catch(showAdminError);
