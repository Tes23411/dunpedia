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

function refreshSeatStructure() {
    rebuildSeatIndex();

    assignSeatColors();

    if (!seatByCode.has(target)) {
        target = proposedSeats[0].code;
    }

    transferHistory.clear();

    updateDirtyState();
    renderSeats();

    hovered = null;

    $("selection-info").textContent = "Hover over a polling district.";

    updateDirtyState();
}

async function renameSeat(code = target) {
    if (!draftReady || saving) return;

    const seat = seatByCode.get(code);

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

function hasGaps() {
    return Object.values(owners).includes(null);
}

const seatCode = n => "N." + String(n).padStart(2,"0");

function getNextSeatCode() {
    const used = new Set(proposedSeats.map(s=>s.code));
    for (let i=1; i<=99; i++) if (!used.has(seatCode(i))) return seatCode(i);
    return null;
}

function deleteCodes(codes) {
    if (!draftReady || saving || codes.length >= proposedSeats.length) return;
    const removed = new Set(codes);
    recordEdit();
    for (const dm of Object.keys(owners)) {
        if (removed.has(owners[dm])) owners[dm] = null;
    }
    proposedSeats = proposedSeats.filter(s=>!removed.has(s.code));
    refreshSeatStructure();
    $("status").textContent = "Deleted " + (codes.length===1 ? codes[0] : codes.length+" seats") + " · Undo to restore";
}

function resizeSeats(n) {
    const count = proposedSeats.length;
    $("seat-count").value = count;
    if (!draftReady || saving || n === count) return;
    if (!Number.isInteger(n) || n < 1 || n > 99) {
        $("status").textContent = "Enter a whole number from 1 to 99.";
        return;
    }
    // rebuildSeatIndex keeps two-digit codes in ascending order.
    if (n < count) return deleteCodes(proposedSeats.slice(n).map(s=>s.code));
    recordEdit();
    while (proposedSeats.length < n) {
        target = getNextSeatCode();
        proposedSeats.push({code:target, name:"New seat " + target.slice(2)});
    }
    $("seat-search").value = "";
    refreshSeatStructure();
    $("seats").querySelector('[aria-pressed="true"]')?.scrollIntoView({block:"nearest"});
    $("status").textContent = "Selected " + target + " · Click districts to assign them";
}

// Compute once per DM. Longitude is the tie-breaker for equally northern seats.
const northernPoint = new Map();
function indexNorth(geojson) {
    for (const f of geojson.features) {
        const bounds = geometryBounds({features:[f]});
        northernPoint.set(f.properties.dm,{lat:bounds.getNorth(),lon:bounds.getWest()});
    }
}

function remapCodes(mapping) {
    const codeFor = c => mapping.get(c) ?? c;
    if (proposedSeats.every(s=>s.code===codeFor(s.code))) return;
    recordEdit();
    proposedSeats = proposedSeats.map(s=>({...s,code:codeFor(s.code)}));
    for (const dm of Object.keys(owners)) owners[dm] = codeFor(owners[dm]);
    target = codeFor(target);
    $("seat-search").value = "";
    refreshSeatStructure();
    $("status").textContent = "Renumbered · Selected " + target;
}

function renumberNorth() {
    if (!draftReady || saving) return;
    const rank = new Map(proposedSeats.map(s=>[s.code,{code:s.code,lat:-Infinity,lon:Infinity}]));
    for (const [dm,code] of Object.entries(owners)) {
        if (code === null) continue;
        const r = rank.get(code), point = northernPoint.get(dm);
        r.lat = Math.max(r.lat,point.lat);
        r.lon = Math.min(r.lon,point.lon);
    }
    const sorted = [...rank.values()].sort((a,b)=>
        b.lat-a.lat || a.lon-b.lon || a.code.localeCompare(b.code));
    remapCodes(new Map(sorted.map((s,i)=>[s.code,seatCode(i+1)])));
}

function editCode(code) {
    if (!draftReady || saving) return;
    const value = prompt("New seat number (1–99). An occupied number swaps the two codes.",code.slice(2));
    if (value === null) return;
    if (!/^(?:0?[1-9]|[1-9][0-9])$/.test(value.trim())) {
        $("status").textContent = "Enter a seat number from 1 to 99.";
        return;
    }
    const next = seatCode(Number(value));
    remapCodes(new Map([[code,next],[next,code]]));
}

function renderDunInfo() {
    const panel = $("dun-info"), warning = $("unassigned");
    const districts = data.districts.filter(d=>owners[d.dm]===target);
    const loose = data.districts.filter(d=>owners[d.dm]===null);
    const total = list => list.reduce((sum,d)=>sum+d.voters,0);
    warning.hidden = !loose.length;
    warning.replaceChildren();
    if (loose.length) {
        warning.append(node("strong",loose.length+" unassigned DMs · "+fmt(total(loose))+" electors"));
        warning.append(node("div","Assign amber DMs before saving. Click a name below to assign it here."));
        const list = node("div","");
        for (const d of loose) {
            const button = node("button",d.dm+" · "+d.name);
            button.onclick = () => {
                if (document.body.dataset.inspect==="true") {
                    $("status").textContent = "Switch to Edit to assign a DM.";
                    return;
                }
                transferDistrict(d.dm);
            };
            list.append(button);
        }
        warning.append(list);
    }
    panel.replaceChildren(node("strong",target+" · "+seatByCode.get(target).name),
        node("div",fmt(total(districts))+" mapped electors · "+districts.length+" DMs"));
    if (!districts.length) {
        panel.append(node("small","Select districts on the map to populate this seat."));
        return;
    }
    const original = new Set(districts.map(d=>d.original));
    const complete = original.size===1 && data.districts.every(d=>!original.has(d.original)||owners[d.dm]===target);
    if (!complete) panel.append(node("p","Draft ethnicity unavailable. Only original DUN rolls have ethnicity data."));
    function showRoll(code) {
        const seat = data.seats.find(s=>s.code===code);
        const roll = seat?.rolls?.find(r=>r.year===2026);
        const box = node("div","");
        box.append(node("small","2026 roll · "+code+" "+seat.name+" · includes estimates"));
        if (!roll?.total || roll.eth?.length!==4 || !roll.eth.every(Number.isFinite)) {
            box.append(node("div","Breakdown unavailable."));
            return box;
        }
        const table = node("table","");
        const row = (items,tag) => {
            const tr = node("tr","");
            for (const item of items) tr.append(node(tag,item));
            table.append(tr);
        };
        row(["Ethnicity","Electors","Share"],"th");
        ["Malay","Chinese","Indian","Other"].forEach((name,i)=>
            row([name,fmt(roll.eth[i]),(100*roll.eth[i]/roll.total).toFixed(1)+"%"],"td"));
        row(["Roll total",fmt(roll.total),"100%"],"th");
        box.append(table);
        return box;
    }
    if (complete) panel.append(showRoll(districts[0].original));
    else {
        const details = node("details","");
        details.append(node("summary","Original DUN rolls ("+original.size+")"));
        for (const code of [...original].sort()) details.append(showRoll(code));
        panel.append(details);
    }
}
