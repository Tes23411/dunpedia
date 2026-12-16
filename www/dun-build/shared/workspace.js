const content = $("workspace-content"),
    page = document.body.dataset.page;
const params = new URLSearchParams(location.search);
function card(title, description) {
    const c = el("section", "", "workspace-card");
    c.append(el("h3", title), el("p", description, "muted"));
    return c;
}
function linkButton(label, url, kind = "") {
    const a = wikiLink(label, url);
    a.className = "ui-button " + kind;
    return a;
}
let formFieldCounter = 0;
function field(form, label, name, type = "text", value = "", required = true) {
    const id = "field-" + name + "-" + ++formFieldCounter;
    const l = el("label", label);
    l.htmlFor = id;
    const i = el("input");
    i.id = id;
    i.name = name;
    i.type = type;
    i.value = value;
    i.required = required;
    i.className = "ui-input";
    const autocomplete = {
        email: "email",
        username: "username",
        currentPassword: "current-password",
    }[name];
    if (autocomplete) i.autocomplete = autocomplete;
    form.append(l, i);
    return i;
}
function selectField(form, label, name, options, value) {
    const l = el("label", label),
        i = el("select");
    i.id = "field-" + name + "-" + ++formFieldCounter;
    l.htmlFor = i.id;
    i.name = name;
    i.className = "ui-input";
    for (const [v, t] of options) i.add(new Option(t, v));
    i.value = value;
    form.append(l, i);
    return i;
}
function createForm(parent, label, submit) {
    const f = el("form", "", "workspace-form");
    const b = el("button", label, "ui-button primary");
    b.type = "submit";
    f.onsubmit = async (e) => {
        e.preventDefault();
        b.disabled = true;
        $("workspace-status").textContent = "";
        try {
            await submit(Object.fromEntries(new FormData(f)));
        } catch (e) {
            showWorkspaceError(e);
        } finally {
            b.disabled = false;
        }
    };
    parent.append(f);
    return { f, b, finish: () => f.append(b) };
}
function table(headers, rows) {
    const w = el("div", "", "scroll-table"),
        t = el("table");
    const tr = t.createTHead().insertRow();
    for (const h of headers) tr.append(el("th", h));
    const body = t.createTBody();
    for (const r of rows) {
        const row = body.insertRow();
        for (const v of r) {
            const c = row.insertCell();
            if (v instanceof Node) c.append(v);
            else c.textContent = v ?? "—";
        }
    }
    w.append(t);
    return w;
}
function badge(text, tone = "neutral") {
    return el("span", text, "badge " + tone);
}
function actions(...items) {
    const a = el("div", "", "workspace-actions");
    a.append(...items);
    return a;
}
function promptName(label, value = "") {
    // Styled dialog instead of the browser's native prompt(), so it matches the editor dialogs.
    return new Promise((resolve) => {
        const dialog = el("dialog", "", "ui-dialog");
        const form = el("form");
        const heading = el("h2", label);
        const input = el("input", "", "ui-input");
        input.value = value;
        input.required = true;
        input.setAttribute("aria-label", label);
        const cancel = el("button", "Cancel", "ui-button");
        cancel.type = "button";
        const ok = el("button", "Confirm", "ui-button primary");
        ok.type = "submit";
        const row = el("div", "", "dialog-actions");
        row.append(cancel, ok);
        form.append(heading, input, row);
        dialog.append(form);
        document.body.append(dialog);
        let result = null;
        cancel.onclick = () => dialog.close();
        form.onsubmit = (e) => {
            e.preventDefault();
            const text = input.value.trim();
            if (!text) return input.focus();
            result = text;
            dialog.close();
        };
        dialog.onclose = () => {
            dialog.remove();
            resolve(result);
        };
        dialog.showModal();
        input.select();
    });
}
function editorUrl(p, extra = {}) {
    return pageUrl("editor.html", { state: p.region, plan: p.plan_id, ...extra });
}
function resumeUrl() {
    return pageUrl("editor.html", { state: params.get("state") || "Melaka", resume: 1 });
}
function requireAccount() {
    if (accountSession?.user) return true;
    content.replaceChildren(
        el("p", "Sign in to manage saved plans, or start a temporary map in this browser."),
        linkButton("Start a temporary map", pageUrl("editor.html", { state })),
        linkButton("Sign in", pageUrl("account.html", { state }), "primary"),
    );
    return false;
}
function account() {
    content.replaceChildren();
    const user = accountSession.user;
    if (!user) {
        const grid = el("div", "", "workspace-grid");
        for (const type of ["login", "register"]) {
            const c = card(
                type === "login" ? "Sign in" : "Register",
                "Your draft remains in the current browser tab.",
            );
            const { f, finish } = createForm(
                c,
                type === "login" ? "Sign in" : "Create account",
                async (b) => {
                    await sessionAction(type, b);
                    location.href = params.get("return") === "editor" ? resumeUrl() : "workspace.html";
                },
            );
            if (type === "register") field(f, "Username", "username");
            field(f, "Email", "email", "email");
            const pw = field(f, "Password", "password", "password");
            pw.autocomplete = type === "login" ? "current-password" : "new-password";
            if (type === "register") {
                pw.minLength = 12;
                pw.placeholder = "At least 12 characters";
            }
            finish();
            grid.append(c);
        }
        const tabs = el("div", "", "auth-tabs");
        const cards = [...grid.children];
        function choose(index) {
            cards.forEach((card, i) => {
                card.hidden = i !== index;
                tabs.children[i].setAttribute("aria-pressed", String(i === index));
            });
            $("workspace-status").textContent = "";
        }
        for (const [i, label] of ["Sign in", "Register"].entries()) {
            const button = el("button", label);
            button.type = "button";
            button.onclick = () => choose(i);
            tabs.append(button);
        }
        choose(params.get("mode") === "register" ? 1 : 0);
        content.append(tabs, grid);
        return;
    }
    const c = card(user.username, user.role + " · " + user.email);
    c.classList.add("form-card");
    const { f, finish } = createForm(c, "Update profile", async (b) => {
        await sessionAction("profile", b);
        account();
        $("workspace-status").textContent = "Profile updated.";
    });
    field(f, "Username", "username", "text", user.username);
    field(f, "Email", "email", "email", user.email);
    field(f, "Current password", "currentPassword", "password");
    field(f, "New password (optional)", "password", "password", "", false);
    finish();
    if (params.get("return") === "editor")
        c.append(linkButton("Resume temporary draft", resumeUrl(), "primary"));
    c.append(
        actions(
            linkButton("My Maps", "workspace.html"),
            actionButton("Sign out", async () => {
                await sessionAction("logout");
                location.href = "home.html";
            }),
        ),
    );
    if (user.role !== "admin")
        c.append(
            actionButton(
                "Delete account and all owned plans",
                async () => {
                    if (!confirm("Permanently delete this account and all its plans?")) return;
                    const currentPassword = f.elements.currentPassword.value;
                    if (!currentPassword)
                        throw Error("Enter your current password in the profile form first.");
                    await sessionAction("delete", { currentPassword });
                    location.href = "home.html";
                },
                "danger",
            ),
        );
    if (user.role === "admin") c.append(linkButton("Admin dashboard", "admin.html"));
    content.append(c);
}
async function dashboard() {
    if (!requireAccount()) return;
    content.replaceChildren();
    const c = card("Create a plan", "Start from published 2018 boundaries.");
    c.classList.add("form-card");
    const { f, finish } = createForm(c, "Create and open", async (b) => {
        const p = await planApi("create", b);
        location.href = editorUrl({ region: b.region, plan_id: p.planId });
    });
    field(f, "Plan name", "name");
    selectField(
        f,
        "State",
        "region",
        [
            ["Melaka", "Melaka"],
            ["Johor", "Johor"],
        ],
        state,
    );
    finish();
    const create = document.createElement("details");
    create.className = "new-plan";
    create.append(el("summary", "Create a plan"), c);
    content.append(create);
    const data = await planApi("list");
    create.open = data.plans.length === 0;
    content.append(el("h2", "Saved maps"));
    const search = el("input");
    search.type = "search";
    search.placeholder = "Search saved maps";
    search.className = "ui-input";
    search.setAttribute("aria-label", "Search saved maps");
    const savedToolbar = el("div", "", "workspace-toolbar");
    savedToolbar.append(search);
    content.append(savedToolbar);
    const grid = el("div", "", "workspace-grid");
    content.append(grid);
    const render = () => {
        grid.replaceChildren();
        for (const p of data.plans.filter((p) =>
            (p.name + " " + p.region).toLowerCase().includes(search.value.toLowerCase()),
        )) {
            const c = card(
                p.name,
                p.region +
                    " · " +
                    p.seats +
                    " seats · Revision " +
                    p.revision +
                    (p.visibility
                        ? " · " +
                          (p.visibility === "public" ? "Public" : "Unlisted link") +
                          (p.moderation_status === "hidden" ? " (hidden by an administrator)" : "")
                        : " · Private"),
            );
            const reload = async () => dashboard();
            c.append(
                actions(
                    linkButton("Open", editorUrl(p), "primary"),
                    actionButton("Rename", async () => {
                        const name = await promptName("Plan name", p.name);
                        if (name) {
                            await planApi("rename", { planId: +p.plan_id, name });
                            await reload();
                        }
                    }),
                    actionButton("Duplicate", async () => {
                        const name = await promptName("Copy name", p.name + " copy");
                        if (name) {
                            await planApi("duplicate", { planId: +p.plan_id, name });
                            await reload();
                        }
                    }),
                    actionButton(
                        "Delete",
                        async () => {
                            if (confirm("Delete " + p.name + " and its scenarios?")) {
                                await planApi("delete", { planId: +p.plan_id });
                                await reload();
                            }
                        },
                        "danger",
                    ),
                ),
            );
            c.append(
                actions(
                    actionButton(p.visibility ? "Edit publication" : "Publish / share", async () =>
                        publicationForm(c, p),
                    ),
                    ...(p.share_token && p.moderation_status === "visible"
                        ? [
                              linkButton(
                                  "Share link",
                                  pageUrl("editor.html", {
                                      state: p.region,
                                      public: p.share_token,
                                  }),
                              ),
                              actionButton("Copy link", async () => {
                                  const url = new URL(
                                      pageUrl("editor.html", {
                                          state: p.region,
                                          public: p.share_token,
                                      }),
                                      location.href,
                                  ).href;
                                  try {
                                      await navigator.clipboard.writeText(url);
                                  } catch (e) {
                                      prompt("Copy this link", url);
                                  }
                              }),
                              actionButton("Unpublish", async () => {
                                  if (confirm("Remove public access?")) {
                                      await planApi("unpublish", { planId: +p.plan_id });
                                      await reload();
                                  }
                              }),
                          ]
                        : []),
                    actionButton("Simulations", async () => scenarioPanel(c, p)),
                ),
            );
            grid.append(c);
        }
        if (!grid.childElementCount) grid.append(el("p", "No saved maps match."));
    };
    search.oninput = render;
    render();
}
function publicationForm(c, p) {
    c.querySelector(".inline-form")?.remove();
    const box = el("div", "", "inline-form");
    const { f, finish } = createForm(box, "Save publication", async (b) => {
        await planApi("publish", { ...b, planId: +p.plan_id });
        await dashboard();
    });
    field(f, "Title", "title", "text", p.title || p.name);
    field(f, "Description", "description", "text", p.description || "", false);
    selectField(
        f,
        "Visibility",
        "visibility",
        [
            ["public", "Public gallery"],
            ["unlisted", "Anyone with secret link"],
        ],
        p.visibility || "public",
    );
    finish();
    box.append(
        el("p", "Published maps show the latest saved plan revision. Copies are independent.", "muted"),
    );
    box.append(actionButton("Close", () => box.remove()));
    c.append(box);
    box.scrollIntoView({ block: "nearest" });
}
async function scenarioPanel(c, p) {
    c.querySelector(".scenario-panel")?.remove();
    const box = el("div", "", "scenario-panel");
    box.append(el("h3", "Saved simulations"));
    const { scenarios } = await planApi("scenarios", undefined, { id: p.plan_id });
    const source = await apiRequest(pageUrl("simulation.php", { state: p.region, year: 2018 }));
    function form(existing) {
        box.querySelector(".inline-form")?.remove();
        const wrapper = el("div", "", "inline-form");
        const { f, finish } = createForm(
            wrapper,
            existing ? "Update scenario" : "Save scenario",
            async (b) => {
                await planApi("scenario-save", {
                    planId: +p.plan_id,
                    ...(existing ? { scenarioId: +existing.scenario_id } : {}),
                    name: b.name,
                    year: +b.year,
                    mode: b.mode,
                });
                await scenarioPanel(c, p);
            },
        );
        field(f, "Scenario name", "name", "text", existing?.name || "");
        selectField(
            f,
            "Election year",
            "year",
            source.years.map((y) => [String(y), String(y)]),
            String(existing?.election_year || source.years[0] || ""),
        );
        selectField(
            f,
            "Aggregation",
            "mode",
            [
                ["party", "Party"],
                ["coalition", "Coalition"],
                ["ballot", "Ballot"],
            ],
            existing?.aggregation_mode || "party",
        );
        finish();
        box.append(wrapper);
    }
    for (const s of scenarios) {
        box.append(
            el(
                "p",
                s.name +
                    " · " +
                    s.election_year +
                    " · " +
                    s.aggregation_mode +
                    (+s.plan_revision !== +p.revision
                        ? " · Plan changed; rerun uses current boundaries"
                        : ""),
            ),
            actions(
                linkButton(
                    "Run",
                    editorUrl(p, {
                        year: s.election_year,
                        mode: s.aggregation_mode,
                        view: "election",
                    }),
                ),
                actionButton("Edit", () => form(s)),
                actionButton(
                    "Delete",
                    async () => {
                        if (confirm("Delete scenario?")) {
                            await planApi("scenario-delete", {
                                planId: +p.plan_id,
                                scenarioId: +s.scenario_id,
                            });
                            await scenarioPanel(c, p);
                        }
                    },
                    "danger",
                ),
            ),
        );
    }
    box.append(actionButton("New scenario", () => form(null)));
    box.append(actionButton("Close", () => box.remove()));
    c.append(box);
    box.scrollIntoView({ block: "nearest" });
}
async function gallery() {
    content.replaceChildren();
    const { plans } = await planApi("gallery");
    const toolbar = el("div", "", "workspace-toolbar"),
        search = el("input"),
        filter = el("select");
    search.type = "search";
    search.placeholder = "Search maps or authors";
    search.className = "ui-input";
    search.setAttribute("aria-label", "Search maps or authors");
    filter.className = "ui-input";
    filter.setAttribute("aria-label", "Filter by state");
    for (const [v, t] of [
        ["All", "All states"],
        ["Melaka", "Melaka"],
        ["Johor", "Johor"],
    ])
        filter.add(new Option(t, v));
    toolbar.append(search, filter);
    content.append(toolbar);
    const grid = el("div", "", "workspace-grid");
    content.append(grid);
    function render() {
        grid.replaceChildren();
        for (const p of plans.filter(
            (p) =>
                (filter.value === "All" || filter.value === p.region) &&
                (p.title + " " + p.username + " " + p.description)
                    .toLowerCase()
                    .includes(search.value.toLowerCase()),
        )) {
            const c = card(p.title, p.seats + " seats · " + p.username + " · Revision " + p.revision);
            c.classList.add("gallery-card");
            c.dataset.region = p.region;
            if (p.description) c.append(el("p", p.description));
            c.append(
                actions(
                    linkButton(
                        "Open as draft",
                        pageUrl("editor.html", { state: p.region, public: p.share_token }),
                        "primary",
                    ),
                    ...(accountSession?.user
                        ? [
                              actionButton("Duplicate to My Maps", async () => {
                                  const name = await promptName("Copy name", p.title + " copy");
                                  if (name) {
                                      await planApi("duplicate", { token: p.share_token, name });
                                      location.href = "workspace.html";
                                  }
                              }),
                          ]
                        : []),
                ),
            );
            grid.append(c);
        }
        if (!grid.childElementCount) {
            const empty = el(
                "p",
                plans.length ? "No maps match these filters. " : "No maps have been published yet. ",
            );
            empty.append(
                plans.length
                    ? actionButton("Clear filters", () => {
                          search.value = "";
                          filter.value = "All";
                          render();
                      })
                    : linkButton("Open map editor", pageUrl("editor.html", { state })),
            );
            grid.append(empty);
        }
    }
    search.oninput = filter.onchange = render;
    render();
}
async function admin() {
    if (!requireAccount()) return;
    if (accountSession.user.role !== "admin") {
        content.replaceChildren(el("p", "Administrator access required."));
        return;
    }
    const d = await apiRequest("admin.php");
    content.replaceChildren();
    const search = el("input");
    search.className = "ui-input";
    search.placeholder = "Search users or maps";
    search.setAttribute("aria-label", "Search users or maps");
    const adminToolbar = el("div", "", "workspace-toolbar");
    adminToolbar.append(search);
    content.append(adminToolbar);
    const view = el("div");
    content.append(view);
    function render() {
        const q = search.value.toLowerCase();
        view.replaceChildren(
            el("h2", "User management"),
            table(
                ["Username", "Email", "Role", "Status", "Action"],
                d.users
                    .filter((u) => (u.username + " " + u.email).toLowerCase().includes(q))
                    .map((u) => [
                        u.username,
                        u.email,
                        u.role,
                        badge(u.account_status, u.account_status === "active" ? "ok" : "warn"),
                        u.role === "admin"
                            ? "—"
                            : actionButton(
                                  u.account_status === "active" ? "Suspend" : "Restore",
                                  async () => {
                                      const reason = await promptName("Reason for this action");
                                      if (reason) {
                                          await apiRequest("admin.php?action=account", {
                                              id: +u.user_id,
                                              status:
                                                  u.account_status === "active" ? "suspended" : "active",
                                              reason,
                                          });
                                          await admin();
                                      }
                                  },
                              ),
                    ]),
            ),
            el("h2", "Publication moderation"),
            table(
                ["Title", "Owner", "Visibility", "Status", "Action"],
                d.publications
                    .filter((p) => (p.title + " " + p.username).toLowerCase().includes(q))
                    .map((p) => [
                        p.title,
                        p.username,
                        p.visibility,
                        badge(p.moderation_status, p.moderation_status === "visible" ? "ok" : "warn"),
                        actionButton(
                            p.moderation_status === "visible" ? "Hide" : "Restore",
                            async () => {
                                const reason = await promptName("Reason for this action");
                                if (reason) {
                                    await apiRequest("admin.php?action=publication", {
                                        id: +p.publication_id,
                                        status: p.moderation_status === "visible" ? "hidden" : "visible",
                                        reason,
                                    });
                                    await admin();
                                }
                            },
                        ),
                    ]),
            ),
            el("h2", "Moderation audit log"),
            table(
                ["Time", "Actor", "Action", "Target", "Reason"],
                d.log.map((r) => [
                    r.created_at,
                    r.actor_id == null ? "(deleted account)" : "User #" + r.actor_id,
                    r.action,
                    r.target_type + " " + r.target_id,
                    r.reason,
                ]),
            ),
        );
    }
    search.oninput = render;
    render();
}
(async () => {
    if (page === "home") {
        home();
        try {
            await getSession();
        } catch (e) {
            return;
        }
    } else {
        content.setAttribute("aria-busy", "true");
        content.replaceChildren(el("p", "Loading…", "muted"));
        await getSession();
        await { account, workspace: dashboard, gallery, admin }[page]();
    }
    if (accountSession?.user) $("account-link").textContent = accountSession.user.username;
})()
    .catch((error) => {
        if (content.firstChild?.textContent === "Loading…") content.replaceChildren();
        showWorkspaceError(error);
        content.append(actionButton("Retry", () => location.reload()));
    })
    .finally(() => content.removeAttribute("aria-busy"));
