let units = JSON.parse(localStorage.getItem("dd_units") || "[]");
let calls = JSON.parse(localStorage.getItem("dd_calls") || "[]");
const $ = id => document.getElementById(id);
const unitDialog = $("unitDialog"), callDialog = $("callDialog");

// Set this to your deployed Cloudflare Worker URL (no trailing slash).
const AUTH_API = "https://fwcommdiscord.hunterzombiez32.workers.dev";
const AUTH_TOKEN_KEY = "dispatchdesk_auth_token";
const SUPERVISOR_IDS = ["990027512224579685"];

async function checkDiscordLogin() {
    const gate = $("loginGate");
    const params = new URLSearchParams(window.location.search);
    const ticket = params.get("login_ticket");

    try {
        if (ticket) {
            const exchange = await fetch(`${AUTH_API}/auth/exchange`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ ticket })
            });
            const result = await exchange.json();
            if (!exchange.ok || !result.token) throw new Error(result.error || "Login exchange failed.");
            localStorage.setItem(AUTH_TOKEN_KEY, result.token);
            window.history.replaceState({}, document.title, window.location.pathname + window.location.hash);
        }

        const token = localStorage.getItem(AUTH_TOKEN_KEY);
        if (!token) {
            gate.classList.remove("hidden");
            return;
        }

        const response = await fetch(`${AUTH_API}/auth/me`, {
            headers: { Authorization: `Bearer ${token}` }
        });
        const data = await response.json();

        if (!response.ok || !data.authenticated) {
            localStorage.removeItem(AUTH_TOKEN_KEY);
            gate.classList.remove("hidden");
            return;
        }

        gate.classList.add("hidden");
        const user = data.user;
        const isSupervisor = SUPERVISOR_IDS.includes(String(user.id));

        $("profileName").textContent = user.global_name || user.username;
        $("profileInitials").textContent = (user.username || "?").slice(0, 2).toUpperCase();
        $("profileRole").textContent = isSupervisor ? "Supervisor" : "Dispatcher";

        const avatar = $("profileAvatar");

        if (user.avatar) {
            avatar.src = user.avatar;
            avatar.hidden = false;
            $("profileInitials").hidden = true;
            console.log("Discord user:", user);
            console.log("Avatar URL:", $("profileAvatar").src);

            $("profileAvatar").onerror = () => {
                console.error("Discord avatar failed to load:", $("profileAvatar").src);
            };
        } else {
            avatar.hidden = true;
            $("profileInitials").hidden = false;
        }
    } catch (error) {
        console.error("Discord login error:", error);
        gate.classList.remove("hidden");
        const button = $("discordLoginBtn");
        button.textContent = "Login error — try again";
    }
}

$("discordLoginBtn").addEventListener("click", () => {
    window.location.href = `${AUTH_API}/auth/discord`;
});

$("logoutBtn").addEventListener("click", async () => {
    const token = localStorage.getItem(AUTH_TOKEN_KEY);
    try {
        if (token) {
            await fetch(`${AUTH_API}/auth/logout`, {
                method: "POST",
                headers: { Authorization: `Bearer ${token}` }
            });
        }
    } finally {
        localStorage.removeItem(AUTH_TOKEN_KEY);
        window.location.reload();
    }
});

function save() {
    localStorage.setItem("dd_units", JSON.stringify(units));
    localStorage.setItem("dd_calls", JSON.stringify(calls));
}

