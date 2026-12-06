/* WeWatch GTM CRM. One page app: Triggers, Prospects, Account, Pipeline, Playbook. It talks to the local server,
   or, when online.js finds the data repo, to GitHub. */
"use strict";

// ---------------------------------------------------------------- helpers
const $ = (s, r = document) => r.querySelector(s);
function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === "class") el.className = v;
    else if (k === "html") el.innerHTML = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const kid of kids.flat(Infinity)) if (kid != null && kid !== false && kid !== "") el.append(kid.nodeType ? kid : String(kid));
  return el;
}
const api = window.ONLINE || {
  async get(p) { const r = await fetch(p); const j = await r.json(); if (!r.ok) throw new Error(j.error || r.statusText); return j; },
  async post(p, body) {
    const r = await fetch(p, { method: "POST", headers: { "Content-Type": "application/json", "X-WeWatch": "1" }, body: JSON.stringify(body || {}) });
    const j = await r.json(); if (!r.ok) throw new Error(j.error || r.statusText); return j;
  },
};
let toastTimer;
function toast(msg, err) {
  const t = $("#toast"); t.textContent = msg; t.className = "toast show" + (err ? " err" : "");
  clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.className = "toast"), 2600);
}
const ext = (href, label, cls) => (href ? h("a", { href, target: "_blank", rel: "noopener noreferrer", class: "ext " + (cls || "") }, label) : null);
const telLink = p => (p ? h("a", { href: "tel:+1" + p.replace(/\D/g, "").slice(-10) }, p) : null);
const mailLink = e => (e ? h("a", { href: "mailto:" + e }, e) : null);
const day = iso => (iso ? new Date(iso.slice(0, 10) + "T12:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric" }) : "");
const utc = s => (s ? new Date(s.replace(" ", "T") + "Z") : null);
const yours = s => (s ? utc(s).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "");
function theirTime(tz) { return new Date().toLocaleTimeString("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit" }); }
// The call window, worked out in the browser so "your time" is the time of whoever is looking.
function tzParts(d, tz) {
  return Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "numeric",
    day: "numeric", hour: "numeric", minute: "numeric", weekday: "short" }).formatToParts(d).map(p => [p.type, p.value]));
}
function wallTime(y, mo, d, hh, mm, tz) {  // the moment it is hh:mm on that day in tz
  const want = Date.UTC(y, mo - 1, d, hh, mm);
  let t = want;
  for (let i = 0; i < 2; i++) { const p = tzParts(new Date(t), tz); t += want - Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute); }
  return new Date(t);
}
function callWindow(tz) {  // next weekday 9:30 to 11:30 AM their time: after the morning sales meeting, before the lunch rush
  const now = new Date();
  for (let k = 0; k < 8; k++) {
    const p = tzParts(new Date(now.getTime() + k * 864e5), tz);
    if (p.weekday === "Sat" || p.weekday === "Sun") continue;
    const start = wallTime(+p.year, +p.month, +p.day, 9, 30, tz), end = new Date(start.getTime() + 2 * 36e5);
    if (end > now) return { start, end, open: start <= now };
  }
}
const fmtT = (d, tz) => d.toLocaleTimeString("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit" });
const fmtD = (d, tz) => d.toLocaleDateString("en-US", { timeZone: tz, weekday: "short", month: "short", day: "numeric" });
const zoneName = (d, tz) => new Intl.DateTimeFormat("en-US", { timeZone: tz, timeZoneName: "short" }).formatToParts(d).find(p => p.type === "timeZoneName").value;
const PRIO = { "Hot": ["p-hot", "#fd583a"], "Warm": ["p-warm", "#c98a12"], "Nurture": ["p-nurture", "#a3a39b"] };
const prioCls = p => (PRIO[p] || ["p-closed"])[0];
const prioCol = p => (PRIO[p] || [0, "#1f7a4d"])[1];
function ring(v, prio, cls, track) {
  const r = 18, c = 2 * Math.PI * r;
  return h("div", { class: "ring " + (cls || ""), title: `Score ${v} of 100`, html:
    `<svg viewBox="0 0 44 44" width="100%" height="100%"><circle cx="22" cy="22" r="${r}" fill="none" stroke="${track || "#e9e8e3"}" stroke-width="4"/>` +
    `<circle cx="22" cy="22" r="${r}" fill="none" stroke="${prioCol(prio)}" stroke-width="4" stroke-linecap="round" stroke-dasharray="${(v / 100) * c} ${c}"/></svg><b>${+v}</b>` });
}
const kindChip = (kind, label) => h("span", { class: "chip " + (kind === "dealer_lot" ? "lot" : "car") }, label || (kind === "dealer_lot" ? "Dealer lot theft" : "Car theft"));
const stagePill = s => h("span", { class: "stage s-" + (s || "New").replace(/ /g, ".") }, s || "New");
function band({ no, label, title, answer, kpis, right }) {
  return h("section", { class: "band" },
    h("div", { class: "band-row" },
      h("div", null,
        h("div", { class: "eyebrow" }, h("span", null, no), label),
        h("h1", null, title),
        answer ? h("p", { class: "answer", html: answer }) : null),
      right || null),
    kpis ? h("div", { class: "kpis" }, kpis.map(k => h("div", { class: "kpi" + (k.hot ? " hot" : "") }, h("div", { class: "l" }, k.l), h("div", { class: "v" }, k.v)))) : null);
}
const esc = s => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
function md(src) {
  const inline = s => esc(s).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/\*(.+?)\*/g, "<i>$1</i>");
  const out = []; let list = null;
  for (const line of (src || "").split("\n")) {
    if (/^\s*-\s+/.test(line)) { (list = list || []).push("<li>" + inline(line.replace(/^\s*-\s+/, "")) + "</li>"); continue; }
    if (list) { out.push("<ul>" + list.join("") + "</ul>"); list = null; }
    if (/^---\s*$/.test(line)) out.push("<hr>");
    else if (/^>\s?/.test(line)) out.push("<blockquote>" + inline(line.replace(/^>\s?/, "")) + "</blockquote>");
    else if (line.trim()) out.push("<p>" + inline(line) + "</p>");
  }
  if (list) out.push("<ul>" + list.join("") + "</ul>");
  return out.join("");
}
async function copy(text) { await navigator.clipboard.writeText(text); toast("Copied"); }
const go = hash => (location.hash = hash);

