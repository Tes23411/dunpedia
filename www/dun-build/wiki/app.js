read()
    .then((data) => {
        const menu = $("seat");
        menu.replaceChildren();
        for (const s of data.seats) {
            menu.add(new Option(s.code + " " + s.name, s.code));
        }
        menu.value = data.seats.some((s) => s.code === "N.16") ? "N.16" : data.seats[0].code;
        menu.disabled = false;
        menu.onchange = () => {
            const seat = data.seats.find((s) => s.code === menu.value);
            $("title").textContent = seat.name;
            history.replaceState(null, "", constituencyUrl(state, seat.code) + location.hash);
            showArticle(seat, data.districts);
        };
        const requested = new URLSearchParams(location.search).get("seat");
        if ([...menu.options].some((o) => o.value === requested)) menu.value = requested;
        menu.onchange();
        const sections = [...document.querySelectorAll(".contents a")];
        function trackSection() {
            const active =
                sections
                    .filter(
                        (a) =>
                            document.getElementById(a.hash.slice(1)).getBoundingClientRect().top <= 125,
                    )
                    .pop() || sections[0];
            for (const a of sections) {
                if (a === active) a.setAttribute("aria-current", "location");
                else a.removeAttribute("aria-current");
            }
        }
        trackSection();
        window.addEventListener("scroll", trackSection, { passive: true });
    })
    .catch((err) => ($("title").textContent = err.message));

function showArticle(s, rows) {
    const dm = rows.filter((d) => d.original === s.code);
    const stats = [...s.stats].sort((a, b) => b.yr - a.yr);
    const last = stats[0];
    document.title = s.name + " · DUNpedia";
    document.querySelector(".trail").textContent = "Constituencies / " + state + " / " + s.code;
    $("intro").textContent =
        s.name +
        " is a state constituency in " +
        state +
        " within the parliamentary constituency of " +
        s.parent +
        ".";
    $("edit-boundaries").href = pageUrl("editor.html", { state, seat: s.code });
    const metrics = $("seat-metrics");
    metrics.replaceChildren();
    for (const [key, value, label] of [
        ["districts", dm.length, "Polling districts"],
        ["candidates", last ? fmt(last.voters) : "—", "Electors"],
        ["elections", last ? last.turnout.toFixed(2) + "%" : "—", "Turnout"],
        ["parties", last ? fmt(last.majority) : "—", "Majority"],
    ]) {
        const item = node("div", "");
        item.append(
            icon(key),
            node("b", value),
            node("span", label + (last && key !== "districts" ? " · " + last.yr : "")),
        );
        metrics.append(item);
    }
    $("identity").textContent = s.code + " · " + s.name;
    $("facts").replaceChildren();
    for (const [label, value] of Object.entries({
        State: state,
        Parliament: s.parent,
        Seat: s.code,
    }))
        $("facts").append(node("b", label), node("span", value));
    $("constituency-district-link").href = directoryUrl("districts", { state, seat: s.code });
    $("districts").replaceChildren(
        ...dm.map((d) => wikiLink(d.name, directoryUrl("district", { state, dm: d.dm }))),
    );
    $("members").replaceChildren();
    $("results").replaceChildren();
    $("charts").replaceChildren();
    $("turnout").replaceChildren();
    results(s, stats);
    charts(s, stats);
    showWikiMap(s.code);
}

function row(parent, values, tag = "td") {
    const tr = node("tr", "");
    for (const value of values) {
        const c = node(tag, "");
        if (value instanceof Node) c.append(value);
        else c.textContent = value ?? "N/A";
        tr.append(c);
    }
    parent.append(tr);
    return tr;
}
function results(s, stats) {
    for (const x of stats) {
        const people = s.results.filter((r) => r.year === x.yr).sort((a, b) => b.votes - a.votes);
        const first = people[0];
        if (!first) continue;
        row($("members"), [
            x.yr,
            wikiLink(first.candidate, directoryUrl("candidates", { q: first.candidate })),
            wikiLink(first.party, directoryUrl("parties", { q: first.party })),
            fmt(x.majority),
        ]);
        const table = node("table", "");
        row(table.createTHead(), ["Party", "Candidate", "Votes", "%"], "th");
        const body = table.createTBody();
        for (const person of people) {
            const share = x.valid ? ((100 * person.votes) / x.valid).toFixed(2) : "—";
            const tr = row(body, [
                wikiLink(person.party, directoryUrl("parties", { q: person.party })),
                wikiLink(person.candidate, directoryUrl("candidates", { q: person.candidate })),
                fmt(person.votes),
                share,
            ]);
            tr.cells[0].className = person.party;
        }
        for (const [name, key] of [
            ["Valid votes", "valid"],
            ["Rejected", "rejected"],
            ["Unreturned", "unreturned"],
            ["Turnout", "issued"],
            ["Registered", "voters"],
            ["Majority", "majority"],
        ]) {
            const tr = row(body, [name, fmt(x[key]), key === "issued" ? x.turnout.toFixed(2) : ""]);
            tr.cells[0].colSpan = 2;
        }
        $("results").append(node("h3", state + " state election · " + x.yr), table);
    }
}

