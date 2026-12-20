const page = document.body.dataset.page;

if (page === "home") {
    window.addEventListener("hashchange", openLegacyLink);
    openLegacyLink();
} else if (page === "archive") {
    installArchiveNavigation();
} else if (page === "detail") {
    installReadingNavigation();
}

async function openLegacyLink() {
    const hash = location.hash;
    document.getElementById("legacy-notice")?.remove();
    if (!hash.startsWith("#/")) return;

    const root = new URL("./", import.meta.url);
    const route = hash.slice(2).replace(/\/$/, "");
    if (!route || ["reports", "posts", "contributors"].includes(route)) {
        location.replace(new URL(route ? route + "/" : "./", root).href);
        return;
    }

    try {
        const match = route.match(/^d\/(.+)$/);
        if (match) {
            const response = await fetch(new URL("data/legacy.json", root));
            if (!response.ok) throw new Error("Cannot load legacy links");
            const links = await response.json();
            const key = decodeURIComponent(match[1]);
            const href = Object.hasOwn(links, key) && links[key];
            if (hash !== location.hash) return;
            if (typeof href === "string" && /^(?:reports|posts|contributors)\/[^/]+\/$/.test(href)) {
                const target = new URL(href, root);
                if (target.origin === root.origin && target.pathname === root.pathname + href) {
                    location.replace(target.href);
                    return;
                }
            }
        }
    } catch {
        // The homepage and archive stay available if an old link cannot be resolved.
    }
    if (hash === location.hash) {
        const main = document.getElementById("main");
        const notice = document.createElement("p");
        notice.id = "legacy-notice";
        notice.className = "app-legacy-notice";
        notice.setAttribute("role", "status");
        notice.textContent = "这个旧链接没有找到对应内容。你可以浏览往期周报，或在上方搜索。";
        main.prepend(notice);
    }
}

function installArchiveNavigation() {
    const archive = document.getElementById("app-archive");
    if (!archive) return;
    const groups = [...archive.querySelectorAll(".app-year")];
    const links = [...archive.querySelectorAll(".app-year-nav a")];
    const jump = archive.querySelector(".app-issue-jump");
    const number = jump.querySelector("input");
    jump.hidden = false;
    number.addEventListener("input", () => number.setCustomValidity(""));
    jump.addEventListener("submit", (event) => {
        event.preventDefault();
        const value = number.value.normalize("NFKC").trim();
        const row = /^\d+$/.test(value) && document.getElementById("issue-" + Number(value));
        if (row) {
            location.assign(row.href);
        } else {
            number.setCustomValidity("请输入已发布的周报期号。");
            number.reportValidity();
        }
    });

    let active;
    function markYear() {
        const group = groups.find((group) => group.open && group.getBoundingClientRect().bottom > 100)
            || groups.findLast((group) => group.open);
        if (active === group) return;
        active = group;
        for (const link of links) {
            if (group && link.hash === "#" + group.id) link.setAttribute("aria-current", "location");
            else link.removeAttribute("aria-current");
        }
    }

    function revealTarget() {
        const target = document.getElementById(location.hash.slice(1));
        const group = target?.closest(".app-year");
        if (!group) return;
        group.open = true;
        requestAnimationFrame(() => {
            target.scrollIntoView({ block: target === group ? "start" : "center" });
            markYear();
        });
    }

    // Browser back belongs to this history entry. A link from an issue
    // targets its own row and must never inherit an unrelated tab position.
    history.scrollRestoration = "manual";
    function restore() {
        const state = history.state?.weeklyArchive;
        if (state) {
            for (const group of groups) group.open = state.open.includes(group.id);
            window.scrollTo(0, state.scrollY);
        } else {
            revealTarget();
        }
        markYear();
    }
    restore();
    window.addEventListener("pagehide", () => {
        const weeklyArchive = { open: groups.filter(({ open }) => open).map(({ id }) => id), scrollY };
        history.replaceState({ ...history.state, weeklyArchive }, "");
    });
    window.addEventListener("pageshow", (event) => {
        if (event.persisted) restore();
    });
    window.addEventListener("hashchange", revealTarget);
    window.addEventListener("scroll", markYear, { passive: true });
    for (const group of groups) group.addEventListener("toggle", markYear);
    for (const link of links) link.addEventListener("click", () => {
        if (link.hash === location.hash) revealTarget();
    });
}

function installReadingNavigation() {
    const nav = document.querySelector(".app-reading-nav");
    const toc = document.getElementById("app-toc");
    if (!nav || !toc) return;
    nav.querySelector('[href="#app-toc"]').addEventListener("click", () => {
        toc.open = true;
        toc.querySelector("summary").focus({ preventScroll: true });
    });
    let previous = scrollY;
    let hide;
    window.addEventListener("scroll", () => {
        const distance = scrollY - previous;
        if (Math.abs(distance) < 6) return;
        // Avoid permanently covering a line of text in a narrow viewport.
        const narrow = innerWidth < 1180;
        const floating = scrollY > innerHeight && (!narrow || distance < 0);
        nav.classList.toggle("is-floating", floating);
        clearTimeout(hide);
        if (floating && narrow) {
            hide = setTimeout(() => {
                if (!nav.matches(":focus-within, :hover")) nav.classList.remove("is-floating");
            }, 3000);
        }
        previous = scrollY;
    }, { passive: true });
}
