let data;
let owners;
let target;
let revision;

let editorMap;

const districtById = new Map();
const seatByCode = new Map();
const seatColors = new Map();

let initialOwners;
let proposedSeats = [];
let initialSeats = [];

let transferHistory = new Map();

let dirty = false;
let hovered = null;

function prepareEditorData(geojson) {
    const originalCodes = new Set(data.seats.map((s) => s.code));

    if (!data.seats.length || originalCodes.size !== data.seats.length) {
        throw Error("Invalid original constituency list");
    }

    proposedSeats = copySeats(data.draftSeats ?? data.seats);

    rebuildSeatIndex();

    initialSeats = copySeats(proposedSeats);

    for (const d of data.districts) {
        d.voters = Number(d.voters);

        if (!Number.isSafeInteger(d.voters) || d.voters < 0) {
            throw Error("Invalid electorate: " + d.dm);
        }

        districtById.set(d.dm, d);
    }

    if (districtById.size !== data.districts.length) {
        throw Error("Duplicate polling district records");
    }

    owners =
        data.owners == null
            ? Object.fromEntries(data.districts.map((d) => [d.dm, d.original]))
            : { ...data.owners };

    initialOwners = { ...owners };

    revision = Number(data.revision ?? 0);
    if (!Number.isSafeInteger(revision) || revision < 0 || revision > 4294967295) {
        throw Error("Invalid draft revision");
    }

    if (Object.keys(owners).length !== data.districts.length) {
        throw Error("Incomplete draft ownership");
    }

    for (const d of data.districts) {
        if (
            !originalCodes.has(d.original) ||
            !Object.hasOwn(owners, d.dm) ||
            !seatByCode.has(owners[d.dm])
        ) {
            throw Error("Invalid ownership: " + d.dm);
        }
    }

    const mapped = new Set();

    for (const feature of geojson.features) {
        const p = feature.properties;
        const district = districtById.get(p.dm);

        if (!district || mapped.has(p.dm) || p.region !== state || p.original !== district.original) {
            throw Error("Boundary mismatch: " + p.dm);
        }

        mapped.add(p.dm);
    }

    if (mapped.size !== districtById.size) {
        throw Error("Missing polling district boundaries");
    }

    target = seatByCode.has(editorParams.get("seat"))
        ? editorParams.get("seat")
        : seatByCode.has("N.17")
          ? "N.17"
          : proposedSeats[0].code;
}

function assignSeatColors() {
    seatColors.clear();

    for (const seat of proposedSeats) {
        const number = Number(seat.code.slice(2));

        const hue = Math.round(((number - 1) * 137.508) % 360);

        seatColors.set(seat.code, `hsl(${hue}, 65%, 60%)`);
    }
}

function calculateTotals(assignments = owners, seats = proposedSeats) {
    const totals = Object.fromEntries(seats.map((s) => [s.code, 0]));

    for (const d of data.districts) {
        const owner = assignments[d.dm];

        if (owner === null) continue;
        if (!Object.hasOwn(totals, owner)) {
            throw Error("Invalid district assignment: " + d.dm);
        }

        totals[owner] += Number(d.voters);
    }

    return totals;
}

function renderSeats() {
    const totals = calculateTotals();
    const total = data.districts.reduce((sum, d) => sum + d.voters, 0);
    const average = total / proposedSeats.length;
    refreshDistrictColors(totals, average);
    const container = $("seats");

    container.replaceChildren();

    for (const s of proposedSeats) {
        const btn = node("button", "");
        btn.type = "button";
        btn.dataset.code = s.code;
        btn.dataset.search = (s.code + " " + s.name).toLowerCase();
        btn.style.borderLeftColor = dunColors.get(s.code);

        const label = node("span", "");
        const code = node("span", s.code), name = node("span", s.name);
        code.className = "seat-number";
        code.title = "Change seat number";
        code.onclick = e => { e.stopPropagation(); editCode(s.code); };
        name.title = "Double-click to rename";
        name.ondblclick = e => { e.preventDefault(); renameSeat(s.code); };
        btn.onkeydown = e => {
            if (e.key === "F2") { e.preventDefault(); renameSeat(s.code); }
            if (e.key === "F4") { e.preventDefault(); editCode(s.code); }
        };
        label.append(code," ",name);
        label.className = "seat-label";

        const deviation = electorateDeviation(totals[s.code], average);
        const figures = node("span", "");
        figures.className = "seat-figures";

        const deviationText = node(
            "small",
            deviation === null ? "N/A" : signedNumber(deviation, 1) + "%",
        );

        if (deviation !== null) {
            deviationText.className =
                deviation < lowerLimit ? "below-range" :
                deviation > upperLimit ? "analytics-bad" : "in-range";
        }

        figures.append(node("b", fmt(totals[s.code])), deviationText);
        btn.append(label, figures);
        btn.setAttribute("aria-pressed", String(s.code === target));

        btn.onclick = (event) => {
            target = s.code;
            if (document.body.dataset.panel === "seats" && !label.contains(event?.target)) setMobilePanel("");
            for (const button of $("seats").children)
                button.setAttribute("aria-pressed", String(button.dataset.code === target));
            renderAnalytics();
            renderSimulation();
            updateTargetHighlight();
            $("status").textContent = "Destination: " + s.code + " " + s.name;
        };

        container.append(btn);
    }

    $("seat-count").value = proposedSeats.length;

    renderAnalytics();
    renderSimulation();
    filterSeats();
    renderValidation();
}

