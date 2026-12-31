const summaryElements = {
    leads: document.querySelector("[data-count='leads']"),
    newLeads: document.querySelector("[data-count='new-leads']"),
    pageViews: document.querySelector("[data-count='page-views']"),
    services: document.querySelector("[data-count='services']")
};

adminRequest("/api/admin/summary")
    .then((summary) => {
        Object.entries(summaryElements).forEach(([key, element]) => {
            element.textContent = summary[key].toLocaleString();
        });
    })
    .catch(showAdminError);
