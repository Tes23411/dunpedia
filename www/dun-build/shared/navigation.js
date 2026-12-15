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
        return target.searchParams.get("type") === here;
    }
    return true;
}
function navSeparator() {
    const s = document.createElement("span");
    s.className = "nav-sep";
    s.setAttribute("aria-hidden", "true");
    return s;
}
function mountWikiNavigation() {
    for (const i of document.querySelectorAll(".search-state")) i.value = state;
    for (const a of document.querySelectorAll(".state-links a")) {
        if (new URL(a.href).searchParams.get("state") === state)
            a.setAttribute("aria-current", "true");
    }
    const nav = document.getElementById("wiki-nav");
    if (!nav) return;
    const makeLink = ([label, url]) => {
        const a = wikiLink(label, url);
        if (isCurrentPage(url)) a.setAttribute("aria-current", "page");
        return a;
    };
    const wikiLinks = [
            ["Seats", constituencyUrl(state)],
            ["Districts", directoryUrl("districts")],
            ["Elections", directoryUrl("elections")],
            ["Redelineation Wiki", directoryUrl("redelineation")],
            ["Candidates", directoryUrl("candidates")],
            ["Parties", directoryUrl("parties")],
        ],
        toolLinks = [
            ["Gallery", pageUrl("gallery.html", { state })],
            ["Editor", pageUrl("editor.html", { state })],
            ["My Maps", pageUrl("workspace.html", { state })],
        ];
    nav.replaceChildren(
        makeLink(["Home", pageUrl("home.html", { state })]),
        navSeparator(),
        ...wikiLinks.map(makeLink),
        navSeparator(),
        ...toolLinks.map(makeLink),
    );
    nav.querySelector("[aria-current='page']")?.scrollIntoView({
        inline: "center",
        block: "nearest",
    });
}
document.addEventListener("DOMContentLoaded", mountWikiNavigation);