// ---------------------------------------------------------------- maps
let MAPS = [], TIMERS = [];
const TILES = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const ATTR = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
function makeMap(el) {
  const m = L.map(el, { scrollWheelZoom: true, zoomControl: true }).setView([39.5, -96], 4);
  L.tileLayer(TILES, { attribution: ATTR, maxZoom: 19 }).addTo(m);
  MAPS.push(m);
  return m;
}
const MILE = 1609.34;
// Thefts are diamonds, dealers are dots, so the two never read as the same thing.
const incCol = i => (["built", "building", "approved"].includes(i.status) ? (i.kind === "dealer_lot" ? "#fd583a" : "#c98a12") : "#8d8d86");
function incidentMarker(i, onClick, selected) {
  const s = selected ? 20 : 15;
  const m = L.marker([i.lat, i.lon], { zIndexOffset: selected ? 1000 : 500,
    icon: L.divIcon({ className: "inc-pin" + (selected ? " sel" : ""), html: `<i style="background:${incCol(i)}"></i>`, iconSize: [s, s] }) });
  m.bindTooltip(`${esc(i.kind_label || "Theft")}: ${esc(i.city || "")}, ${esc(i.state || "")}`);
  if (onClick) m.on("click", onClick);
  return m;
}
function dealerMarker(d) {
  const pop = h("div", null, h("b", null, d.name), h("br"), `Score ${d.score} · ${d.priority}`, h("br"),
    `${d.distance_here ?? d.trigger?.distance ?? "?"} mi from the theft`, d.phone ? [h("br"), telLink(d.phone)] : null, h("br"),
    h("a", { href: "#/account/" + d.id }, "Open account →"));
  return L.circleMarker([d.lat, d.lon], { radius: 6, color: "#fff", weight: 1.5, fillColor: prioCol(d.priority), fillOpacity: 0.95 }).bindPopup(pop);
}

// ---------------------------------------------------------------- state and router
let STATE = null;
async function loadState() {
  STATE = await api.get("/api/state");
  $("#status").innerHTML = window.ONLINE ? ONLINE.status(STATE) : `Email <b>${STATE.mode === "live" ? "live" : "dry run"}</b>`;
  return STATE;
}
const ROUTES = { triggers, prospects, account, pipeline, playbook };
async function route() {
  MAPS.forEach(m => m.remove()); MAPS = [];
  TIMERS.forEach(clearInterval); TIMERS = [];
  const [path, qs] = (location.hash.slice(2) || "triggers").split("?");
  const [page, id] = path.split("/");
  const params = Object.fromEntries(new URLSearchParams(qs || ""));
  const name = ROUTES[page] ? page : "triggers";
  document.querySelectorAll("#nav a").forEach(a => a.classList.toggle("on", a.dataset.page === (name === "account" ? "prospects" : name)));
  const app = $("#app");
  app.replaceChildren(h("div", { class: "page" }, h("div", { class: "card empty" }, "Loading…")));
  window.scrollTo(0, 0);
  if (window.ONLINE && !ONLINE.signedIn()) return ONLINE.login(app, route);
  try {
    await loadState();
    const frag = document.createDocumentFragment();
    await ROUTES[name](frag, id, params);
    app.replaceChildren(frag);
    app.dispatchEvent(new Event("rendered"));
  } catch (e) {
    app.replaceChildren(h("div", { class: "page" }, h("div", { class: "card empty" }, "Could not load this page: " + e.message)));
  }
}
window.addEventListener("hashchange", route);
window.addEventListener("DOMContentLoaded", route);
const afterRender = fn => $("#app").addEventListener("rendered", fn, { once: true });

