const historicalCache = new Map();
let calculationCache = new Map();
let simulationData = null;

let electionByDistrict = new Map();

let simulationRequest = 0;

async function loadSimulation(year = 2018) {
    const request = ++simulationRequest;

    simulationData = null;

    electionByDistrict = new Map();

    $("simulation-results").replaceChildren();

    $("simulation-status").textContent = "Loading historical election data...";

    $("simulation-year").disabled = true;

    try {
        let result = historicalCache.get(year);
        if (!result) {
            result = await apiRequest(pageUrl("simulation.php", { state, year }));
            if (result.districts.length) {
                historicalCache.set(year, result);
                if (historicalCache.size > 3)
                    historicalCache.delete(historicalCache.keys().next().value);
            }
        }
        if (request !== simulationRequest) return;

        simulationData = result;

        electionByDistrict = new Map(result.districts.map((d) => [d.dm, d]));

        const select = $("simulation-year");

        select.replaceChildren();

        for (const y of result.years) {
            const option = node("option", String(y));

            option.value = String(y);

            select.append(option);
        }

        select.value = String(result.year);

        renderSimulation();
    } catch (err) {
        if (request !== simulationRequest) return;

        console.error(err);

        $("simulation-status").textContent = err.message;
    } finally {
        if (request === simulationRequest) {
            $("simulation-year").disabled = false;
        }
    }
}

function getVoteGroup(candidate, mode) {
    const independent =
        ["BEBAS", "IND", "INDEPENDENT"].includes((candidate.party || "").toUpperCase()) ||
        ["BEBAS", "IND", "INDEPENDENT"].includes((candidate.ballotParty || "").toUpperCase());

    if (independent) {
        return {
            key: "IND:" + candidate.key,

            label: candidate.name + " (IND)",
        };
    }

    if (mode === "ballot" && candidate.ballotParty) {
        return {
            key: "BALLOT:" + candidate.ballotParty,

            label: candidate.ballotParty,
        };
    }

    if (
        mode === "coalition" &&
        candidate.coalitionUid &&
        candidate.coalitionUid !== "000-ALONE" &&
        (candidate.coalition || "").toUpperCase() !== "ALONE"
    ) {
        return {
            key: "COALITION:" + candidate.coalitionUid,

            label: candidate.coalition || candidate.coalitionUid,
        };
    }

    if (candidate.partyUid) {
        return {
            key: "PARTY:" + candidate.partyUid,

            label: candidate.party || candidate.partyUid,
        };
    }

    return {
        key: "CANDIDATE:" + candidate.key,

        label: candidate.name,
    };
}

