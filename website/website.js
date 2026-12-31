const menuToggle = document.querySelector(".menu-toggle");
const siteDrawer = document.querySelector("#site-drawer");
const drawerBackdrop = document.querySelector(".drawer-backdrop");
const drawerClose = document.querySelector(".drawer-close");
const profileControl = document.querySelector("#user-profile-control");
const profileTrigger = document.querySelector("#profile-trigger");
const profileMenu = document.querySelector("#profile-menu");
const profileDialog = document.querySelector("#profile-dialog");
const profileForm = document.querySelector("#profile-form");
const profileMessage = document.querySelector("#profile-message");
const drawerAccount = document.querySelector("#drawer-account");
const drawerProfile = document.querySelector("#drawer-profile");
let currentUser = null;

const setDrawerOpen = (isOpen, restoreFocus = true) => {
    menuToggle.setAttribute("aria-expanded", String(isOpen));
    siteDrawer.setAttribute("aria-hidden", String(!isOpen));
    siteDrawer.classList.toggle("is-open", isOpen);
    siteDrawer.inert = !isOpen;
    drawerBackdrop.hidden = !isOpen;
    document.body.classList.toggle("drawer-open", isOpen);

    if (isOpen) {
        drawerClose.focus();
    } else if (restoreFocus) {
        menuToggle.focus();
    }
};

menuToggle.addEventListener("click", () => {
    setDrawerOpen(menuToggle.getAttribute("aria-expanded") !== "true");
});

drawerClose.addEventListener("click", () => setDrawerOpen(false));
drawerBackdrop.addEventListener("click", () => setDrawerOpen(false));

siteDrawer.querySelectorAll('a[href^="#"]').forEach((link) => {
    link.addEventListener("click", () => setDrawerOpen(false, false));
});

document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && menuToggle.getAttribute("aria-expanded") === "true") {
        setDrawerOpen(false);
    }
});

function updateProfileUI(user) {
    currentUser = user;
    profileControl.hidden = !user;
    drawerAccount.hidden = Boolean(user);
    drawerProfile.hidden = !user;
    if (!user) return;

    const initials = user.name.trim().split(/\s+/).slice(0, 2)
        .map((part) => Array.from(part)[0] || "")
        .join("").toUpperCase();
    document.querySelector("#profile-avatar").textContent = initials;
    document.querySelector("#profile-trigger-name").textContent = user.name;
    document.querySelector("#drawer-profile-name").textContent = user.name;
}

fetch("/api/user/session", { cache: "no-store" })
    .then(async (response) => {
        if (!response.ok) throw new Error("Could not load your profile.");
        const session = await response.json();
        return session.authenticated ? session.user : null;
    })
    .then((user) => {
        if (user) updateProfileUI(user);
    })
    .catch((error) => console.error(error));

profileTrigger.addEventListener("click", () => {
    const isOpen = profileTrigger.getAttribute("aria-expanded") === "true";
    profileTrigger.setAttribute("aria-expanded", String(!isOpen));
    profileMenu.hidden = isOpen;
});

document.addEventListener("click", (event) => {
    if (!profileControl.contains(event.target)) {
        profileMenu.hidden = true;
        profileTrigger.setAttribute("aria-expanded", "false");
    }
});

function openProfileDialog() {
    if (!currentUser) return;
    if (menuToggle.getAttribute("aria-expanded") === "true") setDrawerOpen(false, false);
    profileMenu.hidden = true;
    profileTrigger.setAttribute("aria-expanded", "false");
    profileForm.elements.name.value = currentUser.name;
    profileForm.elements.email.value = currentUser.email;
    profileMessage.textContent = "";
    profileDialog.showModal();
}

document.querySelectorAll("[data-open-profile]").forEach((button) => {
    button.addEventListener("click", openProfileDialog);
});

document.querySelector("#profile-cancel").addEventListener("click", () => profileDialog.close());

profileForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const submitButton = profileForm.querySelector('button[type="submit"]');
    submitButton.disabled = true;
    profileMessage.textContent = "Saving your profile…";
    try {
        const csrfResponse = await fetch("/api/auth/csrf");
        if (!csrfResponse.ok) throw new Error("Your session expired. Sign in again.");
        const { csrfToken } = await csrfResponse.json();
        const response = await fetch("/api/user/profile", {
            method: "PATCH",
            headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken },
            body: JSON.stringify({ name: profileForm.elements.name.value })
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Could not update your profile.");
        updateProfileUI(result.user);
        profileDialog.close();
    } catch (error) {
        profileMessage.textContent = error.message;
    } finally {
        submitButton.disabled = false;
    }
});