// ---------------------------------------------------------------- 01 triggers
const STATUS = { new: "To review", approved: "Queued", building: "Finding dealers", built: "Live", failed: "Failed" };
async function triggers(root, id, params) {
  let incs = await api.get("/api/incidents");
  let filter = params.f || "all";
  let sel = id ? +id : null;
  const live = () => incs.filter(i => i.status === "built");
  const head = band({
    no: "01", label: "Triggers", title: "Where did a car theft just happen?",
    answer: `<b>${incs.length} thefts</b> in the news in the last ${STATE.days} days. <b>${STATE.funnel.Dealers} dealers</b> sit within ${STATE.radius} miles of one. Click a theft to see who is near it.`,
    kpis: [
      { l: `Thefts, ${STATE.days} days`, v: incs.length },
      { l: "At a dealer lot", v: incs.filter(i => i.kind === "dealer_lot").length, hot: true },
      { l: `Dealers within ${STATE.radius} mi`, v: STATE.funnel.Dealers },
      { l: "Waiting for review", v: incs.filter(i => i.status === "new").length },
      { l: "Finding dealers", v: incs.filter(i => ["approved", "building"].includes(i.status)).length },
    ],
  });
  const list = h("div", { class: "trig-list" });
  const mapEl = h("div", { class: "map" });
  const chips = h("div", { class: "chips", style: "margin-bottom:4px" });
  root.append(head, h("div", { class: "page" },
    h("div", { class: "trig" },
      h("div", null, chips, h("div", { class: "map-legend", style: "margin:10px 0 8px" },
        h("span", null, h("i", { class: "dia", style: "background:#fd583a" }), "Dealer lot theft"),
        h("span", null, h("i", { class: "dia", style: "background:#c98a12" }), "Car theft"),
        h("span", null, h("i", { class: "dia", style: "background:#8d8d86" }), "Not built"),
        h("span", { class: "sep" }, "Dealers:"),
        Object.entries(PRIO).map(([l, [, c]]) => h("span", null, h("i", { class: "dot", style: "background:" + c }), l))), list),
      h("div", null, mapEl))));

  let map, layer, near;
  const FILTERS = [["all", "All"], ["dealer_lot", "Dealer lots"], ["vehicle_theft", "Car thefts"], ["new", "To review"]];
  const shown = () => incs.filter(i => filter === "all" || i.kind === filter || i.status === filter);
  function drawChips() {
    chips.replaceChildren(...FILTERS.map(([k, l]) => h("button", { class: "chip" + (filter === k ? " lot" : ""), onclick: () => { filter = k; drawList(); drawChips(); } },
      l, h("i", null, String(incs.filter(i => k === "all" || i.kind === k || i.status === k).length)))));
  }
  function drawMarkers() {
    if (layer) layer.remove();
    layer = L.layerGroup(shown().filter(i => i.lat != null).map(i => incidentMarker(i, () => select(i.id), i.id === sel))).addTo(map);
  }
  function drawList() {
    const items = shown();
    list.replaceChildren(...(items.length ? items.map(card) : [h("div", { class: "card empty" }, "Nothing here.")]));
    if (map) drawMarkers();
  }
  function card(i) {
    const on = sel === i.id;
    const c = h("article", { class: "inc" + (on ? " on" : ""), onclick: e => { if (!on && !e.target.closest("a")) select(i.id); } },
      h("div", { class: "inc-top" }, kindChip(i.kind, i.kind_label), h("span", { class: "small muted" }, `${STATUS[i.status] || i.status} · ${day(i.incident_date)}`)),
      h("h4", null, ext(i.url, i.title)),
      h("div", { class: "where" }, `${i.city || "?"}, ${i.state || "?"} · ${i.outlet || ""}`, i.precision === "city" ? " · town level" : ""),
      h("div", { class: "inc-foot" },
        h("span", { class: "n" }, i.dealers, h("small", null, `dealers within ${i.radius_mi || STATE.radius} mi`)),
        i.dealers ? h("a", { href: `#/prospects?trigger=${i.id}`, class: "small" }, "See them in Prospects →") : null));
    if (on) c.append(h("div", { class: "detail" }, h("div", { class: "small muted", style: "margin-top:12px" }, "Loading…")));
    return c;
  }
  async function select(iid) {
    sel = iid;
    history.replaceState(null, "", `#/triggers/${iid}`);
    drawList();
    const inc = incs.find(i => i.id === iid);
    const full = await api.get(`/api/incident/${iid}`);
    const slot = list.querySelector(".inc.on .detail");
    if (!slot) return;
    slot.replaceChildren(...[
      inc.hook ? h("div", { class: "hook" }, h("b", null, "What we tell dealers"), `${(inc.when_text || "").replace(/^./, c => c.toUpperCase())}, ${inc.hook}.`) : null,
      inc.status === "new" || inc.status === "failed" ? review(inc) : null,
      full.dealers.length ? h("div", { style: "margin-top:10px" },
        full.dealers.slice(0, 12).map(d => h("a", { class: "mini", href: "#/account/" + d.id }, ring(d.score, d.priority),
          h("div", { style: "min-width:0" }, h("div", { class: "nm" }, d.name, d.is_victim ? h("span", { class: "victim" }, "hit") : null),
            h("div", { class: "small muted" }, `${d.distance_here} mi · ${d.phone || "no phone"}`)),
          h("span", { class: "prio " + prioCls(d.priority) }, d.priority))),
        full.dealers.length > 12 ? h("a", { class: "small", href: `#/prospects?trigger=${iid}` }, `All ${full.dealers.length} in Prospects →`) : null) : null].filter(Boolean));
    if (near) near.remove();
    if (inc.lat != null) {
      const circle = L.circle([inc.lat, inc.lon], { radius: (inc.radius_mi || STATE.radius) * MILE, color: "#fd583a", weight: 1, fillOpacity: 0.05 });
      near = L.layerGroup([circle, ...full.dealers.filter(d => d.lat != null).map(dealerMarker)]).addTo(map);
      map.fitBounds(circle.getBounds(), { padding: [20, 20] });
    }
  }
  function review(inc) {
    const f = {};
    const inp = (k, label, val, type) => h("label", null, label, f[k] = h("input", { type: type || "text", value: val ?? "" }));
    const kind = h("select", null, ["dealer_lot", "vehicle_theft", "other"].map(k => h("option", { value: k, selected: inc.kind === k }, k === "dealer_lot" ? "Dealer lot theft" : k === "vehicle_theft" ? "Car theft" : "Other")));
    const save = async status => {
      try {
        const body = Object.fromEntries(Object.entries(f).map(([k, el]) => [k, el.value]));
        body.kind = kind.value;
        if (status) body.status = status;
        await api.post(`/api/incident/${inc.id}`, body);
        toast(status === "approved" ? "Approved. Finding dealers now (2 to 10 minutes)." : status === "rejected" ? "Rejected" : "Saved");
        incs = await api.get("/api/incidents"); drawList(); if (status !== "rejected") select(inc.id);
      } catch (e) { toast(e.message, true); }
    };
    return h("div", { class: "review" },
      inc.notes ? h("div", { class: "small", style: "color:var(--acc-ink)" }, inc.notes) : null,
      inp("hook", "One line hook (reads after the 'when')", inc.hook),
      h("div", { class: "row2" }, inp("when_text", "When", inc.when_text), inp("incident_date", "Date", inc.incident_date, "date")),
      h("div", { class: "row3" }, inp("address", "Street address", inc.address), inp("city", "City", inc.city), inp("state", "State", inc.state)),
      h("div", { class: "row2" }, inp("victim_name", "Business that was hit", inc.victim_name), h("label", null, "Kind", kind)),
      inp("subject_seed", "Email subject (2 to 6 lowercase words)", inc.subject_seed),
      h("div", { class: "toolbar", style: "margin:4px 0 0" },
        h("button", { class: "btn primary", onclick: () => save("approved") }, "Approve, find dealers"),
        h("button", { class: "btn", onclick: () => save() }, "Save"),
        h("button", { class: "btn danger", onclick: () => save("rejected") }, "Reject")));
  }
  drawChips(); drawList();
  afterRender(() => {
    map = makeMap(mapEl);
    drawMarkers();
    const pts = incs.filter(i => i.lat != null).map(i => [i.lat, i.lon]);
    if (pts.length) map.fitBounds(pts, { padding: [40, 40], maxZoom: 9 });
    if (sel) select(sel);
  });
  if (incs.some(i => ["approved", "building"].includes(i.status))) {
    TIMERS.push(setInterval(async () => {
      const fresh = await api.get("/api/incidents");
      if (JSON.stringify(fresh.map(i => [i.id, i.status, i.dealers])) !== JSON.stringify(incs.map(i => [i.id, i.status, i.dealers]))) {
        incs = fresh; await loadState(); drawList(); if (sel) select(sel);
      }
    }, 10000));
  }
}

