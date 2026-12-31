const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

fetch("/api/services")
    .then((response) => {
        if (!response.ok) throw new Error("Could not load service updates.");
        return response.json();
    })
    .then(({ services }) => {
        services.forEach((service) => {
            const card = document.getElementById(service.id);
            if (!card) return;
            const title = card.querySelector("h3");
            if (title) title.textContent = service.title;
            let summary = card.querySelector("[data-service-summary]");
            if (!service.summary) {
                if (summary) summary.remove();
                return;
            }
            if (!summary) {
                summary = document.createElement("p");
                summary.dataset.serviceSummary = "";
                title.after(summary);
            }
            summary.textContent = service.summary;
        });
    })
    .catch((error) => console.error(error));

if (prefersReducedMotion) {
    document.documentElement.style.scrollBehavior = "auto";
}

document.querySelectorAll('a[href^="#"]').forEach((link) => {
    const target = document.getElementById(link.hash.slice(1));

    if (!target) {
        return;
    }

    link.addEventListener("click", (event) => {
        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
            return;
        }

        event.preventDefault();
        history.pushState(null, "", link.hash);
        target.scrollIntoView({
            behavior: prefersReducedMotion ? "auto" : "smooth",
            block: "start"
        });

        if (!target.hasAttribute("tabindex")) {
            target.setAttribute("tabindex", "-1");
        }

        target.focus({ preventScroll: true });
    });
});

if (!prefersReducedMotion && "IntersectionObserver" in window) {
    const revealTargets = document.querySelectorAll([
        ".service-guide-hero",
        ".service-guide-index",
        ".service-guide-category-heading",
        ".service-guide-card",
        ".service-guide-contact"
    ].join(","));

    const revealObserver = new IntersectionObserver((entries, observer) => {
        entries.forEach((entry) => {
            if (entry.isIntersecting) {
                entry.target.classList.add("is-visible");
                observer.unobserve(entry.target);
            }

            fetch("/api/track", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ page: window.location.pathname }),
                keepalive: true
            }).catch((error) => console.error(error));
        });
    }, { threshold: 0.12, rootMargin: "0px 0px -36px 0px" });

    revealTargets.forEach((element, index) => {
        element.classList.add("service-guide-reveal");
        element.style.setProperty("--guide-reveal-delay", `${Math.min((index % 2) * 90, 90)}ms`);
        revealObserver.observe(element);
    });
}