function bars(parent, labels, values, percent = false) {
    const max = percent ? 100 : Math.max(1, ...values);
    values.forEach((v, i) => {
        const line = node("div", "");
        line.className = "bar";
        const bar = node("i", "");
        bar.style.width = (100 * v) / max + "%";
        line.append(node("span", labels[i]), bar, node("b", percent ? v.toFixed(2) + "%" : fmt(v)));
        parent.append(line);
    });
}
function charts(s, stats) {
    const roll = s.rolls.find((r) => r.year === 2026);
    if (!roll) $("charts").append(node("p", "No demographic breakdown available."));
    else {
        $("charts").append(node("h3", "Age · 2026"));
        bars($("charts"), ["18–29", "30–39", "40–49", "50–59", "60–69", "70+"], roll.ages);
        $("charts").append(node("h3", "Ethnicity · includes estimates"));
        bars($("charts"), ["Malay", "Chinese", "Indian", "Other"], roll.eth);
    }
    bars(
        $("turnout"),
        stats.map((x) => x.yr),
        stats.map((x) => x.turnout),
        true,
    );
}

let wikiMap = null,
    wikiMapReady = null,
    wikiPopup = null;
let wikiMapVersion = 0,
    activeMapSeat = null;
let mapUpdateQueue = Promise.resolve();
function connectWikiHover(map) {
    wikiPopup = new maplibregl.Popup({
        closeButton: false,
        closeOnClick: false,
        offset: 12,
        maxWidth: "230px",
    });
    map.on("mousemove", "district-fill", (event) => {
        const props = event.features?.[0]?.properties;
        if (!props || props.original !== activeMapSeat) {
            wikiPopup.remove();
            return;
        }
        map.getCanvas().style.cursor = "pointer";
        const content = node("div", "");
        content.className = "wiki-map-popup";
        content.append(
            node("strong", props.name),
            node("span", "DM: " + props.dm),
            node("span", "Constituency: " + props.original),
        );
        wikiPopup.setLngLat(event.lngLat).setDOMContent(content).addTo(map);
    });
    map.on("click", "district-fill", (event) => {
        const props = event.features?.[0]?.properties;
        if (props?.dm && props.original === activeMapSeat) {
            location.href = directoryUrl("district", { state, dm: props.dm });
        }
    });
    map.on("mouseleave", "district-fill", () => {
        map.getCanvas().style.cursor = "";
        wikiPopup.remove();
    });
}
function initialiseWikiMap(geojson) {
    wikiMap = createDistrictMap("inset", geojson);
    const map = wikiMap;
    map.scrollZoom.disable();
    wikiMapReady = new Promise((resolve, reject) => {
        function onError(event) {
            map.off("load", onLoad);
            reject(event.error || Error("Map initialization failed"));
        }
        function onLoad() {
            map.off("error", onError);
            connectWikiHover(map);
            resolve();
        }
        map.once("load", onLoad);
        map.once("error", onError);
    }).catch((err) => {
        map.remove();
        wikiMap = null;
        wikiMapReady = null;
        wikiPopup = null;
        throw err;
    });
}
async function showWikiMap(seat) {
    const version = ++wikiMapVersion,
        status = $("map-status");
    activeMapSeat = null;
    status.textContent = "Loading " + seat + " map...";
    $("inset").style.visibility = "visible";
    wikiPopup?.remove();
    if (wikiMap) wikiMap.getCanvas().style.cursor = "";
    try {
        const geojson = await readGeometry(state, seat);
        if (version !== wikiMapVersion) return;
        // Serialize source changes: a slower earlier selection cannot overwrite the latest one.
        const work = mapUpdateQueue
            .catch(() => {})
            .then(async () => {
                if (version !== wikiMapVersion) return;
                const created = !wikiMap;
                if (created) initialiseWikiMap(geojson);
                await wikiMapReady;
                if (version !== wikiMapVersion) return;
                if (!created) await wikiMap.getSource("districts").setData(geojson, true);
                if (version !== wikiMapVersion) return;
                wikiMap.resize();
                wikiMap.fitBounds(geometryBounds(geojson), {
                    padding: 25,
                    maxZoom: 14,
                    duration: 0,
                });
                activeMapSeat = seat;
                status.textContent =
                    geojson.features.length +
                    " districts · 2018 boundaries · Select a district to open it";
            });
        mapUpdateQueue = work;
        await work;
    } catch (err) {
        if (version !== wikiMapVersion) return;
        activeMapSeat = null;
        $("inset").style.visibility = "hidden";
        status.textContent = "Map unavailable: " + err.message;
        console.error(err);
    }
}
