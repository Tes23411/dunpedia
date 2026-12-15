let accountSession = null;
async function apiRequest(path, payload) {
    const options = { credentials: "same-origin", cache: "no-store" };
    if (payload !== undefined) {
        if (!accountSession) await getSession();
        options.method = "POST";
        options.headers = {
            "Content-Type": "application/json",
            "X-CSRF-Token": accountSession.csrf,
        };
        options.body = JSON.stringify(payload);
    }
    const response = await fetch("api/" + path, options);
    let body;
    try {
        body = await response.json();
    } catch (e) {
        throw Object.assign(Error("Invalid API response (" + response.status + ")"), {
            status: response.status,
        });
    }
    if (!response.ok)
        throw Object.assign(Error(body.error || "Request failed"), { status: response.status });
    return body;
}
async function getSession() {
    accountSession = await apiRequest("session.php");
    return accountSession;
}
async function sessionAction(action, payload = {}) {
    accountSession = await apiRequest("session.php?action=" + encodeURIComponent(action), payload);
    return accountSession;
}
function planApi(action, payload, params = {}) {
    return apiRequest(pageUrl("plans.php", { action, ...params }), payload);
}
function el(tag, text = "", className = "") {
    const n = document.createElement(tag);
    n.textContent = text;
    if (className) n.className = className;
    return n;
}
function actionButton(label, handler, kind = "") {
    const b = el("button", label, "ui-button " + kind);
    b.type = "button";
    b.onclick = async () => {
        b.disabled = true;
        try {
            await handler();
        } catch (e) {
            showWorkspaceError(e);
        } finally {
            b.disabled = false;
        }
    };
    return b;
}
function showWorkspaceError(e) {
    const status = document.getElementById("workspace-status") || document.getElementById("status");
    if (status) status.textContent = e.message;
    else console.error(e);
}