// ---------------------------------------------------------------- 02 prospects
async function prospects(root, _id, params) {
  const rows = await api.get("/api/prospects");
  let tab = params.tab || "All", q = params.q || "", st = "", stage = "", hasEmail = false, hasGM = false;
  let trig = params.trigger ? +params.trigger : null, trigIds = null, trigInc = null;
  if (trig) { const inc = await api.get(`/api/incident/${trig}`); trigInc = inc; trigIds = new Set(inc.dealers.map(d => d.id)); }
  const TABS = ["All", "Hot", "Warm", "Nurture", "Closed"];
  const inTab = (r, t) => t === "All" || (t === "Closed" ? !PRIO[r.priority] : r.priority === t);
  const count = t => rows.filter(r => inTab(r, t)).length;
  root.append(band({
    no: "02", label: "Prospects", title: "Who do we call first?",
    answer: `<b>${rows.length} dealers</b>, each scored on the theft near them, how recent it is, the size of the lot and how easy they are to reach. Work down from the top as far as your day allows.`,
    kpis: [
      { l: "Hot, 65+", v: count("Hot"), hot: true }, { l: "Warm, 45 to 64", v: count("Warm") }, { l: "Nurture", v: count("Nurture") },
      { l: "Have an email", v: rows.filter(r => r.email).length }, { l: "GM named", v: rows.filter(r => r.contact).length },
      { l: "Phone listed", v: rows.filter(r => r.phone).length },
    ],
  }));
  const tabs = h("div", { class: "tabs" });
  const listBox = h("div", { class: "plist" });
  const states = [...new Set(rows.map(r => r.state).filter(Boolean))].sort();
  const search = h("input", { type: "search", placeholder: "Search dealer, GM, city", value: q, style: "min-width:240px", oninput: e => { q = e.target.value.toLowerCase(); draw(); } });
  const exportBtn = h("a", { class: "pill", href: "#" }, "Export CSV");
  root.append(h("div", { class: "page" },
    trigInc ? h("div", { class: "card", style: "margin-bottom:14px;display:flex;justify-content:space-between;align-items:center;gap:12px" },
      h("div", null, kindChip(trigInc.kind), " ", h("b", null, `${trigInc.city}, ${trigInc.state}`), ` · ${trigInc.dealers.length} dealers within ${trigInc.radius_mi} mi · `, ext(trigInc.article_url || trigInc.url, trigInc.title)),
      h("a", { class: "btn sm", href: "#/prospects" }, "Show all dealers")) : null,
    tabs,
    h("div", { class: "toolbar" }, search,
      h("select", { onchange: e => { st = e.target.value; draw(); } }, h("option", { value: "" }, "All states"), states.map(s => h("option", { value: s }, s))),
      h("select", { onchange: e => { stage = e.target.value; draw(); } }, h("option", { value: "" }, "Any stage"), STATE.stages.map(s => h("option", { value: s }, s))),
      h("label", { class: "small" }, h("input", { type: "checkbox", onchange: e => { hasEmail = e.target.checked; draw(); } }), " Has email"),
      h("label", { class: "small" }, h("input", { type: "checkbox", onchange: e => { hasGM = e.target.checked; draw(); } }), " GM named"),
      h("span", { class: "grow" }),
      h("button", { class: "btn", onclick: addDealer }, "+ Add dealer"), exportBtn),
    listBox));

  async function addDealer() {
    const name = prompt("Dealer name");
    if (!name) return;
    const { id } = await api.post("/api/account", { name });
    if (id) go("#/account/" + id);
    else toast("Added. It shows up after the laptop's next sync, in about 2 minutes.");
  }
  function match(r) {
    if (!inTab(r, tab)) return false;
    if (trigIds && !trigIds.has(r.id)) return false;
    if (st && r.state !== st) return false;
    if (stage && r.stage !== stage) return false;
    if (hasEmail && !r.email) return false;
    if (hasGM && !r.contact) return false;
    if (q && !`${r.name} ${r.city} ${r.contact?.name || ""} ${r.email}`.toLowerCase().includes(q)) return false;
    return true;
  }
  function row(r) {
    const t = r.trigger;
    const why = r.factors.filter((f, i) => !(t && i === 0)).filter(f => f[1] !== 0).slice(0, 3);
    return h("div", { class: "prow", role: "link", tabindex: 0, style: "cursor:pointer",
      onclick: e => { if (!e.target.closest("a")) go("#/account/" + r.id); }, onkeydown: e => { if (e.key === "Enter") go("#/account/" + r.id); } },
      h("div", { style: "display:grid;justify-items:center;gap:4px" }, ring(r.score, r.priority), h("span", { class: "prio " + prioCls(r.priority) }, PRIO[r.priority] ? r.priority : "closed")),
      h("div", { style: "min-width:0" },
        h("div", { class: "nm" }, r.name, r.is_victim ? h("span", { class: "victim" }, "hit") : null),
        h("div", { class: "sub" }, [`${r.city || ""}, ${r.state || ""}`, r.brand ? `${r.brand} franchise` : r.category, r.reviews ? `${r.rating ? r.rating + "★ " : ""}${r.reviews} reviews` : null].filter(Boolean).join(" · ")),
        h("div", { class: "links" }, ext(r.website, "Website"), ext(r.google, "Google"), ext(r.maps_url, "Map"), ext(r.facebook, "Facebook"))),
      h("div", { class: "why" },
        t ? h("div", { class: "chips" }, h("a", { class: "chip " + (t.kind === "dealer_lot" ? "lot" : "car"), href: t.url, target: "_blank", rel: "noopener noreferrer" },
          `${t.kind_label} · ${t.distance} mi · ${day(t.date)} ↗`), r.triggers > 1 ? h("span", { class: "chip" }, `+${r.triggers - 1} more nearby`) : null) : h("span", { class: "small muted" }, "No theft linked"),
        t ? h("div", { class: "t", title: t.title }, t.title) : null,
        h("div", { class: "chips" }, why.map(([l, p]) => h("span", { class: "chip" + (p < 0 ? " neg" : "") }, h("i", null, (p > 0 ? "+" : "") + p), l)))),
      h("div", { class: "reach" },
        r.contact ? h("div", { class: "gm" }, r.contact.name, h("span", { class: "muted", style: "font-weight:400" }, " · " + (r.contact.title || ""))) : h("div", { class: "muted" }, "Ask for the GM"),
        telLink(r.phone) || h("span", { class: "muted" }, "no phone"), mailLink(r.email)),
      h("div", { style: "display:grid;gap:6px;justify-items:start" }, stagePill(r.stage), r.next_action ? h("span", { class: "small muted" }, r.next_action) : null));
  }
  function draw() {
    tabs.replaceChildren(...TABS.map(t => h("button", { class: "tab" + (tab === t ? " on" : ""), onclick: () => { tab = t; draw(); } }, t, h("b", null, String(rows.filter(r => inTab(r, t) && (!trigIds || trigIds.has(r.id))).length)))));
    const shown = rows.filter(match);
    exportBtn.href = "api/export.csv?ids=" + shown.map(r => r.id).join(",");
    exportBtn.textContent = `Export ${shown.length} to CSV`;
    listBox.replaceChildren(
      h("div", { class: "prow head" }, h("span", null, "Score"), h("span", null, "Dealer"), h("span", null, "Why now"), h("span", null, "Reach"), h("span", null, "Stage")),
      ...(shown.length ? shown.slice(0, 400).map(row) : [h("div", { class: "empty" }, "No dealers match.")]));
  }
  draw();
}