async function signOutUser() {
    const csrfResponse = await fetch("/api/auth/csrf");
    if (!csrfResponse.ok) throw new Error("Your session expired. Reload the page.");
    const { csrfToken } = await csrfResponse.json();
    const response = await fetch("/api/auth/user-logout", {
        method: "POST",
        headers: { "X-CSRF-Token": csrfToken }
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Could not sign out.");
    window.location.assign(result.redirect);
}

document.querySelectorAll("[data-user-logout]").forEach((button) => {
    button.addEventListener("click", () => signOutUser().catch((error) => console.error(error)));
});
document.querySelector("#user-signout").addEventListener("click", () => {
    signOutUser().catch((error) => console.error(error));
});

fetch("/api/track", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ page: window.location.pathname }),
    keepalive: true
}).catch((error) => console.error(error));

fetch("/api/services")
    .then((response) => {
        if (!response.ok) throw new Error("Could not load services.");
        return response.json();
    })
    .then(({ services }) => {
        const ecommerceGrid = document.querySelector(".service-category:not(.development-services) .service-grid");
        const developmentGrid = document.querySelector(".development-services .service-grid");
        const serviceMap = new Map(services.map((service) => [service.id, service]));

        document.querySelectorAll(".service-card[data-service-id]").forEach((card) => {
            const service = serviceMap.get(card.dataset.serviceId);
            if (!service) {
                return;
            }
            const targetGrid = service.category === "ecommerce" ? ecommerceGrid : developmentGrid;
            if (targetGrid && card.parentElement !== targetGrid) targetGrid.append(card);
            card.querySelector("h4").textContent = service.title;
            const existingSummary = card.querySelector(".service-admin-summary");
            if (service.summary) {
                if (existingSummary) {
                    existingSummary.textContent = service.summary;
                } else {
                    const summary = document.createElement("p");
                    summary.className = "service-admin-summary";
                    summary.textContent = service.summary;
                    card.querySelector(".service-content").append(summary);
                }
            } else if (existingSummary) {
                existingSummary.remove();
            }
            if (service.image_url) {
                let image = card.querySelector(".service-image");
                if (!image) {
                    const visual = card.querySelector(".service-visual");
                    if (visual) {
                        image = document.createElement("img");
                        image.className = "service-image";
                        image.loading = "lazy";
                        image.decoding = "async";
                        image.alt = "";
                        visual.prepend(image);
                    }
                }
                if (image) image.src = service.image_url;
            }
        });

        services.forEach((service) => {
            if (document.querySelector(`[data-service-id="${CSS.escape(service.id)}"], [data-dynamic-service="${CSS.escape(service.id)}"]`)) return;
            const grid = service.category === "ecommerce" ? ecommerceGrid : developmentGrid;
            if (!grid) return;
            const card = document.createElement("article");
            card.className = "service-card";
            card.dataset.dynamicService = service.id;
            const visual = document.createElement("div");
            visual.className = "service-visual";
            if (service.image_url) {
                const image = document.createElement("img");
                image.className = "service-image";
                image.src = service.image_url;
                image.alt = "";
                image.loading = "lazy";
                image.decoding = "async";
                visual.append(image);
            }
            const title = document.createElement("h4");
            title.textContent = service.title;
            const summary = document.createElement("p");
            summary.textContent = service.summary || "A custom service added to your business solutions.";
            summary.style.cssText = "margin-top:8px;color:#526357;font-size:10px;line-height:1.65;";
            const content = document.createElement("div");
            content.className = "service-content";
            content.append(title, summary);
            const link = document.createElement("a");
            link.className = "primary-cta";
            link.href = `services-blog.html#${encodeURIComponent(service.id)}`;
            link.textContent = "More Info";
            card.append(visual, content, link);
            grid.append(card);
        });
    })
    .catch((error) => console.error(error));

const revealTargets = document.querySelectorAll([
    ".hero-copy",
    ".hero-art",
    ".trust-strip > *",
    ".services-section > .section-heading",
    ".service-category-heading",
    ".service-card",
    ".journey-section > .section-heading",
    ".journey-card",
    ".results-section > *",
    ".final-cta > *:not(.cta-decoration)",
    ".footer-main > *",
    ".footer-bottom"
].join(","));

if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    document.documentElement.classList.add("reduced-motion");
} else if ("IntersectionObserver" in window) {
    document.documentElement.classList.add("has-scroll-reveal");

    const revealObserver = new IntersectionObserver((entries, observer) => {
        entries.forEach((entry) => {
            if (entry.isIntersecting) {
                entry.target.classList.add("is-visible");
                observer.unobserve(entry.target);
            }
        });
    }, { threshold: 0.12, rootMargin: "0px 0px -36px 0px" });

    revealTargets.forEach((element) => {
        element.classList.add("scroll-reveal");

        const siblingIndex = Array.from(element.parentElement.children).indexOf(element);
        element.style.setProperty("--reveal-delay", `${Math.min(siblingIndex * 65, 260)}ms`);
        revealObserver.observe(element);
    });

    window.setTimeout(() => {
        revealTargets.forEach((element) => element.classList.add("is-visible"));
    }, 2500);
}
