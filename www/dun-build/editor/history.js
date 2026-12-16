// Bounded to the current tab. Saved revisions remain the dirty-state baseline.
const undoStack = [],
    redoStack = [];
function snapshotEdit() {
    return {
        seats: copySeats(proposedSeats),
        assignments: { ...owners },
        target,
        transfers: new Map(transferHistory),
    };
}
function recordEdit() {
    undoStack.push(snapshotEdit());
    if (undoStack.length > 50) undoStack.shift();
    redoStack.length = 0;
    updateHistoryButtons();
}
function updateHistoryButtons() {
    $("undo").disabled = !draftReady || saving || !undoStack.length;
    $("redo").disabled = !draftReady || saving || !redoStack.length;
}
function restoreEdit(redo = false) {
    const from = redo ? redoStack : undoStack;
    if (!draftReady || saving || !from.length) return;
    (redo ? undoStack : redoStack).push(snapshotEdit());
    const previous = from.pop();
    owners = previous.assignments;
    proposedSeats = previous.seats;
    target = previous.target;
    refreshSeatStructure();
    transferHistory = previous.transfers;
    updateHistoryButtons();
    $("status").textContent = (redo ? "Redone" : "Undone") + " · " + seatByCode.get(target).name;
}
function connectMapTools(geojson) {
    const bounds = geometryBounds(geojson);
    connectModes();
    function fit(selection = false) {
        let area = bounds;
        if (selection) {
            const features = geojson.features.filter((f) => owners[f.properties.dm] === target);
            if (!features.length) {
                $("status").textContent = "Assign a district to this seat before zooming to it.";
                return;
            }
            area = geometryBounds({ features });
        }
        const wide = innerWidth > 980;
        const side = wide ? $("tools-panel").offsetWidth + 36 : 18;
        const short = $("map").clientHeight < 300;
        editorMap.fitBounds(area, {
            padding: {
                left: side,
                right: side,
                top: short ? 54 : wide ? 78 : 100,
                bottom: short ? 50 : 110,
            },
            duration: 0,
            maxZoom: 14,
        });
    }
    for (const [id, action] of [
        ["undo", () => restoreEdit()],
        ["redo", () => restoreEdit(true)],
        ["fit", () => fit()],
        ["target", () => fit(true)],
    ]) {
        const button = $(id);
        button.append(icon(id));
        button.onclick = action;
        button.disabled = false;
    }
    updateHistoryButtons();
    document.addEventListener("keydown", (event) => {
        if (document.querySelector("dialog[open]")) return;
        if (event.key === "Escape" && document.body.dataset.panel) setMobilePanel("");
        if (event.target.closest("input,textarea,select,[contenteditable]")) return;
        const key = event.key.toLowerCase();
        if (!(event.ctrlKey || event.metaKey) || !["z", "y"].includes(key)) return;
        event.preventDefault();
        restoreEdit(key === "y" || event.shiftKey);
    });
    fit();
    if (editorParams.has("seat") && target === editorParams.get("seat")) fit(true);
}
function updateMapLabel() {
    document.querySelector(".tag").textContent =
        document.body.dataset.inspect === "true"
            ? "Inspect · Click a district for details"
            : $("destination").textContent;
}
function connectModes() {
    const modes = document.querySelector(".mode-switch");
    const mobile = matchMedia("(max-width:980px)");
    function positionModes() {
        if (mobile.matches) document.querySelector(".mobile-panel-controls").prepend(modes);
        else $("destination").before(modes);
    }
    positionModes();
    mobile.addEventListener("change", positionModes);
    const help = $("mode-help");
    const editHelp = help.textContent;
    function setMode(inspect) {
        document.body.dataset.inspect = String(inspect);
        $("inspect-mode").setAttribute("aria-pressed", String(inspect));
        $("edit-mode").setAttribute("aria-pressed", String(!inspect));
        help.textContent = inspect
            ? "Click any district to see its current seat and electorate without moving it."
            : editHelp;
        $("status").textContent = inspect
            ? "Inspect mode · District assignments locked on the map"
            : "Edit mode · Click a district to transfer it";
        if (mobile.matches) setMobilePanel("");
        updateMapLabel();
    }
    $("inspect-mode").onclick = () => setMode(true);
    $("edit-mode").onclick = () => setMode(false);
}