// ---------------------------------------------------------------- account
async function account(root, id) {
  const a = await api.get(`/api/account/${id}`);
  const t = a.trigger;
  const reload = () => route();
  const stageSel = h("select", { onchange: async e => { await api.post(`/api/account/${a.id}`, { stage: e.target.value }); toast("Stage: " + e.target.value); reload(); } },
    STATE.stages.map(s => h("option", { value: s, selected: s === a.stage }, s)));
  root.append(band({
    no: "Account", label: a.priority,
    title: h("span", null, a.name, a.is_victim ? h("span", { class: "victim", style: "font-size:13px;vertical-align:6px" }, "their lot was hit") : null),
    answer: esc([a.address || `${a.city || ""}, ${a.state || ""}`, a.brand ? `${a.brand} franchise` : a.category, a.reviews ? `${a.rating ? a.rating + "★ from " : ""}${a.reviews} Google reviews` : null].filter(Boolean).join(" · ")) +
      ` · <b>${esc(theirTime(a.tz))}</b> there now`,
    right: h("div", { class: "acct-side" }, ring(a.score, a.priority, "big", "#2c2c29"), stageSel),
  }));
  $(".band", root).append(h("div", { class: "acct-links" },
    ext(t?.url, "The news story"), ext(a.website, "Website"), ext(a.google, "Google"), ext(a.maps_url, "Google Maps"),
    ext(a.facebook, "Facebook"), ext(a.instagram, "Instagram"), ext(a.linkedin, "LinkedIn"), ext(a.gm_search, "Find the GM")));

  // left column
  const why = h("div", { class: "card" }, h("h3", null, "Why now"),
    a.all_triggers.length ? a.all_triggers.map(x => h("div", { class: "trow" },
      h("div", { class: "chips", style: "margin-bottom:6px" }, kindChip(x.kind, x.kind_label), h("span", { class: "chip" }, `${x.distance} mi away`), h("span", { class: "chip" }, day(x.incident_date))),
      h("a", { class: "h ext", href: x.url, target: "_blank", rel: "noopener noreferrer" }, x.title), h("span", { class: "small muted" }, " · " + (x.outlet || "")),
      x.hook ? h("div", { class: "small", style: "margin-top:4px;color:var(--ink-2)" }, `${(x.when_text || "").replace(/^./, c => c.toUpperCase())}, ${x.hook}.`) : null))
      : h("p", { class: "muted" }, "No theft linked to this dealer yet."),
    a.lat != null ? h("div", { class: "minimap", id: "minimap" }) : null);
  const score = h("div", { class: "card" }, h("h3", null, "Score", h("span", { class: "prio " + prioCls(a.priority) }, a.priority)),
    a.factors.map(([l, p]) => h("div", { class: "factor" }, h("span", null, l), h("b", { class: p < 0 ? "neg" : "" }, (p > 0 ? "+" : "") + p))),
    h("div", { class: "factor total" }, h("span", null, "Total, out of 100"), h("b", null, String(a.score))));
  const say = h("div", { class: "card" }, h("h3", null, "What to say"));
  if (a.copy) {
    const tabs = [["Call script", () => [h("div", { class: "opener" }, a.copy.opener), h("div", { class: "script", html: md(a.copy.script) })]]];
    a.copy.emails.forEach(e => tabs.push([e.label.split(":")[0], () => [
      h("div", { class: "subj" }, "To ", h("b", null, a.copy.to || "(no email yet: get it on the call)"), " · Subject ", h("b", null, e.subject)),
      h("div", { class: "copy" }, e.body),
      h("div", { class: "toolbar", style: "margin-top:10px" }, h("button", { class: "btn sm", onclick: () => copy(e.body) }, "Copy body"),
        a.copy.to ? h("a", { class: "btn sm", href: `mailto:${a.copy.to}?subject=${encodeURIComponent(e.subject)}&body=${encodeURIComponent(e.body)}` }, "Open in my email") : null,
        h("span", { class: "small muted" }, STATE.mode === "live" ? "The engine sends this on schedule." : "Dry run: send it yourself, or set up an inbox."))]]));
    if (a.is_victim) tabs.push(["Email", () => [h("p", { class: "muted" }, "Their own lot was hit, so this one is a phone call only: no automated emails and no LinkedIn note. If they ask for something in writing, write it yourself after the call.")]]);
    else tabs.push(["LinkedIn", () => [h("div", { class: "copy" }, a.copy.linkedin), h("div", { class: "toolbar", style: "margin-top:10px" },
      h("button", { class: "btn sm", onclick: () => copy(a.copy.linkedin) }, "Copy note"), ext(a.contact?.linkedin || a.gm_search, "Find them"))]]);
    const bar = h("div", { class: "tabs" }), body = h("div");
    const show = i => { bar.querySelectorAll(".tab").forEach((b, j) => b.classList.toggle("on", i === j)); body.replaceChildren(...tabs[i][1]()); };
    bar.append(...tabs.map(([l], i) => h("button", { class: "tab", onclick: () => show(i) }, l)));
    say.append(bar, body); show(0);
  } else say.append(h("p", { class: "muted" }, "Link a theft to this dealer to get the script and emails."));

  // right column
  const p = a.plan, w = callWindow(a.tz);
  const plan = h("div", { class: "card plan" }, h("h3", null, "How to reach them"),
    h("div", { class: "big" }, p.channel === "Phone" ? telLink(a.phone) : p.channel === "Email" ? mailLink(a.email) : "No phone or email yet"),
    h("div", { class: "small muted", style: "margin-top:4px" }, "Ask for ", h("b", null, p.ask_for)),
    h("div", { class: "when" },
      h("span", null, "Now there"), h("span", { class: w.open ? "good-now" : "" }, `${theirTime(a.tz)} ${zoneName(new Date(), a.tz)}` + (w.open ? " · good time to call" : "")),
      h("span", null, "Best window"), h("span", null, `${fmtD(w.start, a.tz)}, ${fmtT(w.start, a.tz)} to ${fmtT(w.end, a.tz)} ${zoneName(w.start, a.tz)}`),
      h("span", null, "Your time"), h("span", null, `${fmtD(w.start)}, ${fmtT(w.start)} to ${fmtT(w.end)}`)),
    h("ol", null, p.steps.map(s => h("li", null, s))),
    a.email ? h("div", { class: "small", style: "margin-top:10px" }, "Email: ", mailLink(a.email)) : null);

  let outcome = null;
  const nextDate = h("input", { type: "date" }), nextTime = h("input", { type: "time", value: "10:00" });
  const note = h("textarea", { placeholder: "What happened? Name of the GM, objections, what they use now…" });
  const outs = h("div", { class: "outcomes" }, STATE.outcomes.map(o => h("button", { onclick: e => { outcome = o; outs.querySelectorAll("button").forEach(b => b.classList.toggle("on", b === e.target)); } }, o)));
  const logCall = h("div", { class: "card" }, h("h3", null, "Log a call"), outs, h("div", { class: "form" }, note,
    h("div", { class: "two" }, h("label", null, "Call back / check on (their date)", nextDate), h("label", null, "Their time", nextTime)),
    h("button", { class: "btn primary", onclick: async () => {
      if (!outcome) return toast("Pick an outcome first", true);
      try { await api.post(`/api/account/${a.id}/call`, { outcome, note: note.value, next_date: nextDate.value || null, next_time: nextTime.value }); toast("Logged: " + outcome); reload(); }
      catch (e) { toast(e.message, true); }
    } }, "Save call")));

  const people = h("div", { class: "card" }, h("h3", null, "People"));
  const personForm = (c = {}) => {
    const f = { name: h("input", { type: "text", placeholder: "Name", value: c.name || "" }), title: h("input", { type: "text", placeholder: "Title", value: c.title || (c.id ? "" : "General Manager") }),
      email: h("input", { type: "email", placeholder: "Email", value: c.email || "" }), phone: h("input", { type: "text", placeholder: "Direct phone", value: c.phone || "" }) };
    return h("div", { class: "form", style: "margin-top:10px" }, h("div", { class: "two" }, f.name, f.title), h("div", { class: "two" }, f.email, f.phone),
      h("div", { class: "toolbar", style: "margin:0" }, h("button", { class: "btn primary sm", onclick: async () => {
        const body = Object.fromEntries(Object.entries(f).map(([k, el]) => [k, el.value]));
        if (c.id) body.id = c.id; else body.is_primary = 1;
        try { await api.post(`/api/account/${a.id}/contact`, body); toast("Saved"); reload(); } catch (e) { toast(e.message, true); }
      } }, c.id ? "Save" : "Add person")));
  };
  a.people.forEach(c => {
    const box = h("div", { class: "person" },
      h("div", { style: "min-width:0" }, h("div", { class: "nm" }, c.name || "Store inbox", c.is_primary ? h("span", { class: "chip good", style: "margin-left:8px;padding:3px 7px" }, "primary") : null),
        h("div", { class: "muted small" }, [c.title, c.email_source === "pattern" ? "email guessed from the site's pattern" : null].filter(Boolean).join(" · ")),
        h("div", { class: "links", style: "margin-top:4px" }, mailLink(c.email), telLink(c.phone), c.name ? ext(c.linkedin_url || `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(c.name + " " + a.name)}`, "LinkedIn") : null)),
      c.syncing ? h("span", { class: "small muted" }, "saving…") : h("div", { style: "display:flex;gap:6px;align-items:start" },
        h("button", { class: "btn sm", onclick: () => box.replaceWith(personForm(c)) }, "Edit"),
        !c.is_primary && c.name ? h("button", { class: "btn sm", onclick: async () => { await api.post(`/api/account/${a.id}/contact`, { id: c.id, is_primary: 1 }); reload(); } }, "Make primary") : null,
        h("button", { class: "btn sm danger", onclick: async () => { if (confirm(`Remove ${c.name || c.email}?`)) { await api.post(`/api/contact/${c.id}/delete`); reload(); } } }, "×")));
    people.append(box);
  });
  if (!a.people.length) people.append(h("p", { class: "muted small" }, "Nobody on file. Get the GM's name and email on the first call."));
  people.append(personForm());

  const F = {};
  const fld = (k, label, val) => h("label", null, label, F[k] = h("input", { type: "text", value: val || "" }));
  const details = h("div", { class: "card" }, h("h3", null, "Details"), h("div", { class: "form" },
    h("div", { class: "two" }, fld("phone", "Main phone", a.phone), fld("website", "Website", a.website)),
    fld("address", "Address", a.address),
    h("div", { class: "two" }, fld("facebook", "Facebook", a.facebook), fld("linkedin", "LinkedIn page", a.linkedin)),
    h("div", { class: "two" }, fld("owner", "Owner (who works it)", a.owner), fld("next_action", "Next action", a.next_action)),
    h("label", null, "Notes", F.notes = h("textarea", null, a.notes || "")),
    h("button", { class: "btn primary", onclick: async () => {
      await api.post(`/api/account/${a.id}`, Object.fromEntries(Object.entries(F).map(([k, el]) => [k, el.value]))); toast("Saved"); reload();
    } }, "Save details")));

  const noteBox = h("input", { type: "text", placeholder: "Add a note and press Enter", style: "width:100%", onkeydown: async e => {
    if (e.key === "Enter" && e.target.value.trim()) { await api.post(`/api/account/${a.id}/note`, { text: e.target.value }); reload(); } } });
  const LABEL = { d0_call: "Call 1", d2_call: "Call 2", d7_call: "Call 3", d0_email: "Email 1", d4_email: "Email 2", d10_email: "Email 3", d1_linkedin: "LinkedIn note",
    reply_callback: "Call back: they replied", callback: "Call back", manual: "Call" };
  const timeline = h("div", { class: "card" }, h("h3", null, "Timeline"), noteBox, h("div", { style: "margin-top:8px" },
    a.timeline.map(x => h("div", { class: "tl" + (x.status === "pending" ? " pending" : "") },
      h("span", { class: "at" }, (x.status === "pending" ? "due " : "") + yours(x.at)),
      h("div", null, h("b", null, LABEL[x.step] || (x.kind === "note" ? "Note" : x.kind === "stage" ? "Stage" : x.kind)),
        x.outcome && x.status !== "pending" ? ` · ${x.outcome}` : "", x.status === "skipped" ? " (skipped)" : "",
        x.by_user ? h("span", { class: "small muted" }, ` · ${x.by_user}`) : null,
        x.syncing ? h("span", { class: "small muted" }, " · saved, the laptop applies it at its next sync") : null,
        x.body && ["note", "stage", "call", "reply"].includes(x.kind) ? h("div", { class: "small muted" }, x.body.slice(0, 300)) : null,
        x.status === "pending" && x.kind === "email" ? h("button", { class: "btn sm", style: "margin-left:8px", onclick: async () => { await api.post(`/api/activity/${x.id}`, { status: "skipped", outcome: "skipped by hand" }); reload(); } }, "Skip") : null)))));

  root.append(h("div", { class: "page" }, h("div", { class: "grid2" }, h("div", null, why, score, say), h("div", null, plan, logCall, people, details, timeline))));
  afterRender(() => {
    const el = $("#minimap"); if (!el) return;
    const m = makeMap(el);
    const pin = L.circleMarker([a.lat, a.lon], { radius: 8, color: "#fff", weight: 2, fillColor: "#101010", fillOpacity: 1 }).bindTooltip(a.name).addTo(m);
    const pts = [[a.lat, a.lon]];
    a.all_triggers.forEach(x => { if (x.lat != null) { incidentMarker({ ...x, status: "built" }).addTo(m); pts.push([x.lat, x.lon]); } });
    m.fitBounds(pts, { padding: [30, 30], maxZoom: 13 });
    pin.bringToFront();
  });
}

