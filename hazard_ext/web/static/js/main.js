// Router and page frame.

import { api, setSignedOutHandler } from "./api.js";
import { h, clear, toast, reportError, openDialog, field, fmt, dataTable, beginBusy,
         btn, card, icon, iconBtn, menu, menuItems, pill, notice } from "./ui.js";
import { projectView } from "./project.js";
import { zipView } from "./zip.js";
import { scenarioView } from "./scenario.js";
import { settingsView } from "./settings.js";
import { helpPage } from "./help.js";

const state = { user: null };
const main = document.getElementById("main");
const crumbs = document.getElementById("crumbs");
const userBox = document.getElementById("user");

setSignedOutHandler(() => { state.user = null; renderFrame(); showSignIn(); });

function renderFrame(trail = []) {
  clear(crumbs);
  trail.forEach((c, i) => {
    if (i) crumbs.append(h("span", { class: "sep" }, "/"));
    crumbs.append(c.href ? h("a", { href: c.href }, c.label) : h("span", null, c.label));
  });
  clear(userBox);
  if (!state.user) return;
  userBox.append(h("a", { href: "#/help" }, icon("help"), "Help"));
  if (state.user.is_admin) userBox.append(h("a", { href: "#/admin" }, icon("group"), "Users"));
  userBox.append(
    h("button", { type: "button", onclick: changePassword, title: "Change password" },
      icon("person"), state.user.name || state.user.email),
    h("button", { type: "button", onclick: signOut, title: "Sign out", "aria-label": "Sign out" },
      icon("logout")));
}

async function signOut() {
  try { await api.post("/auth/logout"); } catch { /* already signed out */ }
  state.user = null;
  renderFrame();
  showSignIn();
}

function changePassword() {
  const cur = h("input", { type: "password", autocomplete: "current-password" });
  const next = h("input", { type: "password", autocomplete: "new-password" });
  openDialog({
    title: "Change password",
    body: h("div", null, field("Current password", cur), field("New password", next, "At least 10 characters. Other browsers signed in as you are signed out.")),
    actions: [{ label: "Cancel" }, {
      label: "Change password", kind: "primary",
      run: async () => { await api.post("/auth/password", { current: cur.value, new: next.value }); toast("Password changed"); },
    }],
  });
}

// ------------------------------------------------------------------ sign in
function showSignIn() {
  const email = h("input", { type: "email", autocomplete: "username", required: true });
  const pass = h("input", { type: "password", autocomplete: "current-password", required: true });
  const msgText = h("span");
  const msg = h("div", { hidden: true }, notice("error", msgText));
  const submit = btn("Sign in", { kind: "primary", type: "submit" });
  const form = h("form", null,
    h("div", { class: "field" }, h("label", { for: "si-email" }, "Email"), Object.assign(email, { id: "si-email" })),
    h("div", { class: "field" }, h("label", { for: "si-pass" }, "Password"), Object.assign(pass, { id: "si-pass" })),
    submit);
  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    submit.disabled = true;
    msg.hidden = true;
    try {
      state.user = await api.post("/auth/login", { email: email.value, password: pass.value });
      if (!location.hash || location.hash === "#/signin") location.hash = "#/projects";
      route();
    } catch (err) {
      msgText.textContent = err.message;
      msg.hidden = false;
    } finally {
      submit.disabled = false;
    }
  });
  main.classList.add("bare");
  clear(main).append(h("div", { class: "signin" },
    h("div", { class: "pitch" },
      h("h2", null, "LGD tail extension, challenger model"),
      h("p", null, "Fits a decay curve to the recoveries a book has actually collected and extends it to " +
                   "month 420, so the LGD counts the cash that has not arrived yet."),
      h("p", null, "Reproduces LGD_Tail_Extension_Slim_Prototype_VBA_V1.xlsm to eight decimal places."),
      h("div", { class: "foot" }, "Internal analyst tool \u00b7 access by invitation")),
    h("div", { class: "form" }, h("div", null, h("h1", null, "Sign in"), msg, form))));
  email.focus();
}

