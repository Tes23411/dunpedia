let saving = false,
    draftConflict = false,
    draftReady = false;
function refreshDraftControls() {
    $("save").disabled = !draftReady || saving || draftConflict || (!dirty && activePlanId !== null);
    $("reset").disabled = !draftReady || saving;
    $("add-seat").disabled = !draftReady || saving || !getNextSeatCode();
    $("remove-seat").disabled = !draftReady || saving || proposedSeats.length <= 1;
    $("subtract-seat").disabled = $("remove-seat").disabled;
    $("north").disabled = $("seat-count").disabled = !draftReady || saving;
    $("share-plan").disabled = !draftReady || saving;
    $("save-copy").disabled = !draftReady || saving;
    if (owners && hasGaps()) {
        for (const id of ["save","save-copy","share-plan"]) $(id).disabled = true;
    }
    updateHistoryButtons();
    updateDraftIndicator();
}
function connectDraftControls() {
    $("save").onclick = () => saveDraft();
    $("save-copy").onclick = () => saveDraft(true);
    $("reset").onclick = resetDraft;
    $("add-seat").onclick = () => resizeSeats(proposedSeats.length + 1);
    $("subtract-seat").onclick = () => resizeSeats(proposedSeats.length - 1);
    $("remove-seat").onclick = () => deleteCodes([target]);
    $("north").onclick = renumberNorth;
    const field = $("seat-count");
    field.onclick = () => field.select();
    field.onchange = () => resizeSeats(field.valueAsNumber);
    field.onkeydown = e => {
        if (e.key === "Escape") field.value = proposedSeats.length;
        if (e.key === "Enter" || e.key === "Escape") field.blur();
    };
    draftReady = true;
    refreshDraftControls();
}
async function saveDraft(copy = false) {
    if (hasGaps()) return;
    if (!draftReady || saving || (!copy && (draftConflict || (!dirty && activePlanId !== null)))) return;
    saving = true;
    refreshDraftControls();
    try {
        await getSession();
        if (!accountSession.user) {
            retainForAuth();
            return;
        }
        const snapshot = { ...owners },
            seatsSnapshot = copySeats(proposedSeats),
            id = copy ? null : activePlanId;
        let name = activePlanName || state + " draft";
        if (id === null) {
            name = await openSeatDialog({
                title: "Save new plan",
                description: "Choose a name for your independent saved map.",
                value: copy ? name + " copy" : name,
                confirmText: "Save plan",
            });
            if (name === null) return;
        }
        $("status").textContent = "Saving plan…";
        const result = await apiRequest("save.php", {
            planId: id,
            region: state,
            name,
            owners: snapshot,
            seats: seatsSnapshot,
            revision: id === null ? 0 : revision,
        });
        activePlanId = result.planId;
        activePlanName = result.name;
        revision = result.revision;
        draftConflict = false;
        initialOwners = snapshot;
        initialSeats = copySeats(seatsSnapshot);
        transferHistory.clear();
        updateDirtyState();
        $("plan").textContent = activePlanName;
        try {
            sessionStorage.removeItem(pendingKey);
        } catch (e) {
            console.warn(e);
        }
        history.replaceState(null, "", pageUrl("editor.html", { state, plan: activePlanId }));
        $("status").textContent = "Saved revision " + revision;
    } catch (e) {
        if (e.status === 409) draftConflict = true;
        console.error(e);
        $("status").textContent = e.message;
    } finally {
        saving = false;
        refreshDraftControls();
    }
}
function resetDraft() {
    if (!draftReady || saving) return;
    if (!confirm("Restore published constituency names and assignments? Save afterward to persist."))
        return;
    recordEdit();
    owners = getBaselineOwners();
    proposedSeats = copySeats(data.seats);
    refreshSeatStructure();
    $("status").textContent = "Published boundaries restored locally.";
}
