function pageUrl(page, parameters = {}) {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(parameters)) if (v != null && v !== "") q.set(k, String(v));
    return page + (q.size ? "?" + q : "");
}
function constituencyUrl(region, code) {
    return pageUrl("index.html", { state: region, seat: code });
}
function directoryUrl(type, options = {}) {
    return pageUrl("directory.html", { state, ...options, type });
}
function wikiLink(label, url) {
    const a = document.createElement("a");
    a.textContent = label;
    a.href = url;
    return a;
}
function isCurrentPage(url) {
    const target = new URL(url, location.href);
    const file = (path) => path.split("/").pop() || "index.html";
    if (file(target.pathname) !== file(location.pathname)) return false;
    if (file(target.pathname) === "directory.html") {
        const here = new URLSearchParams(location.search).get("type") || "directory";
        const profile = { candidate: "candidates", party: "parties", district: "districts" };
        return target.searchParams.get("type") === (profile[here] || here);
    }
    return true;
}
function icon(name) {
    const paths = {
        seats: "M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2z M9 3v16m6-14v16",
        districts: "M19 10c0 5-7 11-7 11s-7-6-7-11a7 7 0 1 1 14 0 M15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0",
        elections: "M4 20h16M6 16v-5m6 5V4m6 12V8",
        candidates: "M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M4 21a8 7 0 0 1 16 0",
        parties: "M4 22V4q4-3 8 0t8 0v10q-4 3-8 0t-8 0",
        redelineation: "M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5",
        editor: "M4 16 17 3l4 4-13 13-5 1zM14 6l4 4M13 21h8",
        arrow: "M4 12h16m-6-6 6 6-6 6",
        search: "M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-2 5 6 6",
        menu: "M3 6h18M3 12h18M3 18h18",
        undo: "M9 5 3 11l6 6M3 11h11q7 0 7 8",
        redo: "M15 5l6 6-6 6M21 11H10q-7 0-7 8",
        fit: "M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6",
        target: "M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0M12 1v6m0 10v6M1 12h6m10 0h6",
    };
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", "glyph");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("viewBox", "0 0 24 24");
    const path = document.createElementNS(svg.namespaceURI, "path");
    path.setAttribute("d", paths[name]);
    svg.append(path);
    return svg;
}
function mountWikiNavigation() {
    const header = document.querySelector("body > header");
    if (!header) return;
    const brand = wikiLink("DUN", pageUrl("home.html", { state }));
    brand.className = "logo";
    brand.prepend(icon("seats"));
    brand.append(node("span", "pedia"));
    header.querySelector(".logo").replaceWith(brand);
    const nav = $("wiki-nav");
    if (!nav) return;
    header.classList.add("site-header");
    nav.setAttribute("aria-label", "Main");
    const links = [
        ["Home", pageUrl("home.html", { state })],
        ["Seats", constituencyUrl(state)],
        ["Districts", directoryUrl("districts")],
        ["Elections", directoryUrl("elections")],
        ["Candidates", directoryUrl("candidates")],
        ["Parties", directoryUrl("parties")],
        ["Boundaries", directoryUrl("redelineation")],
        ["Gallery", pageUrl("gallery.html", { state })],
        ["My Maps", pageUrl("workspace.html", { state })],
        ["Editor", pageUrl("editor.html", { state })],
    ];
    for (const [label, url] of links) {
        const a = wikiLink(label, url);
        if (isCurrentPage(url)) a.setAttribute("aria-current", "page");
        if (label === "Editor") a.prepend(icon("editor"));
        nav.append(a);
    }
    const toggle = node("button", "");
    toggle.className = "menu-toggle";
    toggle.append(icon("menu"));
    toggle.setAttribute("aria-label", "Navigation");
    toggle.setAttribute("aria-controls", nav.id);
    function expand(open) {
        toggle.setAttribute("aria-expanded", String(open));
        nav.classList.toggle("expanded", open);
    }
    expand(false);
    toggle.onclick = () => expand(!nav.classList.contains("expanded"));
    header.insertBefore(toggle, nav);
    document.addEventListener("keydown", (e) => {
        if (e.key === "Escape" && nav.classList.contains("expanded")) {
            expand(false);
            toggle.focus();
        }
    });
    for (const event of ["pointerdown", "focusin"])
        document.addEventListener(event, (e) => {
            if (!nav.contains(e.target) && !toggle.contains(e.target)) expand(false);
        });
    const form = header.querySelector("form");
    if (form) {
        form.querySelector(".search-state").value = state;
        form.prepend(icon("search"));
        const input = form.querySelector("[type=search]");
        input.placeholder = "Search";
        if (new URLSearchParams(location.search).get("type") === "search")
            input.value = new URLSearchParams(location.search).get("q") || "";
    }
    const states = header.querySelector(".state-links");
    if (states) {
        document.querySelector(".title").insertBefore(states, $("seat"));
        for (const a of states.children)
            if (new URL(a.href).searchParams.get("state") === state)
                a.setAttribute("aria-current", "true");
    }
}
document.addEventListener("DOMContentLoaded", mountWikiNavigation);
