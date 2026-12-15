let saving = false;
let draftConflict = false;
let draftReady = false;

function refreshDraftControls() {
    $("save").disabled = !draftReady || saving || draftConflict || !dirty;
    $("reset").disabled = !draftReady || saving;
    $("save").textContent = saving ? "Saving..." : "Save draft";

    $("add-seat").disabled =
        !draftReady ||
        saving ||
        !getNextSeatCode();

    $("remove-seat").disabled =
        !draftReady ||
        saving ||
        proposedSeats.length <= 1;

    $("rename-seat").disabled =
        !draftReady || saving;
}

function connectDraftControls() {

    $("save").onclick = saveDraft;

    $("reset").onclick = resetDraft;

    $("add-seat").onclick = createSeat;

    $("remove-seat").onclick = dissolveSeat;

    $("rename-seat").onclick = renameSeat;

    draftReady = true;

    refreshDraftControls();

    console.log("Draft controls initialized");
}

async function saveDraft() {
    if (!draftReady || saving || draftConflict || !dirty) return;

    const snapshot = { ...owners };
    const seatsSnapshot = copySeats(proposedSeats);
    const savedRevision = revision;
    saving = true;
    refreshDraftControls();
    $("status").textContent = "Saving draft...";

    try {
        const res = await fetch("api/save.php", {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "X-DUNpedia": "practice"
            },
            body: JSON.stringify({
                region: state,
                owners: snapshot,
                seats: seatsSnapshot,
                revision: savedRevision
            })
        });

        if (res.status === 409) {
            draftConflict = true;
            throw Error("Draft changed elsewhere. Reload to get the latest saved version; unsaved edits will be lost.");
        }

        const result = await res.json();
        if (!res.ok) throw Error(result.error || "Save failed: " + res.status);
        if (result.revision !== savedRevision + 1) {
            throw Error("Unexpected revision. Verify the saved draft before retrying.");
        }

        revision = result.revision;
        initialOwners = { ...snapshot };
        initialSeats = copySeats(seatsSnapshot);
        transferHistory.clear();
        updateDirtyState();
        $("status").textContent = "Saved revision " + revision;

    } catch (err) {
        console.error(err);
        $("status").textContent = err.message;
    } finally {
        saving = false;
        refreshDraftControls();
    }
}

function resetDraft() {
    if (!draftReady || saving) return;

    owners = getBaselineOwners();
    proposedSeats = copySeats(data.seats);
        rebuildSeatIndex();
        assignSeatColors();
        if (!seatByCode.has(target)) {
            target = proposedSeats[0].code;
        }
    transferHistory.clear();

    for (const d of data.districts) {
        paintDistrict(d.dm);
    }

    updateTargetHighlight();
    renderSeats();
    hovered = null;
    $("selection-info").textContent = "Hover over a polling district.";
    updateDirtyState();
    $("status").textContent = dirty
        ? "Original boundaries restored locally. Save draft to keep the reset."
        : "Original boundaries restored. No unsaved changes.";
    if (draftConflict) {
        $("status").textContent += " Reload required before saving.";
    }
}