// ---------------------------------------------------------------- 03 pipeline
async function pipeline(root) {
  const rows = await api.get("/api/prospects");
  const f = STATE.funnel;
  root.append(band({
    no: "03", label: "Pipeline", title: "Where is every dealer in the deal?",
    answer: `<b>${f.Connected}</b> talking to us, <b>${f["Check booked"]}</b> camera check${f["Check booked"] === 1 ? "" : "s"} booked, <b>${f.Won}</b> won. Follow ups due first, in your time. Logging a call moves the card; you can also drag it.`,
    kpis: ["Dialed", "Connected", "Check booked", "Watching", "Won"].map((k, i) => ({ l: k, v: f[k], hot: k === "Won" })),
  }));
  const board = h("div", { class: "board" });
  root.append(h("div", { class: "page" }, board));
  const CAP = 60;
  const STEP = { d0_call: "Call 1", d2_call: "Call 2", d7_call: "Call 3", callback: "Call back", reply_callback: "Call back: they replied" };
  const next = r => (r.next_action ? { what: r.next_action, at: r.next_action_at }
    : r.stage !== "New" && r.next_call ? { what: STEP[r.next_call.step] || "Call", at: r.next_call.at } : null);
  for (const s of STATE.stages) {
    const items = rows.filter(r => r.stage === s)
      .sort((x, y) => ((next(x) || {}).at || "9").localeCompare((next(y) || {}).at || "9") || y.score - x.score);
    const col = h("div", { class: "col", ondragover: e => { e.preventDefault(); col.classList.add("over"); }, ondragleave: () => col.classList.remove("over"),
      ondrop: async e => {
        e.preventDefault(); col.classList.remove("over");
        const did = e.dataTransfer.getData("text/plain");
        await api.post(`/api/account/${did}`, { stage: s }); toast("Moved to " + s); route();
      } },
      h("h4", null, s, h("span", null, String(items.length))),
      items.slice(0, CAP).map(r => h("a", { class: "kcard", href: "#/account/" + r.id, draggable: "true", ondragstart: e => e.dataTransfer.setData("text/plain", r.id) },
        h("div", { class: "nm" }, r.name), ring(r.score, r.priority),
        h("div", { class: "sub" }, r.trigger ? `${r.trigger.kind_label} ${r.trigger.distance} mi · ${r.city}` : r.city || ""),
        next(r) ? h("div", { class: "due" + (next(r).at && utc(next(r).at) <= new Date() ? " late" : "") },
          next(r).what, next(r).at ? ` · ${yours(next(r).at)}` : "") : null)),
      items.length > CAP ? h("a", { class: "more", href: "#/prospects" }, `+${items.length - CAP} more in Prospects`) : null);
    board.append(col);
  }
}

