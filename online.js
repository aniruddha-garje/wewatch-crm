/* Online mode. GitHub Pages serves this page; the data lives in a private GitHub repo named by
   <meta name="wewatch-data">. Reads come from crm/*.json, which the laptop writes. Every change is saved as a new
   file in edits/, and the laptop applies it with the same code as the local CRM, then republishes (about every
   2 minutes). Until then the change is shown on top of the data, for everyone. Without the meta tag this file does
   nothing and the page talks to the local server. */
"use strict";
window.ONLINE = (() => {
  const meta = n => document.querySelector(`meta[name="${n}"]`)?.content;
  const repo = meta("wewatch-data");
  if (!repo) return null;
  const API = meta("wewatch-api") || "https://api.github.com";
  const KEY = "wewatch.key", WHO = "wewatch.name";
  const key = () => localStorage.getItem(KEY);

  async function gh(path, opts = {}) {
    const r = await fetch(`${API}/repos/${repo}/${path}`, { cache: "no-store", ...opts,
      headers: { Authorization: `Bearer ${key()}`, Accept: "application/vnd.github.raw+json", ...(opts.headers || {}) } });
    if (r.status === 401) { localStorage.removeItem(KEY); location.reload(); throw new Error("signed out"); }
    return r;
  }
  const json = async r => { if (!r.ok) throw new Error(`GitHub ${r.status}`); return r.json(); };

  // ------------------------------------------------------------ reads, with edits not applied yet on top
  const FILES = [[/^\/api\/state$/, () => "crm/state.json"], [/^\/api\/incidents/, () => "crm/incidents.json"],
    [/^\/api\/incident\/(\d+)$/, m => `crm/incident/${m[1]}.json`], [/^\/api\/prospects$/, () => "crm/prospects.json"],
    [/^\/api\/account\/(\d+)$/, m => `crm/account/${m[1]}.json`]];
  const files = {}, local = [];  // edit files by name (they never change); edits saved from this tab
  let edits = [], synced = null;

  async function loadEdits() {
    const r = await gh("contents/edits", { headers: { Accept: "application/vnd.github+json" } });
    const list = r.status === 404 ? [] : await json(r);
    for (const f of list) if (f.name.endsWith(".json") && !files[f.name]) files[f.name] = await json(await gh(`contents/${f.path}`));
    const listed = new Set(list.map(f => f.name));
    // a change from this tab that the listing does not show yet, and the laptop cannot have applied yet
    const fresh = local.filter(e => !listed.has(e.name) && (!synced || e.at > synced));
    edits = [...list.filter(f => files[f.name]).map(f => ({ name: f.name, ...files[f.name] })), ...fresh]
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  const DEALER = ["name", "stage", "owner", "next_action", "next_action_at", "notes", "phone", "website", "address",
    "city", "state", "facebook", "instagram", "linkedin"];
  const INCIDENT = ["status", "hook", "when_text", "incident_date", "address", "city", "state", "victim_name", "kind", "subject_seed"];
  const pick = (b, keys) => Object.fromEntries(Object.entries(b).filter(([k]) => keys.includes(k)));
  const STAGE_OF = () => (typeof STATE !== "undefined" && STATE && STATE.outcome_stage) || {};  // STATE lives in app.js

  function overlay(path, data) {
    const kind = path.split("?")[0].split("/")[2];  // prospects, incident, account, incidents
    const dealers = kind === "prospects" ? data : kind === "incident" ? data.dealers : kind === "account" ? [data] : [];
    const account = kind === "account" ? data : null;
    const each = (id, fn) => dealers.filter(d => d.id === id).forEach(fn);
    const item = (e, extra) => ({ id: e.name, status: "done", at: e.at, by_user: e.by, syncing: true, ...extra });
    for (const e of edits) {
      const b = e.body || {};
      let m;
      if ((m = e.path.match(/^\/api\/account\/(\d+)$/))) each(+m[1], d => Object.assign(d, pick(b, DEALER)));
      else if ((m = e.path.match(/^\/api\/account\/(\d+)\/call$/))) {
        each(+m[1], d => { const s = STAGE_OF()[b.outcome]; if (s && !(s === "Attempting" && d.stage !== "New")) d.stage = s; });
        if (account && account.id === +m[1]) account.timeline.unshift(item(e, { kind: "call", step: "manual", outcome: b.outcome, body: b.note }));
      } else if ((m = e.path.match(/^\/api\/account\/(\d+)\/note$/))) {
        if (account && account.id === +m[1]) account.timeline.unshift(item(e, { kind: "note", body: b.text }));
      } else if ((m = e.path.match(/^\/api\/account\/(\d+)\/contact$/))) {
        each(+m[1], d => {
          if (b.name && !d.contact) d.contact = { name: b.name, title: b.title, email: b.email };
          if (b.email && !d.email) d.email = b.email;
        });
        if (account && account.id === +m[1]) {
          const old = b.id && account.people.find(c => c.id === b.id);
          if (old) Object.assign(old, b); else account.people.push({ ...b, id: e.name, syncing: true });
        }
      } else if ((m = e.path.match(/^\/api\/contact\/(\d+)\/delete$/))) {
        if (account) account.people = account.people.filter(c => c.id !== +m[1]);
      } else if ((m = e.path.match(/^\/api\/activity\/(\d+)$/))) {
        const x = account && account.timeline.find(t => t.id === +m[1]);
        if (x) Object.assign(x, pick(b, ["status", "outcome"]));
      } else if ((m = e.path.match(/^\/api\/incident\/(\d+)$/))) {
        const incs = kind === "incidents" ? data : kind === "incident" ? [data] : [];
        incs.filter(i => i.id === +m[1]).forEach(i => Object.assign(i, pick(b, INCIDENT)));
      }
    }
    return data;
  }

  async function get(path) {
    const hit = FILES.find(([re]) => re.test(path.split("?")[0]));
    if (!hit) throw new Error("not available online");
    if (path === "/api/state") {
      const st = await json(await gh(`contents/${hit[1]()}`));
      synced = st.synced_at ? st.synced_at.replace("T", " ").slice(0, 19) : null;
      await loadEdits();
      return st;
    }
    return overlay(path, await json(await gh(`contents/${hit[1](path.split("?")[0].match(hit[0]))}`)));
  }

  // ------------------------------------------------------------ writes: one new file per change
  const b64 = s => { let out = ""; for (const c of new TextEncoder().encode(s)) out += String.fromCharCode(c); return btoa(out); };
  async function post(path, body) {
    const e = { path, body: body || {}, by: localStorage.getItem(WHO) || "online", at: new Date().toISOString().replace("T", " ").slice(0, 19) };
    const name = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.json`;
    for (let attempt = 0; ; attempt++) {
      const r = await gh(`contents/edits/${name}`, { method: "PUT", headers: { Accept: "application/vnd.github+json" },
        body: JSON.stringify({ message: `${e.by}: ${path}`, content: b64(JSON.stringify(e)) }) });
      if (r.ok) break;
      if (r.status !== 409 || attempt === 2) throw new Error(`Could not save (GitHub ${r.status})`);  // 409: someone saved at the same moment
    }
    files[name] = e; local.push({ name, ...e }); edits.push({ name, ...e });
    return path === "/api/account" ? { id: null } : { ok: true };
  }

  // ------------------------------------------------------------ sign in, status, CSV
  function login(root, done) {
    const k = h("input", { type: "password", placeholder: "Team key", autocomplete: "off", style: "width:100%" });
    const n = h("input", { type: "text", placeholder: "Your first name (shown on calls and notes)", value: localStorage.getItem(WHO) || "", style: "width:100%" });
    const msg = h("p", { class: "small muted" }, "The key comes from whoever runs the engine. It is kept in this browser only.");
    const go = async () => {
      localStorage.setItem(KEY, k.value.trim());
      const r = await fetch(`${API}/repos/${repo}`, { headers: { Authorization: `Bearer ${k.value.trim()}` } }).catch(() => null);
      if (!r || !r.ok) { localStorage.removeItem(KEY); msg.textContent = "That key does not open the WeWatch data. Check it and try again."; msg.style.color = "var(--acc-ink)"; return; }
      localStorage.setItem(WHO, n.value.trim() || "online");
      done();
    };
    root.replaceChildren(h("div", { class: "page" }, h("div", { class: "card", style: "max-width:440px;margin:60px auto" },
      h("h3", null, "Sign in to the WeWatch CRM"), h("div", { class: "form" }, k, n,
        h("button", { class: "btn primary", onclick: go }, "Open the CRM"), msg))));
    k.addEventListener("keydown", e => { if (e.key === "Enter") go(); });
  }

  function status(st) {
    const mins = st.synced_at ? Math.round((Date.now() - new Date(st.synced_at)) / 60000) : null;
    const wait = edits.length ? ` · ${edits.length} change${edits.length === 1 ? "" : "s"} waiting` : "";
    if (mins == null) return "Waiting for the first sync";
    if (mins > 20) return `<b style="color:var(--acc)">Laptop offline</b> since ${new Date(st.synced_at).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}${wait}`;
    return `Synced <b>${mins < 1 ? "just now" : mins + " min ago"}</b>${wait}`;
  }

  const cell = v => { const s = v == null ? "" : String(v); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  document.addEventListener("click", async ev => {
    const a = ev.target.closest('a[href*="api/export.csv"]');
    if (!a) return;
    ev.preventDefault();
    const data = await json(await gh("contents/crm/export.json"));
    const ids = new URL(a.href, location.href).searchParams.get("ids");
    const rows = ids ? ids.split(",").filter(Boolean).map(i => data.rows[i]).filter(Boolean) : Object.values(data.rows);
    const text = "﻿" + [data.header, ...rows].map(r => r.map(cell).join(",")).join("\r\n") + "\r\n";
    const link = h("a", { href: URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" })),
      download: `wewatch_prospects_${new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "")}.csv` });
    document.body.append(link); link.click(); link.remove();
  });

  return { get, post, login, status, signedIn: () => !!key() };
})();