function updateTargetHighlight() {
    renderDunInfo();
    updateDunBorders();

    editorMap.setPaintProperty("district-fill", "fill-opacity", [
        "case",
        ["==", ["feature-state", "owner"], target],
        0.59,
        0.40,
    ]);
}

function connectEditorHover() {
    editorMap.on("mousemove", "district-fill", (event) => {
        const feature = event.features?.[0];

        if (!feature) return;

        const dm = feature.properties.dm;

        if (hovered === dm) return;

        hovered = dm;

        showDistrictInfo(dm);

        editorMap.getCanvas().style.cursor = "pointer";
    });

    editorMap.on("mouseleave", "district-fill", () => {
        hovered = null;

        editorMap.getCanvas().style.cursor = "";

        $("selection-info").textContent = "Hover over a polling district.";
    });
}

function initialiseEditorMap(geojson) {
    editorMap = createDistrictMap("map", geojson);

    editorMap.on("error", (event) => {
        if (event.sourceId === "osm" || String(event.error?.message).includes("tile.openstreetmap.org")) {
            $("tile-warning").hidden = false;
            return;
        }
        console.error(event.error);

        $("status").textContent = "Map error: " + (event.error?.message || "Unknown error");
    });

    editorMap.once("load", () => {
        try {
            editorMap.setPaintProperty("district-fill", "fill-color", [
                "to-color",
                ["coalesce", ["feature-state", "color"], "#94a3b8"],
            ]);

            installEditorLayers(geojson);
            renderSeats();

            connectDraftControls();

            connectSimulation();
            connectEditorUI();

            connectEditorHover();

            connectEditorTransfers();

            console.log("Editor initialization successful");

            editorMap.resize();

            connectMapTools(geojson);
            $("seats").querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: "nearest" });

            $("status").textContent = data.districts.length + " districts loaded · Revision " + revision;
        } catch (err) {
            console.error("Editor initialization failed:", err);
            $("status").textContent = "Editor initialization failed: " + err.message;
        }
    });
}

function updateDirtyState() {
    const ownershipChanged = data.districts.some((d) => owners[d.dm] !== initialOwners[d.dm]);

    const seatsChanged = JSON.stringify(proposedSeats) !== JSON.stringify(initialSeats);

    dirty = ownershipChanged || seatsChanged;

    refreshDraftControls();

    return dirty;
}

function transferDistrict(dm) {
    if (!draftReady || saving) return;

    // Verify that the district exists.
    if (!districtById.has(dm)) {
        return;
    }

    // Verify the selected destination.
    if (!seatByCode.has(target)) {
        return;
    }

    const current = owners[dm];

    if (current !== null && !seatByCode.has(current)) {
        return;
    }

    const previous = transferHistory.get(dm);

    let destination;

    let reversed = false;

    if (current === target) {
        // Reverse the latest transfer if available.
        if (!previous || previous.to !== current || (previous.from !== null && !seatByCode.has(previous.from))) {
            $("status").textContent = "District already belongs to " + target;

            return;
        }

        recordEdit();
        destination = previous.from;

        transferHistory.delete(dm);

        reversed = true;
    } else {
        // Record the assignment before transferring.
        recordEdit();
        transferHistory.set(dm, {
            from: current,
            to: target,
        });

        destination = target;
    }

    // Change proposed ownership.
    owners[dm] = destination;
    updateDirtyState();

    // Refresh constituency electorate totals.
    renderSeats();

    // Refresh district information.
    showDistrictInfo(dm);

    // Check whether unsaved changes remain.
    updateDirtyState();

    // Display the operation result.
    $("status").textContent =
        (reversed ? "Reversed: " : "Transferred: ") +
        dm +
        " · " +
        (current ?? "Unassigned") +
        " → " +
        (destination ?? "Unassigned") +
        (dirty ? " · Unsaved changes" : "");
}

async function start() {
    $("status").textContent = "Loading editor...";

    const [records, geojson] = await Promise.all([read(), readGeometry(state)]);

    data = await loadWorkspace(records);

    prepareEditorData(geojson);

    assignSeatColors();

    $("plan").textContent = activePlanName || state + " temporary draft";



    indexNorth(geojson);
    initialiseEditorMap(geojson);
}

window.addEventListener("beforeunload", (event) => {
    if (leavingForAuth || (!dirty && !saving)) return;

    event.preventDefault();

    event.returnValue = "";
});

start().catch((err) => {
    console.error(err);

    $("status").textContent = "Editor unavailable: " + err.message;
});

function showDistrictInfo(dm) {
    const district = districtById.get(dm);

    if (!district) return;

    const owner = seatByCode.get(owners[dm]);

    const info = $("selection-info");

    info.replaceChildren();

    info.append(
        node("strong", district.name),

        node("span", "DM: " + district.dm),

        node("span", "Original: " + district.original),

        node("span", owner ? "Current: " + owner.code + " " + owner.name : "Unassigned"),

        node("span", "Electors: " + fmt(district.voters)),
    );
}

function connectEditorTransfers() {
    editorMap.on("click", "district-fill", (event) => {
        const feature = event.features?.[0];

        if (!feature) return;

        const dm = feature.properties.dm;

        if (document.body.dataset.inspect === "true") {
            showDistrictInfo(dm);
            const district = districtById.get(dm);
            $("status").textContent =
                district.name + " · " + (owners[dm] ?? "Unassigned") + " · " + fmt(district.voters) + " electors";
            return;
        }
        transferDistrict(dm);
    });
}