// ----------------------------------------------------------------- projects
async function projectsView() {
  const projects = await api.get("/projects");
  const create = () => {
    const name = h("input", { type: "text", placeholder: "Nutun July 2026" });
    const desc = h("textarea", { rows: 2 });
    openDialog({
      title: "New project",
      body: h("div", null, field("Name", name), field("Description", desc, "Optional.")),
      actions: [{ label: "Cancel" }, {
        label: "Create project", kind: "primary",
        run: async () => {
          const p = await api.post("/projects", { name: name.value, description: desc.value });
          location.hash = `#/p/${p.id}`;
        },
      }],
    });
  };
  // One row per project, reading left to right the way the question is asked: which project,
  // what may I do in it, how much is in it, are its results still good, how old is it.
  const table = dataTable([
    { label: "Project", key: "name", num: false, cls: "pcell", fmt: (v, r) => h("div", null,
        h("a", { class: "pname", href: `#/p/${r.id}` }, v),
        r.description ? h("div", { class: "psub" }, r.description) : null) },
    { label: "Your role", key: "role", num: false,
      fmt: (v) => pill(v.charAt(0).toUpperCase() + v.slice(1), v === "owner" ? "info" : "draft") },
    { label: "Zips", key: "datasets" },
    { label: "Scenarios", key: "scenarios" },
    // a project is only as current as its oldest result, so one stale run speaks for the row
    { label: "Results", key: "results_stale", num: false, fmt: (stale, r) =>
        stale ? pill(`${stale} out of date`, "stale")
        : r.results_current ? pill(`${r.results_current} current`, "ready")
        : h("span", { class: "mut" }, "—") },
    { label: "Created", key: "created_at", num: false, fmt: fmt.day },
    { label: "", key: "id", fmt: (id) => h("a", { class: "ib", href: `#/p/${id}`,
        "aria-label": "Open project" }, icon("arrow_forward")) },
  ], projects, { plain: true });

  const empty = h("section", { class: "card dashed" },
    h("div", { class: "card-b empty" },
      icon("folder_open", { size: 28 }),
      h("div", { class: "grow" },
        h("b", null, "No projects yet"),
        h("div", { class: "psub" }, "Create one, then drop the debug zips into it. " +
          "Ask an owner to add you if the project already exists.")),
      btn("New project", { kind: "primary", onclick: create })));

  return {
    trail: [{ label: "Projects" }],
    node: h("div", { class: "page narrow" },
      h("div", { class: "pagehead" },
        h("div", null, h("h1", null, "Projects"),
          h("div", { class: "sub" }, "Projects you are a member of.")),
        h("div", { class: "actions" }, btn("New project", { kind: "primary", ico: "add", onclick: create }))),
      projects.length ? card({ body: table, cls: "flat" }) : empty),
  };
}

