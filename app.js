/* Golfer Survey: Dream 18 prototype.
   All votes live in localStorage until the database is connected. */
(() => {
  "use strict";

  const SITE = "https://www.golfer-survey.com/";
  // Supabase: publishable key is meant to be public; tables are locked by RLS,
  // the browser can only call the submit_ballot / get_results functions.
  const DB_URL = "https://egoosfcoidhpbbviqopa.supabase.co";
  const DB_KEY = "sb_publishable_EF5qEI1k5kdjpA6yk52G3w_A4GWZhMA";
  const rpc = (fn, body) => fetch(`${DB_URL}/rest/v1/rpc/${fn}`, {
    method: "POST", headers: { apikey: DB_KEY, "Content-Type": "application/json" }, body: JSON.stringify(body || {}),
  }).then(async (r) => { const t = await r.text(); if (!r.ok) throw new Error(t); return t ? JSON.parse(t) : null; });
  const KEY = "gs_dream18_v2"; // bumped 2026-12-14 after clearing test votes: every browser starts fresh
  // Counties offered at sign-up. A county goes live automatically once its courses are in data/courses.json.
  const COUNTIES = [
    { id: "Palm Beach", name: "Palm Beach County" },
    { id: "Broward", name: "Broward County" },
    { id: "Miami-Dade", name: "Miami-Dade County" },
    { id: "Martin", name: "Martin County" },
  ];
  const ACCESS = [{ id: "public", name: "Public courses" }, { id: "private", name: "Private courses" }];
  const countyName = (id) => (COUNTIES.find((c) => c.id === id) || { name: id || "" }).name;
  const region = () => countyName(S.county) || "South Florida";
  const app = document.getElementById("app");
  const nav = document.getElementById("topnav");

  let COURSES = [];
  let S = load();

  // ---------- storage ----------
  function blank() {
    return { user: null, county: null, access: "public", mode: "course", curHole: 1,
             favs: {}, ratings: {}, flags: {}, submittedAt: null, surveys: {}, byCounty: {} };
  }
  function load() {
    try {
      const st = Object.assign(blank(), JSON.parse(localStorage.getItem(KEY)) || {});
      // "none" and "dog" course flags were retired; only "never" remains
      Object.keys(st.flags).forEach((k) => { if (st.flags[k] !== "never") delete st.flags[k]; });
      if (st.user && !st.county) st.county = "Palm Beach"; // voted before counties existed
      if (st.access !== "public" && st.access !== "private") st.access = "public";
      delete st.area;
      return st;
    }
    catch (e) { return blank(); }
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* private mode: keep in memory */ }
  }

  // ---------- helpers ----------
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ord = (n) => n + ([11, 12, 13].includes(n % 100) ? "th" : ({ 1: "st", 2: "nd", 3: "rd" }[n % 10] || "th"));
  const holeName = (n) => n === 1 ? "opening hole" : n === 18 ? "finishing hole" : `${ord(n)} hole`;
  const courseById = (id) => COURSES.find((c) => c.id === id);
  const fmt = (n) => n.toLocaleString("en-US");
  const favCount = () => Object.keys(S.favs).length;

  function visibleCourses() {
    return COURSES.filter((c) => c.county === S.county && c.access === S.access);
  }
  const liveCount = (county, access) => COURSES.filter((c) => c.county === county && c.access === access).length;
  // Each county keeps its own ballot, Top 5 picks and "never played" ticks.
  function switchCounty(county, access) {
    if (county === S.county && access === S.access) return;
    if (S.county) S.byCounty[S.county + "|" + S.access] = { favs: S.favs, surveys: S.surveys, flags: S.flags, submittedAt: S.submittedAt };
    const saved = S.byCounty[county + "|" + access] || { favs: {}, surveys: {}, flags: {}, submittedAt: null };
    Object.assign(S, saved, { county, access, curHole: 1 });
    save();
  }
  function toast(msg) {
    const t = document.createElement("div");
    t.className = "toast"; t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(() => t.remove(), 2600);
  }
  // Rule: one favorite per hole number. Replacing an existing pick needs confirmation.
  async function setFav(n, courseId) {
    const prev = S.favs[n];
    if (prev === courseId) { delete S.favs[n]; save(); return true; }
    if (prev) {
      const ok = await confirmSwap(n, courseById(prev), courseById(courseId));
      if (!ok) return false;
    }
    S.favs[n] = courseId;
    delete S.ratings[`${courseId}-${n}`];
    delete S.flags[courseId]; // picking a favorite means they've played it
    save();
    if (prev) toast(`#${n} is now ${courseById(courseId).name}`);
    return true;
  }
  function confirmSwap(n, from, to) {
    return new Promise((resolve) => {
      const h = (c) => c.holes[n - 1];
      const wrap = document.createElement("div");
      wrap.className = "modal-bg";
      wrap.innerHTML = `
        <div class="modal" role="dialog" aria-modal="true" aria-labelledby="mtitle">
          <h3 id="mtitle">Change your #${n} pick?</h3>
          <p>You already picked <b>${esc(from.name)}</b> (${h(from).yards} yd par ${h(from).par}) as your favorite ${holeName(n)}.
             You can only have one favorite per hole.</p>
          <p>Switch to <b>${esc(to.name)}</b> (${h(to).yards} yd par ${h(to).par})?</p>
          <div class="modal-btns">
            <button class="btn secondary" data-a="keep">Keep ${esc(from.name)}</button>
            <button class="btn" data-a="swap">Switch to ${esc(to.name)}</button>
          </div>
        </div>`;
      const done = (v) => { wrap.remove(); document.removeEventListener("keydown", onKey); resolve(v); };
      const onKey = (e) => { if (e.key === "Escape") done(false); };
      wrap.addEventListener("click", (e) => {
        if (e.target === wrap) return done(false);
        const b = e.target.closest("button"); if (b) done(b.dataset.a === "swap");
      });
      document.addEventListener("keydown", onKey);
      document.body.appendChild(wrap);
      wrap.querySelector('[data-a="swap"]').focus();
    });
  }
  function progressHtml() {
    const n = favCount();
    return `<div class="progress"><span><b>${n}</b> of 18 holes picked</span>
      <div class="bar"><span style="width:${(n / 18) * 100}%"></span></div></div>`;
  }

  // ---------- routing ----------
  function go(hash) { if (location.hash !== hash) location.hash = hash; else render(); }
  window.addEventListener("hashchange", render);

  function render() {
    const route = (location.hash || "#home").slice(1);
    nav.hidden = !S.user;
    if (!S.user && route !== "home") {
      try { sessionStorage.setItem("gs_next", "#" + route); } catch (e) { /* ignore */ }
      return renderHome();
    }
    window.scrollTo(0, 0);
    if (!S.user) return renderHome();
    if (route === "where" || !S.county) return renderWhere();
    if (route === "menu") return renderMenu();
    const sm = route.match(/^s\/([a-z0-9-]+)(\/results)?$/);
    if (sm && surveyById(sm[1])) return sm[2] ? renderSurveyResults(sm[1]) : renderSurvey(sm[1]);
    if (route === "setup") return renderSetup();
    if (route === "vote") return S.mode === "hole" ? renderByHole() : renderByCourse();
    if (route === "results") return renderResults();
    return S.user ? renderMenu() : renderHome();
  }

  // ---------- home / registration ----------
  function renderHome() {
    app.innerHTML = `
      <section class="card hero">
        <img class="hero-logo" src="/assets/logo.png" alt="Golfer Survey" width="1000" height="294">
        <h1>Build Your Dream 18</h1>
        <p class="lede">Which course in ${region()} has the best opening hole? The best 6th? The best finisher?
        Pick your favorite hole for every number, #1 through #18, then share your Dream 18 and see how it stacks up.</p>
      </section>
      <form class="card" id="reg" novalidate>
        <h2 style="margin-top:0">Join the survey</h2>
        <label class="field">Name<input name="name" autocomplete="name" required maxlength="60" placeholder="Jason A."></label>
        <label class="field">Email<input name="email" type="email" autocomplete="email" required maxlength="120" placeholder="you@example.com"></label>
        <label class="field">Zip code<input name="zip" inputmode="numeric" autocomplete="postal-code" required maxlength="5" placeholder="33480"></label>
        <p class="error" id="regerr"></p>
        <button class="btn block" type="submit">Start voting</button>
        <p class="muted small">We'll only use your email to send your results and new surveys. No spam.</p>
      </form>`;
    document.getElementById("reg").addEventListener("submit", (e) => {
      e.preventDefault();
      const f = new FormData(e.target);
      const name = f.get("name").trim(), email = f.get("email").trim(), zip = f.get("zip").trim();
      const err = document.getElementById("regerr");
      if (!name) return (err.textContent = "Please enter your name.");
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return (err.textContent = "Please enter a valid email.");
      if (!/^\d{5}$/.test(zip)) return (err.textContent = "Please enter a 5-digit zip code.");
      S.user = { name, email, zip, joinedAt: new Date().toISOString() };
      save();
      let next = "#menu";
      try { next = sessionStorage.getItem("gs_next") || next; sessionStorage.removeItem("gs_next"); } catch (e) { /* ignore */ }
      try { sessionStorage.setItem("gs_next", /^#(s\/[a-z0-9-]+|setup|menu)$/.test(next) ? next : "#menu"); } catch (e) { /* ignore */ }
      go("#where");
    });
  }

  // ---------- where do you play? ----------
  function renderWhere() {
    let county = S.county && liveCount(S.county, S.access) ? S.county : "Palm Beach";
    let access = S.access || "public";
    const first = !S.county;
    const opt = (name, value, label, sub, live, on) => `
      <label class="pick ${live ? "" : "soon"} ${on ? "on" : ""}">
        <input type="radio" name="${name}" value="${esc(value)}" ${on ? "checked" : ""} ${live ? "" : "disabled"}>
        <span class="pick-text"><b>${esc(label)}</b><span>${sub}</span></span>
        ${live ? "" : '<span class="menu-status">Coming soon</span>'}
      </label>`;
    const draw = () => {
      app.innerHTML = `
        <h1>Where do you play?</h1>
        <p class="lede">Pick your county and the kind of courses you want to vote on. You can change this anytime.</p>
        <div class="card">
          <h2 style="margin-top:0">County</h2>
          <div class="picks" id="county">${COUNTIES.map((c) => {
            const n = liveCount(c.id, access);
            return opt("county", c.id, c.name, n ? `${n} ${access} course${n > 1 ? "s" : ""}` : "Courses being added", n > 0, county === c.id);
          }).join("")}</div>
        </div>
        <div class="card">
          <h2 style="margin-top:0">Courses</h2>
          <div class="picks" id="access">${ACCESS.map((a) => {
            const n = COURSES.filter((c) => c.access === a.id).length;
            return opt("access", a.id, a.name, a.id === "public" ? "Open to everyone: municipal, county and daily-fee courses" : "Member clubs", n > 0, access === a.id);
          }).join("")}</div>
        </div>
        <button class="btn block" id="wherego">${first ? "Continue" : "Save"}</button>`;
      app.querySelectorAll('input[name="county"]').forEach((i) => i.addEventListener("change", () => { county = i.value; draw(); }));
      app.querySelectorAll('input[name="access"]').forEach((i) => i.addEventListener("change", () => { access = i.value; draw(); }));
      document.getElementById("wherego").addEventListener("click", () => {
        if (!liveCount(county, access)) return toast("Those courses aren't on the site yet.");
        switchCounty(county, access);
        let next = "#menu";
        try { next = sessionStorage.getItem("gs_next") || next; sessionStorage.removeItem("gs_next"); } catch (e) { /* ignore */ }
        go(next === "#where" ? "#menu" : next);
      });
    };
    draw();
  }

  // ---------- setup ----------
  function renderSetup() {
    app.innerHTML = `
      <h1>Hi ${esc(S.user.name.split(" ")[0])} 👋</h1>
      <p class="lede">Set up your ballot.</p>
      <div class="card">
        <h3>Voting in</h3>
        <p style="margin:6px 0 0"><b>${region()}</b> · ${S.access === "public" ? "Public" : "Private"} courses · <a href="#where">Change</a></p>
        <p class="muted small" id="acc-note"></p>
      </div>
      <div class="card">
        <h3>How do you want to vote?</h3>
        <div class="seg" id="mode">
          <button type="button" data-v="course" aria-pressed="${S.mode === "course"}">By course</button>
          <button type="button" data-v="hole" aria-pressed="${S.mode === "hole"}">By hole</button>
        </div>
        <p class="muted small" id="mode-note"></p>
      </div>
      <button class="btn block" id="startbtn">Let's go</button>`;

    const notes = () => {
      const n = visibleCourses().length;
      document.getElementById("acc-note").textContent = n
        ? `${n} course${n > 1 ? "s" : ""} on the ballot so far.`
        : "No courses on the ballot here yet.";
      document.getElementById("startbtn").disabled = !n;
      document.getElementById("mode-note").textContent = S.mode === "course"
        ? "Open each course and tick the holes that are your favorite for that number."
        : "Go hole by hole: compare every course's #1, then #2, and so on.";
    };
    const wire = (id, key) => document.getElementById(id).addEventListener("click", (e) => {
      const b = e.target.closest("button"); if (!b || b.disabled) return;
      S[key] = b.dataset.v; save();
      document.querySelectorAll(`#${id} button`).forEach((x) => x.setAttribute("aria-pressed", x === b));
      notes();
    });
    wire("mode", "mode"); notes();
    document.getElementById("startbtn").addEventListener("click", () => go("#vote"));
  }

  // ---------- vote: by course ----------
  function renderByCourse() {
    const list = visibleCourses();
    app.innerHTML = `
      <h1>${S.access === "public" ? "Public" : "Private"} courses in ${region()}</h1>
      <p class="muted">Tap a course to see its 18 holes. Pick one favorite for each hole number across all courses.
        <a href="#" id="switch">Switch to voting by hole</a></p>
      ${progressHtml()}
      <div id="courses">${list.map(courseHtml).join("")}</div>
      <button class="btn block" id="done">See my Dream 18</button>`;
    document.getElementById("switch").onclick = (e) => { e.preventDefault(); S.mode = "hole"; save(); render(); };
    document.getElementById("done").onclick = submit;
    document.getElementById("courses").addEventListener("change", onCourseChange);
    document.getElementById("courses").addEventListener("click", onCourseClick);
  }

  function courseHtml(c) {
    const mine = Object.entries(S.favs).filter(([, id]) => id === c.id).length;
    const never = S.flags[c.id] === "never";
    const pill = !never && mine ? `<span class="pill">${mine} pick${mine > 1 ? "s" : ""}</span>` : "";
    return `
      <details class="course ${never ? "never" : ""}" data-id="${c.id}">
        <summary><div><h3>${esc(c.name)}</h3>
          <div class="meta">${esc(c.city)} · Par ${c.par} · ${fmt(c.yards)} yds (${esc(c.tee)} tees)</div></div>
          <div class="sum-right">${pill}
            <button type="button" class="never-btn" role="checkbox" aria-checked="${never}"
              aria-label="Never played ${esc(c.name)}"><span class="box">${never ? "✓" : ""}</span>Never played it</button>
            <span class="chev">›</span></div></summary>
        <div class="course-body">
          <p class="course-note">${esc(c.course_note)}${c.architect && c.architect !== "n/a" ? ` <i>Architect: ${esc(c.architect)}.</i>` : ""}</p>
          ${c.holes.map((h) => holeHtml(c, h)).join("")}
        </div>
      </details>`;
  }
  function holeHtml(c, h) {
    const holder = S.favs[h.number];
    const on = holder === c.id;
    const other = holder && !on ? `<div class="taken">Your #${h.number} pick is ${esc(courseById(holder).name)}. Ticking this will ask before switching.</div>` : "";
    return `
      <div class="hole">
        <div class="head"><span class="num">#${h.number}</span>${h.yards} yard par ${h.par}
          <span class="idx">· Index ${h.handicap}</span></div>
        <p class="desc">${esc(h.description)}</p>
        <label class="check fav ${on ? "on" : ""}"><input type="checkbox" data-fav="${h.number}" ${on ? "checked" : ""}>
          <span>Yes. This is my favorite ${holeName(h.number)} in ${region()}.</span></label>${other}
      </div>`;
  }
  function rerenderCourses(id) {
    // re-render list, keeping open courses open and this one in place
    const card = document.querySelector(`.course[data-id="${id}"]`);
    const y = card ? card.getBoundingClientRect().top : 0;
    const openIds = [...document.querySelectorAll(".course[open]")].map((d) => d.dataset.id);
    renderByCourse();
    openIds.forEach((oid) => { const d = document.querySelector(`.course[data-id="${oid}"]`); if (d && !d.classList.contains("never")) d.open = true; });
    const again = document.querySelector(`.course[data-id="${id}"]`);
    if (again && card) window.scrollBy(0, again.getBoundingClientRect().top - y);
  }
  function toggleNever(id) {
    if (S.flags[id] === "never") { delete S.flags[id]; save(); return; }
    S.flags[id] = "never";
    const removed = Object.keys(S.favs).filter((n) => S.favs[n] === id);
    removed.forEach((n) => delete S.favs[n]);
    Object.keys(S.ratings).filter((k) => k.startsWith(id + "-")).forEach((k) => delete S.ratings[k]);
    Object.values(S.surveys || {}).forEach((sv) => Object.keys(sv.ranks || {}).forEach((r) => {
      if (sv.ranks[r].split(":")[0] === id) { delete sv.ranks[r]; removed.push("rank"); }
    }));
    save();
    if (removed.length) toast(`Removed ${removed.length} pick${removed.length > 1 ? "s" : ""} from ${courseById(id).name}`);
  }
  function onCourseClick(e) {
    const btn = e.target.closest(".never-btn");
    const card = e.target.closest(".course");
    if (!card) return;
    if (btn) {               // the checkbox lives inside <summary>: don't let it open/close the course
      e.preventDefault(); e.stopPropagation();
      toggleNever(card.dataset.id);
      return rerenderCourses(card.dataset.id);
    }
    if (card.classList.contains("never") && e.target.closest("summary")) {
      e.preventDefault();    // greyed-out courses stay closed
      toast("Untick “Never played it” to vote on this course");
    }
  }
  async function onCourseChange(e) {
    const el = e.target, card = el.closest(".course"), id = card.dataset.id;
    if (el.dataset.fav) await setFav(+el.dataset.fav, id); // a cancelled swap just re-renders unchanged
    rerenderCourses(id);
  }

  // ---------- vote: by hole ----------
  function renderByHole() {
    const n = Math.min(18, Math.max(1, S.curHole || 1));
    const list = visibleCourses().filter((c) => S.flags[c.id] !== "never");
    app.innerHTML = `
      <h1>Hole #${n}</h1>
      <p class="muted">Compare every course's ${holeName(n)}. Tap a title for the description.
        <a href="#" id="switch">Switch to voting by course</a></p>
      ${progressHtml()}
      <div class="holenav">${Array.from({ length: 18 }, (_, i) => i + 1).map((k) =>
        `<button type="button" data-h="${k}" class="${k === n ? "cur" : S.favs[k] ? "done" : ""}" aria-label="Hole ${k}">${k}</button>`).join("")}</div>
      <div id="opts">${list.map((c) => optionHtml(c, c.holes[n - 1])).join("")}</div>
      <div class="stepper">
        <button class="btn secondary" id="prev" ${n === 1 ? "disabled" : ""}>‹ Hole ${n - 1 || ""}</button>
        ${n < 18 ? `<button class="btn" id="next">Hole ${n + 1} ›</button>` : `<button class="btn" id="done">See my Dream 18</button>`}
      </div>`;
    const move = (k) => { S.curHole = k; save(); renderByHole(); };
    document.getElementById("switch").onclick = (e) => { e.preventDefault(); S.mode = "course"; save(); render(); };
    document.querySelector(".holenav").onclick = (e) => { const b = e.target.closest("button"); if (b) move(+b.dataset.h); };
    document.getElementById("prev").onclick = () => move(n - 1);
    const nx = document.getElementById("next"); if (nx) nx.onclick = () => move(n + 1);
    const dn = document.getElementById("done"); if (dn) dn.onclick = submit;
    document.getElementById("opts").addEventListener("change", async (e) => {
      const el = e.target, id = el.closest(".option").dataset.id, key = `${id}-${n}`;
      const openIds = [...document.querySelectorAll(".option[open]")].map((d) => d.dataset.id);
      if (el.dataset.v === "fav") await setFav(n, id);
      else {
        if (S.ratings[key] === el.dataset.v) delete S.ratings[key];
        else { S.ratings[key] = el.dataset.v; if (S.favs[n] === id) delete S.favs[n]; }
        save();
      }
      const y = window.scrollY;
      renderByHole();
      openIds.forEach((oid) => { const d = document.querySelector(`.option[data-id="${oid}"]`); if (d) d.open = true; });
      window.scrollTo(0, y);
    });
  }
  function optionHtml(c, h) {
    const n = h.number, fav = S.favs[n] === c.id, r = S.ratings[`${c.id}-${n}`];
    const opt = (v, label, on, cls = "") =>
      `<label class="check ${cls} ${on ? "on" : ""}"><input type="checkbox" data-v="${v}" ${on ? "checked" : ""}><span>${label}</span></label>`;
    return `
      <details class="option ${fav ? "picked" : ""}" data-id="${c.id}">
        <summary><span>${esc(c.name)} <span class="sub">· ${h.yards} yard par ${h.par} · Index ${h.handicap}</span></span>
          <span>${fav ? "★" : "›"}</span></summary>
        <div class="inner">
          <p class="desc">${esc(h.description)}</p>
          ${opt("fav", `Yes. This is my favorite ${holeName(n)} in ${region()}.`, fav, "fav")}
        </div>
      </details>`;
  }

  // ---------- results ----------
  async function submit() {
    if (!favCount()) return toast("Pick at least one favorite hole first.");
    S.submittedAt = new Date().toISOString(); save();
    go("#results");
  }
  // Send the ballot to the database. Latest submission per email wins.
  async function syncBallot() {
    const payload = JSON.stringify([S.favs, S.ratings, S.flags]);
    if (S.syncedPayload === payload) return "saved";
    try {
      await rpc("submit_ballot", { p_name: S.user.name, p_email: S.user.email, p_zip: S.user.zip,
        p_picks: S.favs, p_ratings: S.ratings, p_flags: S.flags });
      S.syncedPayload = payload; S.syncedAt = new Date().toISOString(); save();
      return "saved";
    } catch (e) { console.warn("ballot sync failed", e); return "failed"; }
  }
  function dream() {
    return Array.from({ length: 18 }, (_, i) => {
      const n = i + 1, c = courseById(S.favs[n]);
      return c ? { n, c, h: c.holes[i] } : { n };
    });
  }
  function renderResults() {
    const rows = dream(), picked = rows.filter((r) => r.c);
    const par = picked.reduce((a, r) => a + r.h.par, 0), yds = picked.reduce((a, r) => a + r.h.yards, 0);
    const counts = {}; picked.forEach((r) => (counts[r.c.name] = (counts[r.c.name] || 0) + 1));
    const top = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
    const first = esc(S.user.name.split(" ")[0]);
    const row = (r) => r.c
      ? `<tr><td class="n">${r.n}</td><td>${esc(r.c.name)}</td><td class="r">${r.h.yards}</td><td class="r">${r.h.par}</td></tr>`
      : `<tr><td class="n">${r.n}</td><td class="empty">No pick yet</td><td class="r">–</td><td class="r">–</td></tr>`;
    const sub = (a, b, label) => {
      const p = rows.slice(a, b).filter((r) => r.c);
      return `<tr class="tot"><td></td><td>${label}</td><td class="r">${fmt(p.reduce((s, r) => s + r.h.yards, 0))}</td><td class="r">${p.reduce((s, r) => s + r.h.par, 0)}</td></tr>`;
    };
    app.innerHTML = `
      <h1>${first}'s Dream 18</h1>
      <p class="lede">${region()}${favCount() < 18 ? ` · <a href="#vote">${18 - favCount()} hole${18 - favCount() > 1 ? "s" : ""} still to pick</a>` : " · Complete!"}</p>
      <div class="totals">
        <div><b>${favCount()}/18</b>holes picked</div>
        <div><b>${par || "–"}</b>par</div>
        <div><b>${yds ? fmt(yds) : "–"}</b>yards</div>
      </div>
      ${top ? `<p>Most picks: <b>${esc(top[0])}</b> with ${top[1]} hole${top[1] > 1 ? "s" : ""}.</p>` : ""}
      <table class="score"><thead><tr><th>#</th><th>Course</th><th style="text-align:right">Yds</th><th style="text-align:right">Par</th></tr></thead>
        <tbody>${rows.slice(0, 9).map(row).join("")}${sub(0, 9, "Out")}${rows.slice(9).map(row).join("")}${sub(9, 18, "In")}</tbody></table>

      <h2>Share your Dream 18</h2>
      <p class="muted">Challenge your golf buddies to build theirs.</p>
      <div class="share">
        <button class="btn" id="sh-native" hidden>Share…</button>
        <a class="btn" id="sh-fb" target="_blank" rel="noopener">Facebook</a>
        <a class="btn" id="sh-x" target="_blank" rel="noopener">X</a>
        <a class="btn" id="sh-mail">Email</a>
        <button class="btn" id="sh-img">Image for Instagram / TikTok</button>
        <button class="btn secondary" id="sh-copy">Copy link</button>
      </div>

      <p class="small muted" id="savestatus">Saving your ballot…</p>
      <div class="card" id="community"><h3>Community results</h3><p class="muted">Loading…</p></div>
      <a class="btn secondary block" href="#vote">Change my picks</a>
      <a class="btn block" href="#menu" style="margin-top:10px">Try another survey</a>`;
    wireShare(rows, par, yds);
    syncBallot().then((st) => {
      const el = document.getElementById("savestatus"); if (!el) return;
      el.innerHTML = st === "saved"
        ? "✓ Your ballot is saved. Change picks anytime; your latest ballot is the one that counts."
        : '⚠️ We couldn\'t save your ballot just now. <a href="#results" onclick="location.reload()">Try again</a>.';
    }).then(loadCommunity);
  }

  async function loadCommunity() {
    const box = document.getElementById("community"); if (!box) return;
    let R;
    try { R = await rpc("get_results"); } catch (e) { box.innerHTML = '<h3>Community results</h3><p class="muted">Results are unavailable right now.</p>'; return; }
    const n = R.ballots || 0;
    const byHole = {};
    (R.picks || []).forEach((p) => { (byHole[p.hole] = byHole[p.hole] || []).push(p); });
    const leaders = Array.from({ length: 18 }, (_, i) => {
      const list = (byHole[i + 1] || []).sort((a, b) => b.votes - a.votes);
      const total = list.reduce((s, p) => s + p.votes, 0);
      const top = list[0]; if (!top) return { n: i + 1 };
      const tie = list.filter((p) => p.votes === top.votes).length > 1;
      const c = courseById(top.course);
      return { n: i + 1, c, h: c && c.holes[i], votes: top.votes, total, tie };
    });
    const best = (par) => {
      const all = (R.picks || []).map((p) => ({ ...p, c: courseById(p.course) })).filter((p) => p.c && p.c.holes[p.hole - 1].par === par)
        .sort((a, b) => b.votes - a.votes);
      const t = all[0]; return t ? `<b>${esc(t.c.name)} #${t.hole}</b> (${t.votes} vote${t.votes > 1 ? "s" : ""})` : "–";
    };
    const mine = (r) => S.favs[r.n] && r.c && S.favs[r.n] === r.c.id ? " ✓" : "";
    box.innerHTML = `
      <h3>Community results</h3>
      <p class="muted">${n} golfer${n === 1 ? " has" : "s have"} voted so far.${n < 25 ? " Early days: share your card to get more votes in!" : ""} A ✓ means you agree with the community.</p>
      <p>Top par 3: ${best(3)}<br>Top par 4: ${best(4)}<br>Top par 5: ${best(5)}</p>
      <table class="score"><thead><tr><th>#</th><th>Community favorite</th><th style="text-align:right">Votes</th></tr></thead><tbody>
      ${leaders.map((r) => r.c
        ? `<tr><td class="n">${r.n}</td><td>${esc(r.c.name)}${r.tie ? ' <span class="muted small">(tied)</span>' : ""}${mine(r)}</td><td class="r">${r.votes}/${r.total}</td></tr>`
        : `<tr><td class="n">${r.n}</td><td class="empty">No votes yet</td><td class="r">–</td></tr>`).join("")}
      </tbody></table>`;
  }

  function shareText(par, yds) {
    return `I just built my Dream 18 from the best holes in ${region()}${par ? ` (par ${par}, ${fmt(yds)} yards)` : ""}. Which holes would make yours? ⛳`;
  }
  function wireShare(rows, par, yds) {
    const text = shareText(par, yds);
    const list = rows.filter((r) => r.c).map((r) => `#${r.n}  ${r.c.name} (${r.h.yards} yd par ${r.h.par})`).join("\n");
    wireShareButtons({
      surveyId: "dream18", picks: S.favs, title: "My Dream 18", text,
      mailSubject: "My Dream 18 in " + region(),
      mailBody: (url) => text + "\n\n" + list + "\n\nSee it and build yours: " + url,
      makeImage: () => drawCard(rows, par, yds), filename: "my-dream-18.png",
    });
  }

  // ---------- personal share links: golfer-survey.com/r/<id> ----------
  // Each share is a snapshot of the golfer's picks with first name only. The /r/ page is server-rendered,
  // so Facebook, X and text messages show a preview image of the actual picks.
  async function shareLink(surveyId, picks) {
    const payload = JSON.stringify(picks);
    S.shares = S.shares || {};
    const c = S.shares[surveyId];
    if (c && c.payload === payload) return SITE + "r/" + c.id;
    const id = await rpc("create_share", { p_survey: surveyId, p_first: S.user.name.split(" ")[0], p_picks: picks });
    S.shares[surveyId] = { payload, id }; save();
    return SITE + "r/" + id;
  }
  function wireShareButtons(o) {
    let url = SITE + "?utm_source=share";
    const $ = (id) => document.getElementById(id);
    const setLinks = () => {
      $("sh-fb").href = "https://www.facebook.com/sharer/sharer.php?u=" + encodeURIComponent(url);
      $("sh-x").href = "https://twitter.com/intent/tweet?text=" + encodeURIComponent(o.text) + "&url=" + encodeURIComponent(url);
      $("sh-mail").href = "mailto:?subject=" + encodeURIComponent(o.mailSubject) + "&body=" + encodeURIComponent(o.mailBody(url));
    };
    setLinks();
    if (Object.keys(o.picks).length) {
      shareLink(o.surveyId, o.picks).then((u) => { url = u; if ($("sh-fb")) setLinks(); })
        .catch((e) => console.warn("share link failed", e));
    }
    $("sh-copy").onclick = async () => {
      try { await navigator.clipboard.writeText(o.text + " " + url); toast("Link copied"); }
      catch (e) {
        // Clipboard blocked: show the link in a selectable box instead of prompt()
        const box = document.createElement("input");
        box.value = url; box.readOnly = true; box.className = "copybox";
        $("sh-copy").replaceWith(box); box.focus(); box.select();
        toast("Select the link to copy it");
      }
    };
    $("sh-img").onclick = async () => {
      const blob = await o.makeImage();
      const file = new File([blob], o.filename, { type: "image/png" });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        try { await navigator.share({ files: [file], text: o.text + " " + url }); return; } catch (e) { if (e.name === "AbortError") return; }
      }
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob); a.download = o.filename; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      toast("Image saved: post it to Instagram or TikTok");
    };
    if (navigator.share) {
      const nb = $("sh-native"); nb.hidden = false;
      nb.onclick = () => navigator.share({ title: o.title, text: o.text, url }).catch(() => {});
    }
  }

  // 1080x1350 share card (Instagram portrait size)
  function drawCard(rows, par, yds) {
    const W = 1080, H = 1350, cv = document.createElement("canvas");
    cv.width = W; cv.height = H;
    const g = cv.getContext("2d");
    g.fillStyle = "#0b1f45"; g.fillRect(0, 0, W, H);
    g.fillStyle = "#eef3ea"; roundRect(g, 50, 230, W - 100, 960, 28); g.fill();
    g.fillStyle = "#fff"; g.textAlign = "center";
    g.font = "bold 72px -apple-system, Helvetica, Arial, sans-serif"; g.fillText(`${S.user.name.split(" ")[0]}'s Dream 18`, W / 2, 120);
    g.font = "36px -apple-system, Helvetica, Arial, sans-serif"; g.fillStyle = "#d9e8dd";
    g.fillText(`${region()}${par ? `  ·  Par ${par}  ·  ${fmt(yds)} yds` : ""}`, W / 2, 180);
    g.textAlign = "left";
    const rowH = 50, top = 285;
    rows.forEach((r, i) => {
      const y = top + i * rowH + (i >= 9 ? 14 : 0);
      g.fillStyle = "#0b1f45"; g.font = "bold 32px -apple-system, Helvetica, Arial, sans-serif"; g.fillText(String(r.n), 90, y);
      g.font = "30px -apple-system, Helvetica, Arial, sans-serif";
      if (r.c) {
        g.fillStyle = "#1c2420"; g.fillText(fit(g, r.c.name, 600), 160, y);
        g.fillStyle = "#5d6b63"; g.textAlign = "right"; g.fillText(`${r.h.yards}  ·  par ${r.h.par}`, W - 90, y); g.textAlign = "left";
      } else { g.fillStyle = "#9aa69f"; g.fillText("—", 160, y); }
      if (i === 8) { g.fillStyle = "#c7d4c3"; g.fillRect(90, y + 22, W - 180, 2); }
    });
    g.fillStyle = "#fff"; g.textAlign = "center";
    g.font = "bold 44px -apple-system, Helvetica, Arial, sans-serif"; g.fillText("Build yours · golfer-survey.com", W / 2, 1275);
    return new Promise((res) => cv.toBlob(res, "image/png"));
  }
  function fit(g, s, max) { if (g.measureText(s).width <= max) return s; while (s.length && g.measureText(s + "…").width > max) s = s.slice(0, -1); return s + "…"; }
  function roundRect(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }

  // =====================================================================
  // ---------- survey menu + Top 5 mini surveys ----------
  // =====================================================================
  const SURVEYS = [
    { id: "dream18", title: "Build Your Dream 18", blurb: "Pick your favorite hole for every number, #1 through #18." },
    { id: "best-par3", title: "5 Best Par 3s", noun: "par 3", blurb: "Rank the five best par 3s in the county.", filter: (h) => h.par === 3 },
    { id: "best-par5", title: "5 Best Par 5s", noun: "par 5", blurb: "Rank the five best three-shotters (or two, if you're long).", filter: (h) => h.par === 5 },
    { id: "best-closing", title: "5 Best Closing Holes", noun: "18th hole", blurb: "Which finishing holes are the best way to end a round?", filter: (h) => h.number === 18 },
    { id: "best-starting", title: "5 Best Starting Holes", noun: "1st hole", blurb: "Which opening holes get a round off on the right foot?", filter: (h) => h.number === 1 },
    { id: "hardest-closing", title: "5 Hardest Closing Holes", noun: "18th hole", blurb: "Which finishing holes wreck the most scorecards?", filter: (h) => h.number === 18, hard: true },
    { id: "hardest-starting", title: "5 Hardest Starting Holes", noun: "1st hole", blurb: "Which opening holes are the toughest way to start?", filter: (h) => h.number === 1, hard: true },
  ];
  // one monochrome line-icon set (24px grid, 1.8 stroke) for the survey menu
  const ICONS = {
    "dream18": '<path d="M7 21V3"/><path d="M7 4h10l-2.5 3.5L17 11H7"/><path d="M3.5 21h9"/>',
    "best-par3": '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
    "best-par5": '<circle cx="5" cy="19" r="2"/><path d="M7 19h5a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h6"/><path d="M18 3v8"/><path d="M18 3.5l3.5 1.75L18 7"/>',
    "best-closing": '<path d="M5 21V3"/><rect x="5" y="4" width="14" height="9" rx="1"/><path d="M9.7 4v9M14.3 4v9M5 8.5h14"/>',
    "best-starting": '<circle cx="12" cy="6" r="3.5"/><path d="M7.5 11h9l-3 2.5V21h-3v-7.5z"/>',
    "hardest-closing": '<path d="M2 20 9 9l4 6 3-4 6 9z"/><path d="M9 9V3l4.5 1.5L9 6"/>',
    "hardest-starting": '<path d="M12 3.5 2.5 20h19z"/><path d="M12 10v4.5"/><path d="M12 17.3v.2"/>',
  };
  const iconSvg = (id) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICONS[id] || ""}</svg>`;
  const surveyById = (id) => SURVEYS.find((s) => s.id === id);
  const svState = (id) => (S.surveys[id] = S.surveys[id] || { ranks: {}, mode: "course" });
  const holeOf = (key) => { const [cid, n] = key.split(":"); const c = courseById(cid); return c ? { c, h: c.holes[+n - 1] } : null; };
  const holeText = (key) => { const x = holeOf(key); return x ? `${x.c.name} #${x.h.number} · ${x.h.yards} yd par ${x.h.par}` : ""; };
  const rankOf = (sv, key) => +(Object.keys(sv.ranks).find((r) => sv.ranks[r] === key) || 0);

  function renderMenu() {
    const status = (s) => {
      if (s.id === "dream18") return favCount() ? `${favCount()} of 18 picked` : "Not started";
      const n = Object.keys(svState(s.id).ranks).length;
      return n ? `${n} of 5 picked` : "Not started";
    };
    const href = (s) => s.id === "dream18" ? (favCount() ? "#vote" : "#setup") : `#s/${s.id}`;
    app.innerHTML = `
      <h1>Pick a survey</h1>
      <p class="lede">Hi ${esc(S.user.name.split(" ")[0])}! Vote in as many as you like: each one has its own community leaderboard.</p>
      <a class="where-bar" href="#where"><span><b>${region()}</b> · ${S.access === "public" ? "Public" : "Private"} courses</span><span class="where-change">Change</span></a>
      <div class="menu">
        ${SURVEYS.map((s) => `
          <a class="menu-card ${s.id === "dream18" ? "feature" : ""}" href="${href(s)}">
            <span class="menu-icon" aria-hidden="true">${iconSvg(s.id)}</span>
            <span class="menu-text"><b>${esc(s.title)}</b><span>${esc(s.blurb)}</span></span>
            <span class="menu-status ${status(s) === "Not started" ? "" : "started"}">${status(s)}</span>
          </a>`).join("")}
      </div>
      <p class="muted small">Tick “Never played it” on any course to hide it from every survey.</p>`;
  }

  // ---------- one Top 5 survey ----------
  function surveyHoles(s) {
    // every matching hole on the ballot's courses ("never played" is handled by each view)
    const out = [];
    visibleCourses().forEach((c) => c.holes.forEach((h) => { if (s.filter(h)) out.push({ c, h, key: `${c.id}:${h.number}` }); }));
    return out;
  }
  function slotsHtml(s, sv) {
    return `<ol class="slots">${[1, 2, 3, 4, 5].map((r) => {
      const key = sv.ranks[r];
      return `<li class="${key ? "filled" : ""}"><span class="slot-n">#${r}</span>
        <span class="slot-text">${key ? esc(holeText(key)) : `<i>Pick your #${r} ${esc(s.noun)}</i>`}</span>
        ${key ? `<button type="button" class="slot-x" data-clear="${r}" aria-label="Clear #${r}">×</button>` : ""}</li>`;
    }).join("")}</ol>`;
  }
  function rankButtonsHtml(sv, key) {
    const mine = rankOf(sv, key);
    return `<div class="ranks" role="group" aria-label="Rank this hole">
      <span class="ranks-label">Rank it:</span>
      ${[1, 2, 3, 4, 5].map((r) => `<button type="button" class="rank-btn ${mine === r ? "on" : sv.ranks[r] ? "taken" : ""}"
        data-key="${key}" data-rank="${r}" aria-pressed="${mine === r}">${r}</button>`).join("")}</div>`;
  }
  function surveyHoleBody(sv, x) {
    return `<p class="desc">${esc(x.h.description)}</p>${rankButtonsHtml(sv, x.key)}`;
  }
  function renderSurvey(id) {
    const s = surveyById(id);
    if (s.id === "dream18") return go(favCount() ? "#vote" : "#setup");
    const sv = svState(id);
    const holes = surveyHoles(s);
    const playable = holes.filter((x) => S.flags[x.c.id] !== "never");
    const n = Object.keys(sv.ranks).length;
    let list;
    if (sv.mode === "hole") {
      list = playable.map((x) => {
        const r = rankOf(sv, x.key);
        return `<details class="option ${r ? "picked" : ""}" data-key="${x.key}">
          <summary><span>${esc(x.c.name)} #${x.h.number} <span class="sub">· ${x.h.yards} yd par ${x.h.par} · Index ${x.h.handicap}</span></span>
            <span>${r ? `<span class="rank-chip">#${r}</span>` : "›"}</span></summary>
          <div class="inner">${surveyHoleBody(sv, x)}</div></details>`;
      }).join("") || `<p class="muted">No holes to show. Untick “Never played it” on some courses in the course view.</p>`;
    } else {
      const byCourse = {};
      holes.forEach((x) => (byCourse[x.c.id] = byCourse[x.c.id] || []).push(x));
      list = Object.keys(byCourse).map((cid) => {
        const c = courseById(cid), xs = byCourse[cid], never = S.flags[cid] === "never";
        const picks = xs.filter((x) => rankOf(sv, x.key)).length;
        return `<details class="course ${never ? "never" : ""}" data-id="${cid}">
          <summary><div><h3>${esc(c.name)}</h3>
            <div class="meta">${esc(c.city)} · ${xs.length} ${esc(s.noun)}${xs.length > 1 && !s.noun.endsWith("hole") ? "s" : ""}</div></div>
            <div class="sum-right">${!never && picks ? `<span class="pill">${picks} ranked</span>` : ""}
              <button type="button" class="never-btn" role="checkbox" aria-checked="${never}" aria-label="Never played ${esc(c.name)}"><span class="box">${never ? "✓" : ""}</span>Never played it</button>
              <span class="chev">›</span></div></summary>
          <div class="course-body">${xs.map((x) => `
            <div class="hole" data-key="${x.key}">
              <div class="head"><span class="num">#${x.h.number}</span>${x.h.yards} yard par ${x.h.par}
                <span class="idx">· Index ${x.h.handicap}</span></div>
              ${surveyHoleBody(sv, x)}</div>`).join("")}</div></details>`;
      }).join("");
    }
    app.innerHTML = `
      <p class="crumbs"><a href="#menu">‹ All surveys</a></p>
      <h1>${esc(s.title)}</h1>
      <p class="muted">${esc(s.blurb)} Tap a number to place a hole in your top 5.
        <a href="#" id="svswitch">Switch to ${sv.mode === "hole" ? "voting by course" : `a list of every ${esc(s.noun)}`}</a></p>
      <div class="slots-wrap" id="slots">${slotsHtml(s, sv)}
        <div class="progress"><span><b>${n}</b> of 5 picked</span><div class="bar"><span style="width:${n * 20}%"></span></div></div></div>
      <div id="svlist">${list}</div>
      <button class="btn block" id="svdone">See my top 5</button>`;

    document.getElementById("svswitch").onclick = (e) => { e.preventDefault(); sv.mode = sv.mode === "hole" ? "course" : "hole"; save(); renderSurvey(id); };
    document.getElementById("svdone").onclick = () => {
      if (!Object.keys(sv.ranks).length) return toast("Rank at least one hole first.");
      go(`#s/${id}/results`);
    };
    document.getElementById("slots").onclick = (e) => {
      const b = e.target.closest("[data-clear]"); if (!b) return;
      delete sv.ranks[b.dataset.clear]; save(); rerenderSurvey(id);
    };
    document.getElementById("svlist").addEventListener("click", async (e) => {
      const card = e.target.closest(".course");
      const nb = e.target.closest(".never-btn");
      if (nb && card) { e.preventDefault(); e.stopPropagation(); toggleNever(card.dataset.id); return rerenderSurvey(id, card.dataset.id); }
      if (card && card.classList.contains("never") && e.target.closest("summary")) {
        e.preventDefault(); return toast("Untick “Never played it” to rank this course's holes");
      }
      const rb = e.target.closest(".rank-btn"); if (!rb) return;
      if (await setRank(s, sv, rb.dataset.key, +rb.dataset.rank)) rerenderSurvey(id);
    });
  }
  function rerenderSurvey(id, anchorCourse) {
    const openC = [...document.querySelectorAll(".course[open]")].map((d) => d.dataset.id);
    const openH = [...document.querySelectorAll(".option[open]")].map((d) => d.dataset.key);
    const y = window.scrollY;
    renderSurvey(id);
    openC.forEach((cid) => { const d = document.querySelector(`.course[data-id="${cid}"]`); if (d && !d.classList.contains("never")) d.open = true; });
    openH.forEach((k) => { const d = document.querySelector(`.option[data-key="${k}"]`); if (d) d.open = true; });
    window.scrollTo(0, y);
  }
  // Rule: each rank holds one hole and each hole holds one rank. Replacing a filled rank asks first.
  async function setRank(s, sv, key, r) {
    const cur = sv.ranks[r];
    if (cur === key) { delete sv.ranks[r]; save(); return true; }
    if (cur) {
      const ok = await confirmBox(`Change your #${r} ${s.noun}?`,
        `<p>Your #${r} is <b>${esc(holeText(cur))}</b>.</p><p>Replace it with <b>${esc(holeText(key))}</b>?</p>`,
        `Keep ${esc(holeOf(cur).c.name)}`, `Make it #${r}`);
      if (!ok) return true; // re-render to reset the button
    }
    const mine = rankOf(sv, key);
    if (mine) delete sv.ranks[mine];       // moving this hole to a new rank
    sv.ranks[r] = key;
    delete S.flags[key.split(":")[0]];     // ranking a hole means they've played the course
    save();
    if (cur) toast(`#${r} is now ${holeOf(key).c.name} #${holeOf(key).h.number}`);
    return true;
  }
  function confirmBox(title, bodyHtml, keepLabel, swapLabel) {
    return new Promise((resolve) => {
      const wrap = document.createElement("div");
      wrap.className = "modal-bg";
      wrap.innerHTML = `<div class="modal" role="dialog" aria-modal="true" aria-labelledby="mtitle2">
        <h3 id="mtitle2">${title}</h3>${bodyHtml}
        <div class="modal-btns"><button class="btn secondary" data-a="keep">${keepLabel}</button>
        <button class="btn" data-a="swap">${swapLabel}</button></div></div>`;
      const done = (v) => { wrap.remove(); document.removeEventListener("keydown", onKey); resolve(v); };
      const onKey = (e) => { if (e.key === "Escape") done(false); };
      wrap.addEventListener("click", (e) => {
        if (e.target === wrap) return done(false);
        const b = e.target.closest("button"); if (b) done(b.dataset.a === "swap");
      });
      document.addEventListener("keydown", onKey);
      document.body.appendChild(wrap);
      wrap.querySelector('[data-a="swap"]').focus();
    });
  }

  // ---------- Top 5 results + sharing ----------
  async function syncRankings(id) {
    const sv = svState(id);
    const payload = JSON.stringify(sv.ranks);
    if (sv.syncedPayload === payload) return "saved";
    try {
      await rpc("submit_rankings", { p_name: S.user.name, p_email: S.user.email, p_zip: S.user.zip, p_survey: id, p_ranks: sv.ranks });
      sv.syncedPayload = payload; save(); return "saved";
    } catch (e) { console.warn("rankings sync failed", e); return "failed"; }
  }
  function renderSurveyResults(id) {
    const s = surveyById(id), sv = svState(id);
    const first = esc(S.user.name.split(" ")[0]);
    app.innerHTML = `
      <p class="crumbs"><a href="#menu">‹ All surveys</a></p>
      <h1>${first}'s ${esc(s.title.replace(/^5 /, "Top 5 "))}</h1>
      <p class="lede">${region()}</p>
      <ol class="slots result">${[1, 2, 3, 4, 5].map((r) => `<li class="${sv.ranks[r] ? "filled" : ""}"><span class="slot-n">#${r}</span>
        <span class="slot-text">${sv.ranks[r] ? esc(holeText(sv.ranks[r])) : "<i>No pick</i>"}</span></li>`).join("")}</ol>
      <p class="small muted" id="savestatus">Saving…</p>
      <h2>Share your top 5</h2>
      <div class="share">
        <button class="btn" id="sh-native" hidden>Share…</button>
        <a class="btn" id="sh-fb" target="_blank" rel="noopener">Facebook</a>
        <a class="btn" id="sh-x" target="_blank" rel="noopener">X</a>
        <a class="btn" id="sh-mail">Email</a>
        <button class="btn" id="sh-img">Image for Instagram / TikTok</button>
        <button class="btn secondary" id="sh-copy">Copy link</button>
      </div>
      <div class="card" id="community"><h3>Community results</h3><p class="muted">Loading…</p></div>
      <a class="btn secondary block" href="#s/${id}">Change my picks</a>
      <a class="btn block" href="#menu" style="margin-top:10px">Try another survey</a>`;

    const list = [1, 2, 3, 4, 5].filter((r) => sv.ranks[r]).map((r) => `#${r} ${holeText(sv.ranks[r])}`);
    const text = `My ${s.title.replace(/^5 /, "top 5 ").toLowerCase()} in ${region()}. Agree? Cast your own vote ⛳`;
    wireShareButtons({
      surveyId: id, picks: sv.ranks, title: s.title, text,
      mailSubject: `My ${s.title} in ${region()}`,
      mailBody: (url) => text + "\n\n" + list.join("\n") + "\n\nSee them and vote: " + url,
      makeImage: () => drawTop5Card(s, sv), filename: `my-${id}.png`,
    });

    syncRankings(id).then((st) => {
      const el = document.getElementById("savestatus"); if (!el) return;
      el.innerHTML = st === "saved" ? "✓ Your picks are saved. Change them anytime; your latest picks count."
        : '⚠️ We couldn\'t save your picks just now. <a href="#" onclick="location.reload();return false">Try again</a>.';
    }).then(() => loadSurveyCommunity(id));
  }
  async function loadSurveyCommunity(id) {
    const box = document.getElementById("community"); if (!box) return;
    let R; try { R = await rpc("get_survey_results", { p_survey: id }); }
    catch (e) { box.innerHTML = '<h3>Community results</h3><p class="muted">Results are unavailable right now.</p>'; return; }
    const sv = svState(id), mine = new Set(Object.values(sv.ranks));
    const rows = (R.holes || []).filter((x) => courseById(x.course)).slice(0, 10);
    box.innerHTML = `<h3>Community results</h3>
      <p class="muted">${R.voters} golfer${R.voters === 1 ? " has" : "s have"} voted. A #1 vote earns 5 points, #5 earns 1. ✓ = in your top 5.</p>
      ${rows.length ? `<table class="score"><thead><tr><th>#</th><th>Hole</th><th style="text-align:right">Points</th></tr></thead><tbody>
        ${rows.map((x, i) => `<tr><td class="n">${i + 1}</td><td>${esc(holeText(`${x.course}:${x.hole}`))}${mine.has(`${x.course}:${x.hole}`) ? " ✓" : ""}</td>
          <td class="r">${x.points}</td></tr>`).join("")}</tbody></table>` : '<p class="muted">No votes yet.</p>'}`;
  }
  function drawTop5Card(s, sv) {
    const W = 1080, H = 1350, cv = document.createElement("canvas"); cv.width = W; cv.height = H;
    const g = cv.getContext("2d");
    g.fillStyle = "#0b1f45"; g.fillRect(0, 0, W, H);
    g.fillStyle = "#fff"; g.textAlign = "center";
    g.font = "bold 66px -apple-system, Helvetica, Arial, sans-serif"; g.fillText(`${S.user.name.split(" ")[0]}'s ${s.title.replace(/^5 /, "Top 5 ")}`.slice(0, 34), W / 2, 150);
    g.font = "36px -apple-system, Helvetica, Arial, sans-serif"; g.fillStyle = "#d9e8dd"; g.fillText(region(), W / 2, 210);
    [1, 2, 3, 4, 5].forEach((r, i) => {
      const y = 290 + i * 170;
      g.fillStyle = "#eef3ea"; roundRect(g, 70, y, W - 140, 140, 24); g.fill();
      g.fillStyle = "#3fae14"; g.font = "bold 72px -apple-system, Helvetica, Arial, sans-serif"; g.textAlign = "left"; g.fillText(`${r}`, 110, y + 95);
      const x = sv.ranks[r] ? holeOf(sv.ranks[r]) : null;
      g.fillStyle = "#1c2420"; g.font = "bold 40px -apple-system, Helvetica, Arial, sans-serif";
      g.fillText(x ? fit(g, `${x.c.name} #${x.h.number}`, 780) : "—", 200, y + 65);
      if (x) { g.fillStyle = "#5d6b63"; g.font = "32px -apple-system, Helvetica, Arial, sans-serif"; g.fillText(`${x.h.yards} yards · par ${x.h.par}`, 200, y + 112); }
    });
    g.fillStyle = "#fff"; g.textAlign = "center"; g.font = "bold 44px -apple-system, Helvetica, Arial, sans-serif";
    g.fillText("Vote yours · golfer-survey.com", W / 2, 1265);
    return new Promise((res) => cv.toBlob(res, "image/png"));
  }

  // ---------- boot ----------
  fetch("/data/courses.json", { cache: "no-cache" })
    .then((r) => r.json())
    .then((d) => { COURSES = d.courses.slice().sort((a, b) => a.name.localeCompare(b.name)); render(); })
    .catch(() => { app.innerHTML = '<div class="card"><h2>Something went wrong</h2><p>Course data could not load. Please refresh.</p></div>'; });
})();