function calculateElection(assignments, seats, mode = "party") {
    const results = new Map();

    for (const s of seats) {
        results.set(s.code, {
            code: s.code,

            name: s.name,

            districtCount: 0,

            matchedDistricts: 0,

            registered: 0,

            ballotsIssued: 0,

            validVotes: 0,

            rejectedVotes: 0,

            candidates: new Map(),

            groups: new Map(),
        });
    }

    const matchedIds = new Set();

    for (const d of data.districts) {
        const destination = assignments[d.dm];

        const seat = results.get(destination);

        if (!seat) {
            throw Error("Invalid constituency: " + destination);
        }

        seat.districtCount++;

        const historical = electionByDistrict.get(d.dm);

        if (!historical || historical.issue !== null || historical.source_seat !== d.original) {
            continue;
        }

        matchedIds.add(d.dm);

        seat.matchedDistricts++;

        seat.registered += historical.registered;

        seat.ballotsIssued += historical.ballots_issued;

        seat.validVotes += historical.valid_votes;

        seat.rejectedVotes += historical.rejected_votes;

        for (const candidate of historical.candidates) {
            if (!seat.candidates.has(candidate.key)) {
                seat.candidates.set(
                    candidate.key,

                    { ...candidate, votes: 0 },
                );
            }

            seat.candidates.get(candidate.key).votes += candidate.votes;

            const group = getVoteGroup(candidate, mode);

            if (!seat.groups.has(group.key)) {
                seat.groups.set(group.key, {
                    key: group.key,

                    name: group.label,

                    votes: 0,
                });
            }

            seat.groups.get(group.key).votes += candidate.votes;
        }
    }

    const rows = [];

    const seatDistribution = new Map();

    for (const seat of results.values()) {
        const groups = [...seat.groups.values()].sort((a, b) => b.votes - a.votes);

        const candidates = [...seat.candidates.values()].sort((a, b) => b.votes - a.votes);

        const complete = seat.districtCount > 0 && seat.matchedDistricts === seat.districtCount;

        const tied = groups.length > 1 && groups[0].votes === groups[1].votes;

        const winner = complete && !tied && seat.validVotes > 0 && groups.length > 0 ? groups[0] : null;

        const majority = winner && groups.length > 1 ? winner.votes - groups[1].votes : null;

        const turnout =
            complete && seat.registered > 0 && seat.ballotsIssued <= seat.registered
                ? (seat.ballotsIssued / seat.registered) * 100
                : null;

        if (winner) {
            seatDistribution.set(
                winner.key,

                {
                    name: winner.name,

                    seats: (seatDistribution.get(winner.key)?.seats ?? 0) + 1,
                },
            );
        }

        rows.push({
            ...seat,

            groups,

            candidates,

            complete,

            tied,

            winner,

            majority,

            turnout,
        });
    }

    return {
        rows,

        seatDistribution,

        matchedDistricts: matchedIds.size,

        validVotes: rows.reduce((sum, s) => sum + s.validVotes, 0),

        unresolvedSeats: rows.filter((s) => !s.winner).length,
    };
}

function getCachedElectionResults(mode) {
    const signature = JSON.stringify([proposedSeats, owners]);
    let c = calculationCache.get(mode);
    if (!c || c.source !== simulationData)
        c = {
            source: simulationData,
            baseline: calculateElection(getBaselineOwners(), data.seats, mode),
        };
    if (c.signature !== signature) {
        c.proposed = calculateElection(owners, proposedSeats, mode);
        c.signature = signature;
    }
    calculationCache.set(mode, c);
    return c;
}
function renderSimulation() {
    if ($("simulation-panel").hidden) return;

    if (hasGaps()) {
        $("simulation-results").replaceChildren();
        $("simulation-status").textContent = "Assign all remaining districts before simulation.";
        return;
    }
    if (!simulationData) return;

    const panel = $("simulation-results");

    panel.replaceChildren();

    if (!simulationData.districts.length) {
        $("simulation-status").textContent = "No results available for this election.";

        return;
    }

    const mode = $("simulation-group").value;

    const { baseline, proposed } = getCachedElectionResults(mode);

    $("simulation-status").textContent =
        simulationData.year +
        " · " +
        proposed.matchedDistricts +
        "/" +
        data.districts.length +
        " mapped districts covered";

    panel.append(
        node(
            "p",
            "Mapped votes only. Not an official election result. " +
                (simulationData.year !== 2018 ? "Later-year geometry equivalence is unverified." : ""),
        ),

        node("div", "Historical valid votes: " + fmt(proposed.validVotes)),

        node("div", "Unresolved constituencies: " + proposed.unresolvedSeats),

        node("div", "Assembly majority: " + (Math.floor(proposedSeats.length / 2) + 1)),
    );

    if (baseline.validVotes !== proposed.validVotes) {
        panel.append(node("strong", "Vote conservation error"));

        return;
    }

    renderSeatDistribution(
        panel,

        baseline,

        proposed,
    );

    renderSelectedSimulation(
        panel,

        proposed,
    );
}

