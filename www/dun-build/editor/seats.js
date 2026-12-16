function copySeats(seats) {
    return seats.map((s) => ({
        code: s.code,
        name: s.name,
    }));
}

function validSeatName(name) {
    return (
        typeof name === "string" &&
        name.trim().length > 0 &&
        [...name].length <= 120 &&
        !/[\x00-\x1F\x7F]/.test(name)
    );
}

function rebuildSeatIndex() {
    if (!Array.isArray(proposedSeats) || proposedSeats.length < 1 || proposedSeats.length > 99) {
        throw Error("Invalid constituency count");
    }

    const seen = new Set();

    for (const s of proposedSeats) {
        if (
            typeof s?.code !== "string" ||
            !/^N\.(0[1-9]|[1-9][0-9])$/.test(s.code) ||
            !validSeatName(s.name) ||
            seen.has(s.code)
        ) {
            throw Error("Invalid proposed constituency");
        }

        seen.add(s.code);
    }

    proposedSeats.sort((a, b) => a.code.localeCompare(b.code));

    seatByCode.clear();

    for (const s of proposedSeats) {
        seatByCode.set(s.code, s);
    }
}

function getNextSeatCode() {
    const used = new Set([...data.seats.map((s) => s.code), ...proposedSeats.map((s) => s.code)]);

    for (let i = 1; i <= 99; i++) {
        const code = "N." + String(i).padStart(2, "0");

        if (!used.has(code)) {
            return code;
        }
    }

    return null;
}

function refreshSeatStructure() {
    rebuildSeatIndex();

    assignSeatColors();

    for (const d of data.districts) {
        paintDistrict(d.dm);
    }

    if (!seatByCode.has(target)) {
        target = proposedSeats[0].code;
    }

    transferHistory.clear();

    updateTargetHighlight();

    updateDirtyState();
    renderSeats();

    hovered = null;

    $("selection-info").textContent = "Hover over a polling district.";

    updateDirtyState();
}

async function createSeat() {
    if (!draftReady || saving) return;

    const code = getNextSeatCode();

    if (!code) {
        $("status").textContent = "Maximum constituency count reached.";

        return;
    }

    const input = await openSeatDialog({
        title: "Create " + code,
        description: "Starts with no polling districts.",
        value: "New constituency",
        confirmText: "Create",
    });
    if (input === null || !draftReady || saving) return;

    const name = input.trim();

    if (!validSeatName(name)) {
        $("status").textContent = "Invalid constituency name.";

        return;
    }

    recordEdit();
    proposedSeats.push({
        code: code,
        name: name,
    });

    target = code;

    refreshSeatStructure();

    $("status").textContent = code + " " + name + " created · Unsaved changes";
}

async function dissolveSeat() {
    if (!draftReady || saving) return;

    if (proposedSeats.length <= 1) {
        $("status").textContent = "At least one constituency must remain.";

        return;
    }

    const removed = seatByCode.get(target);

    if (!removed) return;

    const districts = data.districts.filter((d) => owners[d.dm] === removed.code);

    let destination = proposedSeats.find((s) => s.code !== removed.code).code;

    if (districts.length > 0) {
        const input = await openSeatDialog({
            title: "Dissolve " + removed.code,
            description: districts.length + " polling districts will move to the chosen seat.",
            options: proposedSeats.filter((s) => s.code !== removed.code),
            confirmText: "Dissolve",
        });
        if (input === null || !draftReady || saving) return;

        destination = input.trim().toUpperCase();

        if (destination === removed.code || !seatByCode.has(destination)) {
            $("status").textContent = "Invalid destination constituency.";

            return;
        }
    }

    recordEdit();
    for (const d of districts) {
        owners[d.dm] = destination;
    }

    proposedSeats = proposedSeats.filter((s) => s.code !== removed.code);

    target = destination;

    refreshSeatStructure();

    $("status").textContent =
        removed.code + " dissolved · " + districts.length + " districts reassigned";
}

async function renameSeat() {
    if (!draftReady || saving) return;

    const seat = seatByCode.get(target);

    if (!seat) return;

    const input = await openSeatDialog({
        title: "Rename " + seat.code,
        value: seat.name,
        confirmText: "Rename",
    });
    if (input === null || !draftReady || saving) return;

    const name = input.trim();

    if (!validSeatName(name)) {
        $("status").textContent = "Invalid constituency name.";

        return;
    }

    if (name === seat.name) return;

    recordEdit();
    seat.name = name;

    refreshSeatStructure();

    $("status").textContent = seat.code + " renamed to " + name;
}