// -------------------------------------------------------------------- admin
// Accounts are made here and nowhere else. The form is on the page rather than behind a
// dialog because making one is the whole reason to be on it.
async function adminView() {
  const users = await api.get("/admin/users");
  const refresh = () => route();

  const name = h("input", { type: "text", autocomplete: "off" });
  const email = h("input", { type: "email", autocomplete: "off" });
  const pass = h("input", { type: "text", autocomplete: "off" });
  const makeBtn = btn("Create", { kind: "primary", ico: "person_add" });
  const create = async () => {
    makeBtn.disabled = true;
    try {
      await api.post("/admin/users", { email: email.value, name: name.value, password: pass.value });
      toast("Account created. Give them the temporary password; they can change it after signing in.");
      refresh();
    } catch (err) { reportError(err); makeBtn.disabled = false; }
  };
  makeBtn.addEventListener("click", create);

  const patch = async (u, body, done) => {
    try { await api.patch(`/admin/users/${u.id}`, body); toast(done); refresh(); } catch (err) { reportError(err); }
  };
  const reset = (u) => {
    const next = h("input", { type: "text", autocomplete: "off" });
    openDialog({
      title: `Reset the password for ${u.name || u.email}`,
      body: field("New password", next, "At least 10 characters. Give it to them; they are signed out everywhere."),
      actions: [{ label: "Cancel" }, { label: "Reset password", kind: "primary",
        run: async () => { await api.patch(`/admin/users/${u.id}`, { password: next.value }); toast("Password reset"); } }],
    });
  };

  // One chip per account saying the only thing an administrator needs to decide from:
  // whether the person can sign in right now, and if not, why not.
  const status = (u) => {
    if (!u.is_active) return pill("Deactivated", "draft");
    if (u.locked) return pill(`Locked \u00b7 ${u.failures} failure${u.failures === 1 ? "" : "s"}`, "stale");
    return pill("Active", "ready");
  };

  // the API refuses to deactivate the last active administrator, so do not offer it
  const admins = users.filter((u) => u.is_admin && u.is_active).length;
  const canDeactivate = (u) => !(u.is_admin && u.is_active && admins === 1);
  const table = dataTable([
    { label: "Name", key: "name", num: false, fz: true, fmt: (v, u) => h("span", { class: "who" },
        v || h("span", { class: "mut" }, "\u2014"), u.is_admin ? pill("Admin", "info") : null) },
    { label: "Email", key: "email", num: false },
    { label: "Status", key: "id", num: false, fmt: (_, u) => status(u) },
    { label: "Last sign-in", key: "last_sign_in", num: false,
      fmt: (v) => (v ? fmt.day(v) : h("span", { class: "mut" }, "never")) },
    { label: "Projects", key: "projects" },
    { label: "", key: "id", fmt: (_, u) => h("div", { class: "rowacts" },
        u.is_active ? btn("Reset password", { kind: "ghost", onclick: () => reset(u) }) : null,
        u.is_active
          ? (canDeactivate(u)
              ? btn("Deactivate", { kind: "ghost danger", onclick: () => patch(u, { is_active: false }, "Deactivated") })
              : null)
          : btn("Reactivate", { kind: "ghost", onclick: () => patch(u, { is_active: true }, "Reactivated") }),
        iconBtn("more_horiz", { title: `More for ${u.name || u.email}`,
          onclick: (ev) => menu(ev.currentTarget, menuItems([
            { label: u.is_admin ? "Remove administrator" : "Make administrator", ico: "verified",
              onclick: () => patch(u, { is_admin: !u.is_admin }, "Updated") },
          ]), { align: "right", width: 220 }) })) },
  ], users, { plain: true, rowClass: (u) => (u.is_active ? "" : "off") });

  return {
    trail: [{ label: "Projects", href: "#/projects" }, { label: "Users" }],
    node: h("div", { class: "page narrow" },
      h("div", { class: "pagehead" },
        h("div", null, h("div", { class: "over" }, "Site administration"), h("h1", null, "Users"))),
      card({ title: "Create account",
             body: h("div", { class: "makeuser" },
               field("Name", name), field("Email", email),
               field("Temporary password", Object.assign(pass, { title: "At least 10 characters" })),
               h("div", { class: "field" }, h("label", null, "\u00a0"), makeBtn)) }),
      card({ cls: "flat", body: table })),
  };
}

// ------------------------------------------------------------------- router
const routes = [
  [/^#\/projects$/, () => projectsView()],
  [/^#\/admin$/, () => adminView()],
  [/^#\/help$/, () => helpPage()],
  [/^#\/p\/(\d+)$/, (m) => projectView(Number(m[1]), ctx)],
  [/^#\/p\/(\d+)\/settings$/, (m) => settingsView(Number(m[1]), ctx)],
  [/^#\/p\/(\d+)\/scenario\/(\d+)$/, (m) => scenarioView(Number(m[1]), Number(m[2]), ctx)],
  [/^#\/p\/(\d+)\/zip\/(\d+)(?:\/(\d+))?$/, (m) => zipView(Number(m[1]), Number(m[2]), m[3] ? Number(m[3]) : null, ctx)],
];
const ctx = { route: () => route(), get user() { return state.user; } };
let navToken = 0;

async function route() {
  if (!state.user) {
    try { state.user = await api.get("/auth/me"); } catch { return; }   // the handler shows sign-in
  }
  const hash = location.hash || "#/projects";
  const token = ++navToken;
  for (const [re, view] of routes) {
    const m = hash.match(re);
    if (!m) continue;
    main.classList.add("busy");
    main.classList.remove("bare");            // only the sign-in board fills the frame
    const endBusy = beginBusy({ block: true, label: "Loading…" });
    try {
      const page = await view(m);
      if (token !== navToken) return;                 // a newer navigation won
      renderFrame(page.trail);
      clear(main).append(page.node);
      if (page.after) page.after();
    } catch (err) {
      if (err.status === 401) return;
      renderFrame([{ label: "Projects", href: "#/projects" }]);
      clear(main).append(card({
        title: err.status === 404 ? "Not found" : "This page could not be loaded",
        body: h("div", null,
          h("p", null, err.status === 404
            ? "It does not exist, or you are not a member of the project." : err.message),
          h("a", { href: "#/projects" }, "Back to projects")) }));
    } finally {
      main.classList.remove("busy");
      endBusy();
    }
    return;
  }
  location.hash = "#/projects";
}

window.addEventListener("hashchange", route);
route();