function renderSeatDistribution(panel, baseline, proposed) {
    panel.append(node("h3", "Projected seat distribution"));

    const keys = new Set([...baseline.seatDistribution.keys(), ...proposed.seatDistribution.keys()]);

    // The table retains all values, including groups with zero projected seats.
    const distribution = node("div", "");
    distribution.className = "seat-distribution";
    const total = proposed.rows.length;
    const groups = [...proposed.seatDistribution.values()]
        .filter((g) => g.seats > 0)
        .sort((a, b) => b.seats - a.seats);
    if (proposed.unresolvedSeats) groups.push({ name: "Unresolved", seats: proposed.unresolvedSeats });
    for (const group of groups) {
        const label = node("div", "");
        label.append(node("span", group.name), node("b", group.seats + " / " + total));
        const track = node("div", "");
        const fill = node("span", "");
        fill.style.width = (100 * group.seats) / total + "%";
        if (group.name === "Unresolved") fill.style.background = "#8796a8";
        track.append(fill);
        distribution.append(label, track);
    }
    if (groups.length) panel.append(distribution);
    const table = node("table", "");
    table.className = "simulation-table";

    function addRow(values, heading = false) {
        const tr = node("tr", "");

        for (const value of values) {
            tr.append(node(heading ? "th" : "td", String(value)));
        }

        table.append(tr);
    }

    addRow(["Group", "Original", "Proposed", "Change"], true);

    for (const key of keys) {
        const original = baseline.seatDistribution.get(key);

        const current = proposed.seatDistribution.get(key);

        const a = original?.seats ?? 0;

        const b = current?.seats ?? 0;

        addRow([current?.name ?? original.name, a, b, signedNumber(b - a)]);
    }

    addRow([
        "Unresolved",

        baseline.unresolvedSeats,

        proposed.unresolvedSeats,

        signedNumber(proposed.unresolvedSeats - baseline.unresolvedSeats),
    ]);

    addRow([
        "Total",

        baseline.rows.length,

        proposed.rows.length,

        signedNumber(proposed.rows.length - baseline.rows.length),
    ]);

    panel.append(table);
}

function renderSelectedSimulation(panel, proposed) {
    const seat = proposed.rows.find((s) => s.code === target);

    if (!seat) return;

    panel.append(
        node("h3", "Projected election result"),

        node("strong", seat.code + " " + seat.name),

        node("div", "Historical registered electors: " + fmt(seat.registered)),

        node("div", "Turnout: " + (seat.turnout === null ? "N/A" : seat.turnout.toFixed(2) + "%")),

        node("div", "Valid votes: " + fmt(seat.validVotes)),

        node(
            "div",

            "Projected winner: " + (seat.winner?.name ?? "Unresolved"),
        ),

        node(
            "div",

            "Majority: " + (seat.majority === null ? "N/A" : fmt(seat.majority)),
        ),
    );

    if (!seat.complete) {
        panel.append(node("p", "Incomplete polling district coverage."));
    }

    for (const group of seat.groups) {
        const share = seat.validVotes > 0 ? (group.votes / seat.validVotes) * 100 : 0;

        const item = node("div", "");

        item.className = "simulation-vote";

        item.append(
            node(
                "div",

                group.name + " · " + fmt(group.votes) + " · " + share.toFixed(2) + "%",
            ),
        );

        const track = node("div", "");

        track.className = "simulation-track";

        const bar = node("div", "");

        bar.className = "simulation-bar";

        bar.style.width = share + "%";

        track.append(bar);

        item.append(track);

        panel.append(item);
    }

    renderHistoricalCandidates(panel, seat);
}

function renderHistoricalCandidates(panel, seat) {
    const details = node("details", "");

    details.append(node("summary", "Historical candidate votes"));

    for (const candidate of seat.candidates) {
        details.append(
            node(
                "p",

                candidate.name +
                    " (" +
                    candidate.sourceSeat +
                    ")" +
                    " · " +
                    candidate.ballotParty +
                    " · " +
                    fmt(candidate.votes),
            ),
        );
    }

    panel.append(details);
}
function connectSimulation() {
    $("simulation-year").onchange = () => {
        loadSimulation(Number($("simulation-year").value));
    };

    $("simulation-group").onchange = () => {
        renderSimulation();
    };

    const y = Number(editorParams.get("year") || pendingRestore?.year) || 2018;
    const mode = editorParams.get("mode") || pendingRestore?.mode;
    if (["party", "coalition", "ballot"].includes(mode)) $("simulation-group").value = mode;
    loadSimulation(y);
}