// ---------------------------------------------------------------- 04 playbook
async function playbook(root) {
  root.append(band({ no: "04", label: "Playbook", title: "How do we win a dealer?",
    answer: "Call first, about a real theft near their lot. Email backs the call. The offer is a <b>free camera check, then 7 free nights</b> of live overnight watch on the cameras they already have." }));
  const card = (title, ...body) => h("div", { class: "card" }, h("h3", null, title), ...body);
  const jobs = STATE.jobs || {};
  const job = (k, label, help) => h("div", { style: "display:flex;justify-content:space-between;align-items:center;gap:10px;padding:8px 0;border-top:1px solid var(--line-2)" },
    h("div", null, h("b", null, label), h("div", { class: "small muted" }, help)),
    h("button", { class: "btn sm", disabled: jobs[k] === "running", onclick: async () => { await api.post(`/api/jobs/${k}`); toast(label + ": started"); await loadState(); route(); } },
      jobs[k] === "running" ? "Running…" : "Run"));
  root.append(h("div", { class: "page" }, h("div", { class: "pb" },
    card("1. Phone first, email second",
      h("p", null, h("b", null, "Phone. "), "A GM lives on the floor and on the phone, not in the inbox. Google lists a number for almost every store, while a GM's own email is published for few. The theft is news this week, and a call this week lands."),
      h("p", null, h("b", null, "Who. "), "Ask for the General Manager by name. No name yet? Ask the front desk who runs the store, log it, and call back. At small lots the owner answers."),
      h("p", null, h("b", null, "Email. "), "It backs the call: send the news link right after you speak, or when they say \"send me something\". Emails to a store inbox ask to be passed to the GM."),
      h("p", null, h("b", null, "LinkedIn. "), "Franchise stores with a named GM: connect the day after the first call."),
      h("p", null, h("b", null, "The store that was hit. "), "Call only, kindly. They feel the problem most, so they are the warmest lead on the map.")),
    card("2. When to call",
      h("table", { class: "tbl" }, h("tr", null, h("th", null, "Their zone"), h("th", null, "Their time"), h("th", null, "Your time")),
        [["Eastern", "America/New_York"], ["Central", "America/Chicago"], ["Mountain", "America/Denver"], ["Pacific", "America/Los_Angeles"]]
          .map(([zone, tz]) => { const w = callWindow(tz);
            return h("tr", null, h("td", null, zone), h("td", null, `${fmtT(w.start, tz)} to ${fmtT(w.end, tz)}`), h("td", null, h("b", null, `${fmtT(w.start)} to ${fmtT(w.end)}`))); })),
      h("p", { class: "small muted", style: "margin-top:10px" }, "Weekdays, after the morning sales meeting and before the lunch rush. A second window is 2 to 4 PM their time. Skip Saturday, their busiest day, and the last 3 days of the month, when the floor is pushing numbers.")),
    card("3. What to say",
      h("div", { class: "opener", style: "font-size:15px" }, "\"Hi [first name], Aniruddha with WeWatch. Did you hear about the dealer lot theft in Lexington on Dec 4?\""),
      h("p", null, h("b", null, "Then stop talking. "), "Let them answer, then say what happened and how far it was from their lot."),
      h("p", null, h("b", null, "The hinge. "), "\"Most stores have cameras, and cameras tell you what happened the next morning. We watch them live overnight, on the cameras you already have, so someone sees it while it can still be stopped.\""),
      h("p", null, h("b", null, "The ask. "), "\"Can we do a free camera check with you this week? Then we watch your lot for 7 nights at no cost, and you decide after.\""),
      h("p", { class: "small muted" }, "Written with the founder cold email rules: every sentence true and checkable, their words, the real story linked with the real distance, one easy ask. No fake \"Re:\", no invented numbers.")),
    card("4. The 10 day cadence",
      h("table", { class: "tbl" }, [["Day 0", "Call (voicemail if no answer) and Email 1: the story and the link"], ["Day 1", "LinkedIn note, franchise stores with a named GM"],
        ["Day 2", "Call 2"], ["Day 4", "Email 2: what has been reported near them"], ["Day 7", "Call 3"], ["Day 10", "Email 3: the last note"]]
        .map(([d, w]) => h("tr", null, h("td", null, h("b", null, d)), h("td", null, w)))),
      h("p", { class: "small muted", style: "margin-top:10px" }, "Any reply stops the sequence and puts a call back at the top of its Pipeline stage. \"Stop\" or \"remove me\" marks them do not contact for good.")),
    card("5. How the score works",
      h("table", { class: "tbl" }, [["The theft", "Their own lot 45; dealer lot theft 35 / 28 / 20 within 1 / 2.5 / 5 mi; car theft 22 / 16 / 10"], ["How recent", "15 within 3 days, 10 within 7, 5 within 15"],
        ["Repeat area", "5 for each other theft nearby, up to 10"], ["Lot size", "Franchise 15; 100+ Google reviews 10; 30+ reviews 5; else 2"],
        ["Reachable", "GM named 6; direct email 6 (store inbox 3); phone 3; nothing at all −10"], ["Bucket", "65+ hot · 45 to 64 warm · below 45 nurture. You decide how many to call each day."]]
        .map(([k, v]) => h("tr", null, h("td", null, h("b", null, k)), h("td", null, v))))),
    card("6. Engine",
      h("p", { class: "small" }, `Email: `, h("b", null, STATE.mode === "live" ? `live, ${STATE.inboxes} inbox(es)` : "dry run (nothing is sent)"), ` · Story reader: ${STATE.reader} · Radius ${STATE.radius} mi · News window ${STATE.days} days`,
        !STATE.physical_address ? h("span", { style: "color:var(--acc-ink)" }, " · add your business address in settings.toml before going live") : null),
      job("discover", "Find new thefts", "Search the news now (it also runs every 2 hours with start.bat)."),
      job("build", "Find dealers for approved thefts", "Google Maps within the radius, then each dealer's website."),
      job("enrich", "Re read dealer websites", "Look again for GMs, emails and social pages."),
      h("div", { class: "log", style: "margin-top:10px" }, (STATE.log || []).join("\n") || "No log yet.")))));
}
