function home() {
    const region = seatAtlas[state];
    const hero = el("section", "", "atlas");
    const copy = el("div", "", "atlas-copy");
    const title = el("h1", "Explore state ");
    title.append(el("span", "constituencies"));
    const tabs = el("div", "", "state-links");
    for (const name of Object.keys(seatAtlas)) {
        const a = wikiLink(name, pageUrl("home.html", { state: name }));
        if (state === name) a.setAttribute("aria-current", "true");
        tabs.append(a);
    }
    const select = el("select");
    select.setAttribute("aria-label", "Choose a constituency");
    for (const s of region.seats) select.add(new Option(s.code + "  " + s.name, s.code));
    const open = linkButton("View seat", "#", "primary");
    open.append(icon("arrow"));
    const picker = el("div", "", "picker");
    picker.append(select, open);
    copy.append(
        el("div", "Malaysia   /   Electoral atlas", "eyebrow"),
        title,
        el("p", "Find a seat to see its elected members, voter demographics and election results."),
        tabs,
        picker,
    );
    const figure = el("div", "", "atlas-map");
    const map = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    map.setAttribute("viewBox", "-10 -10 820 " + (region.height + 20));
    map.setAttribute("aria-label", state + " state constituencies");
    const caption = el("div", "", "map-caption");
    const label = el("b");
    caption.append(label, el("span", "2018 boundaries"));
    const paths = new Map();
    function highlight(code) {
        for (const [id, path] of paths) path.classList.toggle("active", id === code);
        label.textContent = select.querySelector('[value="' + code + '"]').textContent;
    }
    for (const [i, s] of region.seats.entries()) {
        const path = document.createElementNS(map.namespaceURI, "path");
        path.setAttribute("d", s.path);
        path.setAttribute("fill", ["#568adf", "#8ab4ef", "#316bd0", "#aacbfa", "#699be8"][i % 5]);
        path.onpointerenter = () => highlight(s.code);
        path.onclick = () => {
            select.value = s.code;
            select.onchange();
        };
        paths.set(s.code, path);
        map.append(path);
    }
    map.onpointerleave = () => highlight(select.value);
    select.onchange = () => {
        highlight(select.value);
        open.href = constituencyUrl(state, select.value);
    };
    select.value = "N.16";
    select.onchange();
    figure.append(
        el(
            "span",
            region.seats.length + " seats  ·  " + region.count + " polling districts",
            "map-totals",
        ),
        map,
        caption,
    );
    hero.append(copy, figure);
    const tools = el("div", "", "home-links");
    for (const [key, name, detail, url] of [
        [
            "districts",
            "Polling districts",
            "Find a district and its parent seat",
            directoryUrl("districts"),
        ],
        ["elections", "Election results", "Compare past state elections", directoryUrl("elections")],
        ["candidates", "Candidates", "Look up a candidate’s history", directoryUrl("candidates")],
        ["parties", "Political parties", "Browse party records", directoryUrl("parties")],
        [
            "redelineation",
            "Boundary guide",
            "Understand the data and its limits",
            directoryUrl("redelineation"),
        ],
        ["seats", "Community maps", "Explore published proposals", pageUrl("gallery.html", { state })],
    ]) {
        const a = wikiLink("", url);
        const text = el("div");
        text.append(el("b", name), el("span", detail));
        a.append(icon(key), text, icon("arrow"));
        tools.append(a);
    }
    const section = el("div", "", "home-section");
    const edit = linkButton("Open map editor", pageUrl("editor.html", { state }));
    edit.prepend(icon("editor"));
    section.append(el("h2", "Browse DUNpedia"), edit);
    content.replaceChildren(hero, section, tools);
}