function esc(s = "") {
    return String(s).replace(/[&<>"']/g, c => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    }[c]));
}

function statusClass(s) {
    return s.toLowerCase().replaceAll(" ", "-");
}

function timeAgo(t) {
    let m = Math.max(0, Math.floor((Date.now() - t) / 60000));
    return m < 1 ? "Just now" : m < 60 ? `${m}m ago` : `${Math.floor(m / 60)}h ago`;
}

function render() {
    $("totalCount").textContent = units.length;
    $("availableCount").textContent = units.filter(u => u.status === "Available").length;
    $("enrouteCount").textContent = units.filter(u => u.status === "En Route").length;
    $("onsceneCount").textContent = units.filter(u => u.status === "On Scene").length;
    $("unitPill").textContent = units.length;
    $("callPill").textContent = calls.length;

    const q = $("searchInput").value.toLowerCase();
    const sf = $("statusFilter").value;
    const tf = $("typeFilter").value;

    const shown = units.filter(u =>
        (sf === "All" || u.status === sf) &&
        (tf === "All" || u.type === tf) &&
        [u.name, u.department, u.location, u.assignment].join(" ").toLowerCase().includes(q)
    );

    $("unitRows").innerHTML = shown.map(u => `
        <tr>
            <td>
                <div class="unit-name">${esc(u.name)}</div>
                <div class="unit-dept">${esc(u.department || "—")}</div>
            </td>
            <td><span class="type-tag">${esc(u.type)}</span></td>
            <td><span class="status ${statusClass(u.status)}">${esc(u.status)}</span></td>
            <td>${esc(u.assignment || "—")}</td>
            <td>${esc(u.location || "—")}</td>
            <td>${timeAgo(u.updated)}</td>
            <td>
                <div class="row-actions">
                    <button class="mini-btn" data-edit="${u.id}">Edit</button>
                    <button class="mini-btn" data-status="${u.id}">Status</button>
                    <button class="mini-btn" data-delete="${u.id}">Delete</button>
                </div>
            </td>
        </tr>
    `).join("");

    $("emptyState").classList.toggle("hidden", shown.length !== 0);
    $("showingText").textContent = `Showing ${shown.length} of ${units.length} units`;

    $("callsList").innerHTML = calls.length ? calls.map(c => `
        <article class="call-card">
            <div class="call-top">
                <span class="call-number">${esc(c.number)}</span>
                <span class="priority ${c.priority.toLowerCase()}">${esc(c.priority)}</span>
            </div>
            <h3>${esc(c.title)}</h3>
            <div class="call-meta">⌖ ${esc(c.location)}</div>
            <p class="call-details">${esc(c.details || "No additional details.")}</p>
            <div class="call-actions">
                <select data-assign="${c.id}" aria-label="Assign unit">
                    <option value="">Unassigned</option>
                    ${units.map(u => `
                        <option value="${u.id}" ${c.assigned === u.id ? "selected" : ""}>${esc(u.name)}</option>
                    `).join("")}
                </select>
                <button class="mini-btn" data-closecall="${c.id}">Close call</button>
            </div>
        </article>
    `).join("") : '<div class="no-calls">No active calls. Create a call to begin tracking an incident.</div>';
}

function toast(msg) {
    const t = $("toast");
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => t.classList.remove("show"), 2300);
}

$("addUnitBtn").onclick = () => openUnit();

function openUnit(u) {
    $("unitForm").reset();
    $("unitId").value = u?.id || "";
    $("unitDialogTitle").textContent = u ? "Edit unit" : "Add unit";

    if (u) {
        $("unitName").value = u.name;
        $("unitType").value = u.type;
        $("unitStatus").value = u.status;
        $("unitDepartment").value = u.department;
        $("unitLocation").value = u.location;
        $("unitAssignment").value = u.assignment === "—" ? "" : u.assignment;
    }

    unitDialog.showModal();
}

$("unitForm").onsubmit = e => {
    e.preventDefault();

    const id = $("unitId").value;
    const data = {
        id: id || crypto.randomUUID(),
        name: $("unitName").value.trim(),
        type: $("unitType").value,
        status: $("unitStatus").value,
        department: $("unitDepartment").value.trim(),
        location: $("unitLocation").value.trim(),
        assignment: $("unitAssignment").value.trim() || "—",
        updated: Date.now()
    };

    if (id) {
        units = units.map(u => u.id === id ? data : u);
        toast("Unit updated.");
    } else {
        units.push(data);
        toast("Unit added.");
    }

    save();
    render();
    unitDialog.close();
};

// Unit edit, status, and delete buttons
$("unitRows").addEventListener("click", e => {
    const edit = e.target.closest("[data-edit]");
    const status = e.target.closest("[data-status]");
    const remove = e.target.closest("[data-delete]");

    if (edit) {
        const unit = units.find(u => u.id === edit.dataset.edit);
        if (unit) openUnit(unit);
    }

    if (status) {
        const u = units.find(x => x.id === status.dataset.status);

        if (u) {
            const opts = ["Available", "En Route", "On Scene", "Busy", "Out of Service"];
            const next = opts[(opts.indexOf(u.status) + 1) % opts.length];

            u.status = next;
            u.updated = Date.now();

            save();
            render();
            toast(`${u.name} set to ${next}.`);
        }
    }

    if (remove) {
        const u = units.find(x => x.id === remove.dataset.delete);
        if (!u) return;

        if (!confirm(`Are you sure you want to remove unit ${u.name}? This will unassign it from any active calls.`)) return;

        units = units.filter(x => x.id !== u.id);

        calls.forEach(c => {
            if (c.assigned === u.id) {
                c.assigned = "";
            }
        });

        save();
        render();
        toast(`${u.name} removed.`);
    }
});

["searchInput", "statusFilter", "typeFilter"].forEach(id =>
    $(id).addEventListener(id === "searchInput" ? "input" : "change", render)
);

$("addCallBtn").onclick = () => {
    $("callForm").reset();
    $("callNumber").value = `C-${100 + Math.floor(Math.random() * 900)}`;
    callDialog.showModal();
};

$("callForm").onsubmit = e => {
    e.preventDefault();

    calls.unshift({
        id: crypto.randomUUID(),
        number: $("callNumber").value.trim(),
        title: $("callTitle").value.trim(),
        priority: $("callPriority").value,
        location: $("callLocation").value.trim(),
        details: $("callDetails").value.trim(),
        assigned: ""
    });

    save();
    render();
    callDialog.close();
    toast("Active call created.");
};

$("callsList").addEventListener("change", e => {
    if (e.target.dataset.assign !== undefined) {
        const c = calls.find(x => x.id === e.target.dataset.assign);
        c.assigned = e.target.value;

        const u = units.find(x => x.id === c.assigned);

        if (u) {
            u.assignment = `${c.number} · ${c.title}`;
            u.status = "En Route";
            u.updated = Date.now();
        }

        save();
        render();
        toast("Call assignment updated.");
    }
});

$("callsList").addEventListener("click", e => {
    const b = e.target.closest("[data-closecall]");
    if (!b) return;

    const c = calls.find(x => x.id === b.dataset.closecall);

    if (c?.assigned) {
        const u = units.find(x => x.id === c.assigned);

        if (u && u.assignment.startsWith(c.number)) {
            u.assignment = "—";

            if (u.status === "En Route" || u.status === "On Scene") {
                u.status = "Available";
            }

            u.updated = Date.now();
        }
    }

    calls = calls.filter(x => x.id !== b.dataset.closecall);

    save();
    render();
    toast("Call closed.");
});

document.querySelectorAll(".close-dialog").forEach(b => {
    b.onclick = () => {
        unitDialog.close();
        callDialog.close();
    };
});

[unitDialog, callDialog].forEach(d => {
    d.addEventListener("click", e => {
        if (e.target === d) d.close();
    });
});

$("exportBtn").onclick = () => {
    const rows = [
        ["Unit", "Type", "Status", "Department", "Assignment", "Location", "Last updated"],
        ...units.map(u => [
            u.name,
            u.type,
            u.status,
            u.department,
            u.assignment,
            u.location,
            new Date(u.updated).toISOString()
        ])
    ];

    const csv = rows.map(r =>
        r.map(v => `"${String(v ?? "").replaceAll('"', '""')}"`).join(",")
    ).join("\n");

    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = "dispatch-units.csv";
    a.click();
    URL.revokeObjectURL(a.href);
    toast("Unit list exported.");
};

function tick() {
    $("clock").textContent = new Date().toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit"
    });
}

tick();
setInterval(tick, 1000);
render();
checkDiscordLogin();
