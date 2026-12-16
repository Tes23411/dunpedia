const $ = (id) => document.getElementById(id);
const fmt = (n) => Number(n).toLocaleString("en-US");
const state = new URLSearchParams(location.search).get("state") === "Johor" ? "Johor" : "Melaka";
async function read() {
    const res = await fetch("api/read.php?state=" + encodeURIComponent(state));
    if (!res.ok) throw Error("Read failed: " + res.status);
    return res.json();
}
function node(tag, text) {
    const el = document.createElement(tag);
    el.textContent = text;
    return el;
}

async function readMap() {
    if (!["Johor", "Melaka"].includes(state)) throw Error("Bad state");
    const res = await fetch("editor/" + state + ".svg");
    if (!res.ok) throw Error("Missing map");
    const doc = new DOMParser().parseFromString(await res.text(), "image/svg+xml");
    if (doc.documentElement.localName !== "svg") throw Error("Bad SVG");
    return document.importNode(doc.documentElement, true);
}
