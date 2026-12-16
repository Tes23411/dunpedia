const editorParams = new URLSearchParams(location.search);
let activePlanId = null,
    activePlanName = "",
    leavingForAuth = false;
let adjacency = null,
    pendingRestore = null;
const pendingKey = "dunpedia.pending.v1";
function filterSeats() {
    const q = $("seat-search").value.trim().toLowerCase();
    let n = 0;
    for (const b of $("seats").children) {
        b.hidden = !(b.dataset.search || "").includes(q);
        if (!b.hidden) n++;
    }
    $("seat-search-empty").hidden = n !== 0;
}
function switchAnalyticsTab(tab) {
    for (const [name,id] of [["electorate","edit-panel"],["comparison","comparison-panel"],["election","simulation-panel"]]) {
        $(id).hidden = name !== tab;
        $("tab-"+name).setAttribute("aria-pressed",String(name === tab));
    }
    $("filter-panel").hidden = tab !== "electorate";
    if (matchMedia("(max-width:980px)").matches && document.body.dataset.panel !== "tools") setMobilePanel("tools");
    $("tools-panel").scrollTop = 0;
    if (tab === "election") renderSimulation();
    else renderAnalytics();
}
function updateDraftIndicator() {
    if (!$("draft-indicator")) return;
    $("draft-indicator").textContent = !draftReady
        ? "Loading…"
        : saving
          ? "Saving…"
          : draftConflict
            ? "Revision conflict"
            : dirty
              ? "Unsaved changes"
              : activePlanId
                ? "Saved · r" + revision
                : "Temporary draft";
}
function setMobilePanel(panel) {
    const next = document.body.dataset.panel === panel ? "" : panel;
    document.body.dataset.panel = next;
    if (next === "seats")
        $("seats").querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: "nearest" });
    for (const [id, key] of [
        ["toggle-tools", "tools"],
        ["toggle-seats", "seats"],
    ])
        $(id).setAttribute("aria-expanded", String(next === key));
}
function openSeatDialog({
    title,
    description = "",
    value = "",
    options = null,
    confirmText = "Confirm",
}) {
    const dialog = $("seat-dialog"),
        form = $("seat-dialog-form"),
        input = $("seat-dialog-name"),
        select = $("seat-dialog-destination");
    if (dialog.open) return Promise.resolve(null);
    const choose = Array.isArray(options);
    $("seat-dialog-title").textContent = title;
    $("seat-dialog-description").textContent = description;
    $("seat-dialog-error").textContent = "";
    $("seat-dialog-confirm").textContent = confirmText;
    input.hidden = input.disabled = choose;
    select.hidden = select.disabled = !choose;
    $("seat-dialog-name-label").hidden = choose;
    $("seat-dialog-destination-label").hidden = !choose;
    input.value = value;
    select.replaceChildren();
    if (choose) for (const s of options) select.add(new Option(s.code + " " + s.name, s.code));
    return new Promise((resolve) => {
        let result = null;
        form.onsubmit = (e) => {
            e.preventDefault();
            const v = choose ? select.value : input.value.trim();
            if (!v || (!choose && !validSeatName(v))) {
                $("seat-dialog-error").textContent = "Enter a valid name or destination.";
                return;
            }
            result = v;
            dialog.close();
        };
        $("seat-dialog-cancel").onclick = () => dialog.close();
        dialog.addEventListener(
            "close",
            () => {
                form.onsubmit = null;
                resolve(result);
            },
            { once: true },
        );
        dialog.showModal();
        (choose ? select : input).focus();
        if (!choose) input.select();
    });
}
async function loadWorkspace(records) {
    await getSession();
    const id = editorParams.get("plan"),
        token = editorParams.get("public");
    if (id && token) throw Error("Select one plan source.");
    let saved = null;
    if (id) {
        if (!accountSession.user) throw Error("Sign in through My Maps to open this saved plan.");
        saved = await planApi("load", undefined, { id });
        activePlanId = saved.planId;
        activePlanName = saved.name;
    }
    if (token) {
        saved = await planApi("public", undefined, { token });
        activePlanName = saved.name + " copy";
    }
    if (editorParams.get("resume") === "1" && !id && !token) {
        const raw = sessionStorage.getItem(pendingKey);
        if (raw) {
            const p = JSON.parse(raw);
            if (p.region === state) {
                saved = p;
                pendingRestore = p;
                activePlanName = p.name || state + " draft";
            }
        }
    }
    if (saved) {
        if (saved.region !== state)
            throw Error("Plan state mismatch. Open the plan from My Maps or Gallery.");
        records.owners = saved.owners;
        records.draftSeats = saved.seats;
        records.revision = activePlanId ? saved.revision : 0;
    }
    return records;
}
function retainForAuth() {
    const pending = {
        region: state,
        name: activePlanName || state + " draft",
        seats: copySeats(proposedSeats),
        owners: { ...owners },
        year: simulationData?.year || 2018,
        mode: $("simulation-group").value,
    };
    try {
        sessionStorage.setItem(pendingKey, JSON.stringify(pending));
    } catch (e) {
        throw Error("Browser storage unavailable; keep this tab open and sign in in a separate tab.");
    }
    leavingForAuth = true;
    location.href = pageUrl("account.html", { state, return: "editor" });
}
async function loadAdjacency() {
    try {
        const result = await apiRequest(pageUrl("adjacency.php", { state }));
        if (
            !result.metadata ||
            Number(result.metadata.district_count) !== data.districts.length ||
            Number(result.metadata.edge_count) !== result.edges.length
        )
            throw Error("Adjacency missing or mismatched");
        adjacency = new Map(data.districts.map((d) => [d.dm, []]));
        for (const [a, b] of result.edges) {
            if (!adjacency.has(a) || !adjacency.has(b)) throw Error("Unknown adjacency identifier");
            adjacency.get(a).push(b);
            adjacency.get(b).push(a);
        }
        if (!result.edges.length) throw Error("No adjacency edges");
    } catch (e) {
        adjacency = null;
        console.warn(e);
    }
    renderValidation();
}
function connectedSeats(assignments, seats) {
    if (!adjacency) return null;
    const groups = new Map(seats.map((s) => [s.code, new Set()]));
    for (const d of data.districts) groups.get(assignments[d.dm])?.add(d.dm);
    return [...groups].map(([code, ids]) => {
        let components = 0;
        const visited = new Set();
        for (const dm of ids) {
            if (visited.has(dm)) continue;
            components++;
            const queue = [dm];
            visited.add(dm);
            for (let i = 0; i < queue.length; i++)
                for (const next of adjacency.get(queue[i]))
                    if (ids.has(next) && !visited.has(next)) {
                        visited.add(next);
                        queue.push(next);
                    }
        }
        return { code, components, districts: ids.size };
    });
}
function renderValidation() {
    const box = $("validation-status");
    if (!box || !data || !owners) return;
    box.replaceChildren();
    if (hasGaps()) { box.textContent = "Assign all amber districts to finish this plan."; return; }
    const checks = connectedSeats(owners, proposedSeats);
    if (!checks) {
        box.textContent =
            "Contiguity check unavailable: neighbour data has not been loaded for this state. You can still edit and save.";
        return;
    }
    const bad = checks.filter((s) => s.components > 1),
        empty = checks.filter((s) => !s.districts);
    box.append(node("strong", bad.length + " disconnected · " + empty.length + " empty seats"));
    for (const s of bad) box.append(node("div", s.code + ": " + s.components + " components"));
    box.append(
        node(
            "small",
            "Shared-boundary graph; islands, geometry gaps and multipart districts may need manual review. Advisory only.",
        ),
    );
}
function reportTable(headers, rows) {
    const t = node("table", "");
    t.className = "report-table";
    const h = t.createTHead().insertRow();
    for (const v of headers) h.append(node("th", String(v)));
    const body = t.createTBody();
    for (const r of rows) {
        const tr = body.insertRow();
        for (const v of r) tr.append(node("td", String(v ?? "N/A")));
    }
    return t;
}
function buildComparisonReport() {
    if (hasGaps()) throw Error("Assign remaining districts first.");
    const box = $("report-content");
    box.replaceChildren();
    const base = calculateAnalytics(calculateTotals(getBaselineOwners(), data.seats)),
        now = calculateAnalytics(calculateTotals());
    const bGraph = connectedSeats(getBaselineOwners(), data.seats),
        nGraph = connectedSeats(owners, proposedSeats);
    const graphCount = (g) => (g ? g.filter((x) => x.components > 1).length : "Unavailable");
    box.append(
        node("h2", "Redelineation assessment — " + state),
        node(
            "p",
            (activePlanName || "Temporary draft") +
                " · 2018 boundary dataset · current workspace, " +
                (dirty ? "unsaved" : "not modified") +
                " · " +
                new Date().toLocaleString(),
        ),
        reportTable(
            ["Metric", "Original", "Proposed"],
            [
                ["Constituencies", base.seatCount, now.seatCount],
                ["Mapped electors", fmt(base.total), fmt(now.total)],
                ["Average electorate", fmt(Math.round(base.average)), fmt(Math.round(now.average))],
                [
                    "Malapportionment",
                    analyticsPercent(base.malapportionment),
                    analyticsPercent(now.malapportionment),
                ],
                ["Largest / smallest", analyticsRatio(base.ratio), analyticsRatio(now.ratio)],
                ["Within " + balanceLabel(), base.withinTarget, now.withinTarget],
                ["Disconnected seats", graphCount(bGraph), graphCount(nGraph)],
            ],
        ),
    );
    renderDistribution(box, base, now);
    const originalTotals = calculateTotals(getBaselineOwners(), data.seats),
        proposedTotals = calculateTotals();
    box.append(
        node("h3", "Constituency comparison"),
        reportTable(
            [
                "Code",
                "Published name",
                "Proposed name",
                "Original electors",
                "Proposed electors",
                "Proposed deviation",
            ],
            [...new Set([...data.seats.map((s) => s.code), ...proposedSeats.map((s) => s.code)])]
                .sort()
                .map((code) => [
                    code,
                    data.seats.find((s) => s.code === code)?.name || "—",
                    seatByCode.get(code)?.name || "—",
                    originalTotals[code] == null ? "—" : fmt(originalTotals[code]),
                    proposedTotals[code] == null ? "—" : fmt(proposedTotals[code]),
                    proposedTotals[code] == null
                        ? "—"
                        : signedNumber(electorateDeviation(proposedTotals[code], now.average), 2) + "%",
                ]),
        ),
    );
    if (simulationData && simulationData.districts.length) {
        const mode = $("simulation-group").value,
            { baseline, proposed } = getCachedElectionResults(mode);
        box.append(
            node("h3", "Historical simulation — " + simulationData.year + " · " + mode),
            node(
                "p",
                "Mapped votes only; not official results. " +
                    proposed.matchedDistricts +
                    "/" +
                    data.districts.length +
                    " compatible mapped districts, " +
                    fmt(proposed.validVotes) +
                    " valid votes. Later years require geographic reconciliation.",
            ),
        );
        renderSeatDistribution(box, baseline, proposed);
        box.append(
            reportTable(
                ["Proposed seat", "Projected group", "Majority", "Turnout", "Coverage"],
                proposed.rows.map((s) => [
                    s.code + " " + s.name,
                    s.winner?.name || "Unresolved",
                    s.majority ?? "—",
                    s.turnout == null ? "—" : s.turnout.toFixed(2) + "%",
                    s.matchedDistricts + "/" + s.districtCount,
                ]),
            ),
        );
    } else box.append(node("p", "Historical simulation not available."));
    box.append(
        node(
            "p",
            "Contiguity is advisory. Historical votes assume unchanged voting behaviour and exclude unmapped data.",
        ),
    );
}
function connectEditorUI() {
    $("seat-search").disabled = false;
    $("seat-search").addEventListener("keydown", (event) => {
        if (event.key === "Enter") $("seats").querySelector("button:not([hidden])")?.click();
    });
    $("seat-search").oninput = filterSeats;
    $("tab-electorate").onclick = () => switchAnalyticsTab("electorate");
    $("tab-comparison").onclick = () => switchAnalyticsTab("comparison");
    $("tab-election").onclick = () => switchAnalyticsTab("election");
    $("toggle-tools").onclick = () => setMobilePanel("tools");
    $("toggle-seats").onclick = () => setMobilePanel("seats");
    $("report-open").onclick = () => {
        try {
            buildComparisonReport();
            $("report-dialog").showModal();
        } catch (e) {
            showWorkspaceError(e);
        }
    };
    $("report-close").onclick = () => $("report-dialog").close();
    $("report-print").onclick = () => window.print();
    $("editor-state").value = state;
    $("editor-state").onchange = () => {
        if (dirty && !confirm("Leave this workspace with unsaved changes?")) {
            $("editor-state").value = state;
            return;
        }
        leavingForAuth = true;
        location.href = pageUrl("editor.html", { state: $("editor-state").value });
    };
    $("workspace-link").href = pageUrl("workspace.html", { state });
    $("back-to-wiki").href = constituencyUrl(state);
    $("share-plan").onclick = async () => {
        if (!draftReady || saving) return;
        if (!accountSession?.user) {
            try {
                retainForAuth();
            } catch (e) {
                showWorkspaceError(e);
            }
            return;
        }
        if (!activePlanId || dirty) {
            $("status").textContent = "Save your plan before publishing or sharing.";
            return;
        }
        location.href = pageUrl("workspace.html", { state });
    };
    updateDraftIndicator();
    filterSeats();
    loadAdjacency();
    if (editorParams.get("view") === "comparison") switchAnalyticsTab("comparison");
    if (editorParams.get("view") === "election") switchAnalyticsTab("election");
}
