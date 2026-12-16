let directoryData;
const directoryParams = new URLSearchParams(location.search);
const directoryType = directoryParams.get("type") || "candidates";
const directoryId = directoryParams.get("id");

function directoryElement(tag, text = "") {
    return node(tag, String(text));
}
function directoryNumber(value) {
    return value == null ? "N/A" : fmt(value);
}
function directoryGroupBy(records, field) {
    const groups = new Map();
    for (const r of records) {
        if (!r[field]) continue;
        if (!groups.has(r[field])) groups.set(r[field], []);
        groups.get(r[field]).push(r);
    }
    return groups;
}
function setDirectoryTitle(title, breadcrumb) {
    $("directory-title").textContent = title;
    $("directory-breadcrumb").textContent = breadcrumb;
    document.title = title + " · DUNpedia";
    $("directory-content").replaceChildren();
}
function directoryTable(headers, rows) {
    const wrapper = directoryElement("div");
    wrapper.className = "directory-table-wrapper";
    const table = directoryElement("table");
    table.className = "directory-table";
    const head = table.createTHead().insertRow();
    for (const h of headers) head.append(directoryElement("th", h));
    const body = table.createTBody();
    for (const values of rows) {
        const tr = body.insertRow();
        for (const value of values) {
            const cell = tr.insertCell();
            if (value instanceof Node) cell.append(value);
            else cell.textContent = String(value ?? "N/A");
        }
    }
    wrapper.append(table);
    return wrapper;
}
function renderDirectorySearch(title, items, placeholder) {
    setDirectoryTitle(title, "Wiki / " + title);
    const content = $("directory-content");
    const input = directoryElement("input");
    input.type = "search";
    input.className = "directory-search";
    input.placeholder = placeholder;
    input.setAttribute("aria-label", placeholder);
    input.value = directoryParams.get("q") || "";
    const count = directoryElement("p");
    count.className = "directory-muted";
    const list = directoryElement("div");
    list.className = "directory-results";
    count.setAttribute("role", "status");
    const more = directoryElement("button", "Show more");
    more.className = "ui-button";
    let limit = 30;
    function update(append = false) {
        const q = input.value.trim().toLowerCase();
        const filtered = items.filter((i) =>
            [i.name, i.description, i.keywords].join(" ").toLowerCase().includes(q),
        );
        count.textContent =
            filtered.length > limit
                ? "Showing " + limit + " of " + filtered.length
                : filtered.length + (filtered.length === 1 ? " result" : " results");
        if (!append) list.replaceChildren();
        more.hidden = filtered.length <= limit;
        for (const i of filtered.slice(list.childElementCount, limit)) {
            const entry = directoryElement("article");
            entry.className = "directory-entry";
            const heading = directoryElement("h3");
            heading.append(wikiLink(i.name, i.url));
            entry.append(heading, directoryElement("p", i.description));
            list.append(entry);
        }
        if (!filtered.length) list.append(directoryElement("p", "No matching records found."));
    }
    more.onclick = () => {
        const next = list.childElementCount;
        limit += 30;
        update(true);
        list.children[next]?.querySelector("a")?.focus();
    };
    input.oninput = () => {
        limit = 30;
        const url = new URL(location.href);
        if (input.value) url.searchParams.set("q", input.value);
        else url.searchParams.delete("q");
        history.replaceState(null, "", url);
        update();
    };
    content.append(input, count, list, more);
    update();
}
function partyLink(r) {
    const name = r.party || r.ballotParty || "N/A";
    return r.partyId ? wikiLink(name, directoryUrl("party", { id: r.partyId })) : name;
}
function candidateLink(r) {
    return wikiLink(r.name, directoryUrl("candidate", { id: r.candidateId }));
}
function seatLink(r) {
    return wikiLink(r.seat, constituencyUrl(r.region, r.seat));
}
function candidateItems() {
    return [...directoryGroupBy(directoryData.records, "candidateId")]
        .map(([id, rs]) => ({
            name: rs[0].name,
            description:
                [...new Set(rs.map((r) => r.year))].sort().join(", ") +
                " · " +
                rs.length +
                " election record(s)",
            keywords: rs
                .map((r) => [r.name, r.party, r.coalition, r.region, r.seat].join(" "))
                .join(" "),
            url: directoryUrl("candidate", { id }),
        }))
        .sort((a, b) => a.name.localeCompare(b.name));
}
function partyItems() {
    return [...directoryGroupBy(directoryData.records, "partyId")]
        .map(([id, rs]) => ({
            name: rs[0].party || rs[0].ballotParty || id,
            description:
                new Set(rs.map((r) => r.candidateId)).size +
                " candidate profiles · " +
                rs.length +
                " election records",
            keywords: rs.map((r) => [r.party, r.ballotParty, r.coalition].join(" ")).join(" "),
            url: directoryUrl("party", { id }),
        }))
        .sort((a, b) => a.name.localeCompare(b.name));
}
function districtItems(districts) {
    return districts.map((d) => ({
        name: d.name,
        description:
            d.region +
            " · " +
            d.dm +
            " · " +
            d.original +
            " · " +
            directoryNumber(d.voters) +
            " mapped electors",
        url: directoryUrl("district", { state: d.region, dm: d.dm }),
    }));
}
function renderCandidateDirectory() {
    renderDirectorySearch(
        "Candidate directory",
        candidateItems(),
        "Search candidates, parties or constituencies",
    );
}
function renderPartyDirectory() {
    renderDirectorySearch("Political parties", partyItems(), "Search political parties");
}
function renderCandidateProfile(id) {
    const rs = directoryData.records.filter((r) => r.candidateId === id).sort((a, b) => b.year - a.year);
    if (!rs.length) return setDirectoryTitle("Candidate not found", "Wiki / Candidates");
    const latest = rs[0],
        name = latest.name;
    setDirectoryTitle(name, "Wiki / Candidates / " + name);
    const content = $("directory-content");
    content.append(
        wikiLink("Back to candidates", directoryUrl("candidates")),
        directoryElement(
            "p",
            "Latest recorded affiliation: " +
                (latest.party || latest.ballotParty || "N/A") +
                " (" +
                latest.year +
                ")",
        ),
    );
    if (latest.partyId)
        content.append(wikiLink("View party profile", directoryUrl("party", { id: latest.partyId })));
    if (id.startsWith("contest:"))
        content.append(directoryElement("p", "Identity is specific to this historical contest."));
    content.append(
        directoryElement("h2", "Election history"),
        directoryTable(
            [
                "Year",
                "State",
                "Constituency",
                "Party",
                "Coalition",
                "Imported votes",
                "Valid DM records",
            ],
            rs.map((r) => [
                r.year,
                r.region,
                seatLink(r),
                partyLink(r),
                r.coalition || "N/A",
                directoryNumber(r.votes),
                r.coverage.valid + "/" + r.coverage.total,
            ]),
        ),
        directoryElement(
            "p",
            "Imported vote totals may differ from official constituency totals. Constituency links open published articles, not historical boundary versions.",
        ),
    );
}
function summarizePartyHistory(records) {
    const summaries = new Map();
    for (const r of records) {
        const k = r.region + ":" + r.year;
        if (!summaries.has(k))
            summaries.set(k, {
                region: r.region,
                year: r.year,
                seats: new Set(),
                candidates: new Set(),
                votes: 0,
            });
        const s = summaries.get(k);
        s.seats.add(r.seat);
        s.candidates.add(r.candidateId);
        s.votes += Number(r.votes);
    }
    return [...summaries.values()].sort((a, b) => b.year - a.year || a.region.localeCompare(b.region));
}
function renderPartyProfile(id) {
    const rs = directoryData.records.filter((r) => r.partyId === id).sort((a, b) => b.year - a.year);
    if (!rs.length) return setDirectoryTitle("Party not found", "Wiki / Parties");
    const name = rs[0].party || rs[0].ballotParty || id;
    setDirectoryTitle(name, "Wiki / Parties / " + name);
    $("directory-content").append(
        wikiLink("Back to parties", directoryUrl("parties")),
        directoryElement("h2", "Historical election performance"),
        directoryTable(
            ["Year", "State", "Recorded constituencies", "Candidates", "Imported votes"],
            summarizePartyHistory(rs).map((s) => [
                s.year,
                s.region,
                s.seats.size,
                s.candidates.size,
                directoryNumber(s.votes),
            ]),
        ),
        directoryElement("h2", "Historical candidates"),
        directoryTable(
            ["Year", "Candidate", "State", "Constituency", "Votes"],
            rs.map((r) => [r.year, candidateLink(r), r.region, seatLink(r), directoryNumber(r.votes)]),
        ),
        directoryElement("p", "Results cover usable imported historical records only."),
    );
}
function renderDistrictDirectory() {
    const seat = directoryParams.get("seat");
    renderDirectorySearch(
        "Polling districts — " + state,
        districtItems(
            directoryData.districts.filter((d) => d.region === state && (!seat || d.original === seat)),
        ),
        "Search polling districts or DM codes",
    );
}
async function renderDistrictProfile(dm) {
    if (!dm) return setDirectoryTitle("Polling district not found", "Wiki / Polling districts");
    const result = await fetchDirectory(pageUrl("api/directory.php", { type: "district", state, dm }));
    const d = result.district;
    setDirectoryTitle(d.name, "Wiki / " + d.region + " / " + d.original + " / " + d.name);
    const content = $("directory-content");
    content.append(
        directoryElement("h2", "Polling district information"),
        directoryTable(
            ["Information", "Details"],
            [
                ["Polling district", d.name],
                ["DM code", d.dm],
                ["State", d.region],
                [
                    "Published constituency",
                    wikiLink(d.original + " " + d.seatName, constituencyUrl(d.region, d.original)),
                ],
                ["Mapped electorate", directoryNumber(d.voters)],
            ],
        ),
        directoryElement("h2", "Historical election results"),
    );
    if (!result.history.length)
        content.append(directoryElement("p", "No historical results available."));
    for (const e of result.history) renderDistrictElection(content, e);
}
function renderDistrictElection(content, e) {
    const section = directoryElement("section");
    section.className = "district-election";
    section.append(
        directoryElement("h3", e.election_year + " State Election"),
        directoryElement("p", "Recorded constituency: " + e.source_seat),
    );
    if (e.issue !== null) {
        section.append(directoryElement("p", "Results unavailable: " + e.issue));
        content.append(section);
        return;
    }
    const registered = Number(e.registered),
        issued = Number(e.ballots_issued);
    const turnout =
        e.registered != null && e.ballots_issued != null && registered > 0 && issued <= registered
            ? ((issued / registered) * 100).toFixed(2) + "%"
            : "N/A";
    section.append(
        directoryTable(
            ["Statistic", "Value"],
            [
                ["Registered electors", directoryNumber(e.registered)],
                ["Ballots issued", directoryNumber(e.ballots_issued)],
                ["Valid votes", directoryNumber(e.valid_votes)],
                ["Rejected votes", directoryNumber(e.rejected_votes)],
                ["Unreturned ballots", directoryNumber(e.unreturned_ballots)],
                ["Turnout", turnout],
            ],
        ),
        directoryTable(
            ["Candidate", "Party", "Votes", "Vote share"],
            [...e.candidates]
                .sort((a, b) => b.votes - a.votes)
                .map((c) => [
                    candidateLink(c),
                    partyLink(c),
                    directoryNumber(c.votes),
                    Number(e.valid_votes) > 0
                        ? ((c.votes / e.valid_votes) * 100).toFixed(2) + "%"
                        : "N/A",
                ]),
        ),
    );
    content.append(section);
}
async function routeDirectory() {
    switch (directoryType) {
        case "search":
            return renderGlobalSearch();
        case "elections":
            return renderElectionWiki();
        case "redelineation":
            return renderRedelineationWiki();
        case "candidates":
            return renderCandidateDirectory();
        case "candidate":
            return renderCandidateProfile(directoryId);
        case "parties":
            return renderPartyDirectory();
        case "party":
            return renderPartyProfile(directoryId);
        case "districts":
            return renderDistrictDirectory();
        case "district":
            return renderDistrictProfile(directoryParams.get("dm"));
        default:
            return setDirectoryTitle("Page not found", "Wiki");
    }
}
function connectDirectoryNavigation() {
    $("browse-candidates").href = directoryUrl("candidates");
    $("browse-parties").href = directoryUrl("parties");
    $("browse-districts").href = directoryUrl("districts");
    for (const a of document.querySelectorAll(".directory-sidebar a")) {
        if (isCurrentPage(a.href)) a.setAttribute("aria-current", "page");
    }
    const select = $("directory-state");
    // Search and identity records span both states. Only show a state selector on scoped pages.
    if (["search", "candidates", "candidate", "party", "parties"].includes(directoryType)) {
        select.hidden = true;
        select.previousElementSibling.hidden = true;
    }
    select.value = state;
    select.onchange = () =>
        (location.href = directoryUrl(
            ["elections", "redelineation", "districts", "candidates", "parties", "search"].includes(
                directoryType,
            )
                ? directoryType
                : "districts",
            { state: select.value, q: new URLSearchParams(location.search).get("q") },
        ));
}
async function fetchDirectory(url) {
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) throw Error("Directory request failed: " + res.status);
    return res.json();
}
async function startDirectory() {
    connectDirectoryNavigation();
    if (!["district", "elections", "redelineation"].includes(directoryType))
        directoryData = await fetchDirectory("api/directory.php");
    await routeDirectory();
}
startDirectory().catch((err) => {
    console.error(err);
    setDirectoryTitle("Directory unavailable", "Wiki");
    $("directory-content").textContent = err.message;
});
function renderGlobalSearch() {
    const items = [
        ...directoryData.seats.map((s) => ({
            name: s.code + " " + s.name,
            description: "Constituency · " + s.region,
            url: constituencyUrl(s.region, s.code),
        })),
        ...districtItems(directoryData.districts).map((d) => ({
            ...d,
            description: "Polling district · " + d.description,
        })),
        ...candidateItems().map((c) => ({ ...c, description: "Candidate · " + c.description })),
        ...partyItems().map((p) => ({ ...p, description: "Political party · " + p.description })),
    ];
    renderDirectorySearch(
        "Search DUNpedia",
        items,
        "Search constituencies, districts, candidates and parties",
    );
}
async function renderElectionWiki() {
    const records = await read();
    setDirectoryTitle("Election Wiki — " + state, "Wiki / Elections");
    const c = $("directory-content");
    const years = [...new Set(records.seats.flatMap((s) => s.stats.map((x) => x.yr)))].sort(
        (a, b) => b - a,
    );
    const filter = node("select", "");
    filter.setAttribute("aria-label", "Historical election");
    for (const y of years) filter.add(new Option(String(y), String(y)));
    const requested = directoryParams.get("year");
    if (years.includes(Number(requested))) filter.value = requested;
    const out = node("section", "");
    c.append(
        node(
            "p",
            "Historical constituency results from imported headline datasets. Party labels represent the recorded ballot affiliation. These are separate from mapped-DM simulations.",
        ),
        filter,
        out,
    );
    function render() {
        out.replaceChildren();
        const y = Number(filter.value);
        const winners = new Map(),
            rows = [];
        let valid = 0,
            issued = 0,
            voters = 0;
        for (const s of records.seats) {
            const st = s.stats.find((x) => x.yr === y);
            if (!st) continue;
            const r = s.results.filter((x) => x.year === y).sort((a, b) => b.votes - a.votes);
            const w = r[0];
            const tied = w && r[1] && w.votes === r[1].votes;
            const label = w && !tied ? w.party : "Unresolved";
            winners.set(label, (winners.get(label) || 0) + 1);
            valid += Number(st.valid);
            issued += Number(st.issued);
            voters += Number(st.voters);
            rows.push([
                wikiLink(s.code + " " + s.name, constituencyUrl(state, s.code)),
                w && !tied
                    ? wikiLink(w.candidate, directoryUrl("candidates", { q: w.candidate }))
                    : "Unresolved",
                label,
                fmt(st.valid),
                fmt(st.majority),
                Number(st.turnout).toFixed(2) + "%",
            ]);
        }
        out.append(
            node("h2", state + " " + y),
            node(
                "p",
                rows.length +
                    " recorded contests · " +
                    fmt(valid) +
                    " valid votes · " +
                    (voters > 0 ? ((issued / voters) * 100).toFixed(2) : "N/A") +
                    "% turnout among recorded contests",
            ),
            directoryTable(
                ["Ballot affiliation", "Recorded constituency leads"],
                [...winners]
                    .sort((a, b) => b[1] - a[1])
                    .map(([party, n]) => {
                        const cell = node("div", "");
                        cell.className = "lead-count";
                        const track = node("i", "");
                        const fill = node("span", "");
                        fill.style.width = (100 * n) / rows.length + "%";
                        track.append(fill);
                        cell.append(node("b", n), track);
                        return [party, cell];
                    }),
            ),
            directoryTable(
                [
                    "Published seat code",
                    "Leading candidate",
                    "Affiliation",
                    "Valid votes",
                    "Majority",
                    "Turnout",
                ],
                rows,
            ),
            node(
                "p",
                "Historical seat codes open the published reference article. Boundary equivalence across years is not guaranteed.",
            ),
        );
    }
    filter.onchange = () => {
        history.replaceState(null, "", directoryUrl("elections", { year: filter.value }));
        render();
    };
    render();
}
async function renderRedelineationWiki() {
    const records = await read();
    setDirectoryTitle("Redelineation Wiki — " + state, "Wiki / Redelineation");
    const c = $("directory-content");
    const sum = records.districts.reduce((n, d) => n + Number(d.voters), 0);
    c.append(
        node(
            "p",
            "DUNpedia uses the Peninsular Malaysia 2018 polling district boundary dataset for Melaka and Johor. Proposed boundaries are groupings of complete polling districts; published records are read-only.",
        ),
        directoryTable(
            ["Dataset property", "Value"],
            [
                ["Boundary year", 2018],
                ["State", state],
                ["Published seats", records.seats.length],
                ["Mapped polling districts", records.districts.length],
                ["Mapped registered electors", fmt(sum)],
                ["Mean electors per seat", fmt(Math.round(sum / records.seats.length))],
            ],
        ),
        node("h2", "Methodology"),
        node(
            "p",
            "Transfer polling districts without cutting their geometry. Each district must belong to exactly one proposed seat. The editor reports electorate deviation, malapportionment, historical vote redistribution and shared-boundary graph contiguity.",
        ),
        node("h2", "Limitations"),
        node(
            "p",
            "Electorate totals are mapped electors from the imported voter-roll dataset, not population. Historical votes do not predict voter behaviour under proposed boundaries. Later election datasets require geographical compatibility verification. Adjacency warnings may flag islands, multipart districts or topology gaps. This is an educational research tool, not an official boundary determination.",
        ),
        wikiLink("Open editor", pageUrl("editor.html", { state })),
    );
}
