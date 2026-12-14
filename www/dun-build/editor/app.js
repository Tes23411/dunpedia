let data;
let owners;
let target;
let revision;

let editorMap;

const districtById = new Map();
const seatByCode = new Map();
const seatColors = new Map();

let initialOwners;

let transferHistory = new Map();

let dirty = false;

function prepareEditorData(geojson) {

    for (const s of data.seats) {
        seatByCode.set(s.code, s);
    }

    for (const d of data.districts) {

        d.voters = Number(d.voters);

        if (
            !Number.isSafeInteger(d.voters) ||
            d.voters < 0
        ) {
            throw Error("Invalid electorate: " + d.dm);
        }

        districtById.set(d.dm, d);
    }

    if (
        seatByCode.size !== data.seats.length ||
        districtById.size !== data.districts.length
    ) {
        throw Error("Duplicate electoral records");
    }

    owners = data.owners == null
        ? Object.fromEntries(
            data.districts.map(d => [
                d.dm,
                d.original
            ])
        )
        : { ...data.owners };

        initialOwners = { ...owners };

    revision = Number(data.revision ?? 0);

    if (
        Object.keys(owners).length !==
        data.districts.length
    ) {
        throw Error("Incomplete draft ownership");
    }

    for (const d of data.districts) {

        if (
            !seatByCode.has(d.original) ||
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

        if (
            !district ||
            mapped.has(p.dm) ||
            p.region !== state ||
            p.original !== district.original
        ) {
            throw Error("Boundary mismatch: " + p.dm);
        }

        mapped.add(p.dm);
    }

    if (mapped.size !== districtById.size) {
        throw Error("Missing polling district boundaries");
    }

    target = seatByCode.has("N.17")
        ? "N.17"
        : data.seats[0].code;
}

function assignSeatColors() {

    data.seats.forEach((seat, index) => {

        const hue = Math.round(
            index * 137.508 % 360
        );

        const color =
            `hsl(${hue}, 65%, 60%)`;

        seatColors.set(seat.code, color);
    });
}

function calculateTotals() {

    const totals = Object.fromEntries(
        data.seats.map(s => [
            s.code,
            0
        ])
    );

    for (const d of data.districts) {

        const owner = owners[d.dm];

        totals[owner] += d.voters;
    }

    return totals;
}

function renderSeats() {

    const totals = calculateTotals();

    const container = $("seats");

    container.replaceChildren();

    for (const s of data.seats) {

        const btn = node("button", "");

        btn.type = "button";

        btn.style.borderLeftColor =
            seatColors.get(s.code);

        btn.append(

            node("span", s.code + " " + s.name),

            node("b", fmt(totals[s.code]))

        );

        btn.setAttribute(
            "aria-pressed",
            String(s.code === target)
        );

        btn.onclick = () => {

            target = s.code;

            renderSeats();

            updateTargetHighlight();

            $("status").textContent =
                "Destination: " +
                s.code + " " + s.name;
        };

        container.append(btn);
    }

    $("count").textContent =
        data.seats.length + " seats";
}function renderSeats() {

    const totals = calculateTotals();

    const container = $("seats");

    container.replaceChildren();

    for (const s of data.seats) {

        const btn = node("button", "");

        btn.type = "button";

        btn.style.borderLeftColor =
            seatColors.get(s.code);

        btn.append(

            node("span", s.code + " " + s.name),

            node("b", fmt(totals[s.code]))

        );

        btn.setAttribute(
            "aria-pressed",
            String(s.code === target)
        );

        btn.onclick = () => {

            target = s.code;

            renderSeats();

            updateTargetHighlight();

            $("status").textContent =
                "Destination: " +
                s.code + " " + s.name;
        };

        container.append(btn);
    }

    $("count").textContent =
        data.seats.length + " seats";
}

function renderSummary() {

    const total = data.districts.reduce(
        (sum, d) => sum + d.voters,
        0
    );

    const average = total / data.seats.length;

    const summary = $("editor-summary");

    summary.replaceChildren();

    summary.append(

        node("div",
            "Constituencies: " +
            fmt(data.seats.length)),

        node("div",
            "Polling districts: " +
            fmt(data.districts.length)),

        node("div",
            "Mapped electors: " +
            fmt(total)),

        node("div",
            "Average electorate: " +
            fmt(Math.round(average)))

    );
}

function paintDistrict(dm) {

    const owner = owners[dm];

    editorMap.setFeatureState(
        {
            source: "districts",
            id: dm
        },
        {
            owner: owner,
            color: seatColors.get(owner)
        }
    );
}

function updateTargetHighlight() {

    editorMap.setPaintProperty(
        "district-fill",
        "fill-opacity",
        [
            "case",
            [
                "==",
                ["feature-state", "owner"],
                target
            ],
            0.95,
            0.60
        ]
    );
}

function showDistrictInfo(dm) {

    const d = districtById.get(dm);

    const owner = seatByCode.get(
        owners[dm]
    );

    const info = $("selection-info");

    info.replaceChildren();

    info.append(

        node("strong", d.name),

        node("span", "DM: " + d.dm),

        node("span", "Original: " + d.original),

        node("span",
            "Current: " +
            owner.code + " " + owner.name),

        node("span",
            "Electors: " + fmt(d.voters))

    );
}


function connectEditorHover() {

    let hovered = null;

    editorMap.on(
        "mousemove",
        "district-fill",
        event => {

            const feature = event.features?.[0];

            if (!feature) return;

            const dm = feature.properties.dm;

            if (hovered === dm) return;

            hovered = dm;

            showDistrictInfo(dm);

            editorMap.getCanvas().style.cursor =
                "pointer";
        }
    );

    editorMap.on(
        "mouseleave",
        "district-fill",
        () => {

            hovered = null;

            editorMap.getCanvas().style.cursor = "";

            $("selection-info").textContent =
                "Hover over a polling district.";
        }
    );
}

function initialiseEditorMap(geojson) {

    editorMap = createDistrictMap(
        "map",
        geojson
    );

    editorMap.on("error", event => {

        console.error(event.error);

        $("status").textContent =
            "Map error: " +
            (event.error?.message || "Unknown error");
    });

    editorMap.once("load", () => {

        editorMap.setPaintProperty(
            "district-fill",
            "fill-color",
            [
                "to-color",
                [
                    "coalesce",
                    ["feature-state", "color"],
                    "#94a3b8"
                ]
            ]
        );

        for (const d of data.districts) {

            paintDistrict(d.dm);
        }

        updateTargetHighlight();

        connectEditorHover();

        connectEditorTransfers();

        renderSeats();

        renderSummary();

        editorMap.resize();

        const width = $("map").clientWidth;

        const padding = window.innerWidth > 980
            ? {
                left: Math.round(width * 0.25),
                right: Math.round(width * 0.24),
                top: 55,
                bottom: 55
            }
            : 30;

        editorMap.fitBounds(
            geometryBounds(geojson),
            {
                padding,
                maxZoom: 14,
                duration: 0
            }
        );

        $("status").textContent =
            data.districts.length +
            " districts loaded · Revision " +
            revision;
    });
}

function updateDirtyState() {

    dirty = data.districts.some(d =>

        owners[d.dm] !== initialOwners[d.dm]

    );

    return dirty;
}


function transferDistrict(dm) {

    // Verify that the district exists.
    if (!districtById.has(dm)) {
        return;
    }

    // Verify the selected destination.
    if (!seatByCode.has(target)) {
        return;
    }

    const current = owners[dm];

    if (!seatByCode.has(current)) {
        return;
    }

    const previous = transferHistory.get(dm);

    let destination;

    let reversed = false;

    if (current === target) {

        // Reverse the latest transfer if available.
        if (
            !previous ||
            previous.to !== current ||
            !seatByCode.has(previous.from)
        ) {

            $("status").textContent =
                "District already belongs to " +
                target;

            return;
        }

        destination = previous.from;

        transferHistory.delete(dm);

        reversed = true;

    } else {

        // Record the assignment before transferring.
        transferHistory.set(dm, {
            from: current,
            to: target
        });

        destination = target;
    }

    // Change proposed ownership.
    owners[dm] = destination;

    // Update only the affected map feature.
    paintDistrict(dm);

    // Refresh constituency electorate totals.
    renderSeats();

    // Refresh district information.
    showDistrictInfo(dm);

    // Check whether unsaved changes remain.
    updateDirtyState();

    // Display the operation result.
    $("status").textContent =

        (reversed ? "Reversed: " : "Transferred: ") +

        dm + " · " +

        current + " → " + destination +

        (dirty ? " · Unsaved changes" : "");
}

async function start() {

    $("status").textContent = "Loading editor...";

    const [records, geojson] = await Promise.all([
        read(),
        readGeometry(state)
    ]);

    data = records;

    prepareEditorData(geojson);

    assignSeatColors();

    $("plan").textContent = state + " draft";

    document.querySelector(".tag").textContent =
        state + " · 2018 boundaries";

    initialiseEditorMap(geojson);
}

window.addEventListener("beforeunload", event => {

    if (!dirty) return;

    event.preventDefault();

    event.returnValue = "";
});

start().catch(err => {

    console.error(err);

    $("status").textContent =
        "Editor unavailable: " + err.message;
});


function showDistrictInfo(dm) {

    const district = districtById.get(dm);

    if (!district) return;

    const owner = seatByCode.get(
        owners[dm]
    );

    const info = $("selection-info");

    info.replaceChildren();

    info.append(

        node("strong", district.name),

        node("span", "DM: " + district.dm),

        node(
            "span",
            "Original: " + district.original
        ),

        node(
            "span",
            "Current: " +
            owner.code + " " + owner.name
        ),

        node(
            "span",
            "Electors: " +
            fmt(district.voters)
        )
    );
}


function connectEditorTransfers() {

    editorMap.on(
        "click",
        "district-fill",
        event => {

            const feature = event.features?.[0];

            if (!feature) return;

            const dm = feature.properties.dm;

            transferDistrict(dm);
        }
    );
}
