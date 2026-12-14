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
  const REGION = "Palm Beach County";
  const app = document.getElementById("app");
  const nav = document.getElementById("topnav");

  let COURSES = [];
  let S = load();

  // ---------- storage ----------
  function blank() {
    return { user: null, area: "county", access: "public", mode: "course", curHole: 1,
             favs: {}, ratings: {}, flags: {}, submittedAt: null };
  }
  function load() {
    try {
      const st = Object.assign(blank(), JSON.parse(localStorage.getItem(KEY)) || {});
      // "none" and "dog" course flags were retired; only "never" remains
      Object.keys(st.flags).forEach((k) => { if (st.flags[k] !== "never") delete st.flags[k]; });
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
    return COURSES.filter((c) => S.access === "both" || c.access === S.access);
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
    if (!S.user && route !== "home") return renderHome();
    window.scrollTo(0, 0);
    if (route === "setup") return renderSetup();
    if (route === "vote") return S.mode === "hole" ? renderByHole() : renderByCourse();
    if (route === "results") return renderResults();
    return S.user ? renderSetup() : renderHome();
  }

  // ---------- home / registration ----------
  function renderHome() {
    app.innerHTML = `
      <section class="card hero">
        <div class="flag" aria-hidden="true">⛳</div>
        <h1>Build Your Dream 18</h1>
        <p class="lede">Which course in ${REGION} has the best opening hole? The best 6th? The best finisher?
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
      go("#setup");
    });
  }

  // ---------- setup ----------
  function renderSetup() {
    const areas = [["city", "City"], ["county", "County"], ["state", "State"], ["country", "Country"], ["world", "The World"]];
    const access = [["public", "Public courses"], ["private", "Private courses"], ["both", "Both"]];
    app.innerHTML = `
      <h1>Hi ${esc(S.user.name.split(" ")[0])} 👋</h1>
      <p class="lede">Set up your ballot.</p>
      <div class="card">
        <h3>1. Choose your area</h3>
        <div class="seg" id="area">${areas.map(([v, l]) =>
          `<button type="button" data-v="${v}" aria-pressed="${S.area === v}" ${v !== "county" ? "disabled" : ""}>${l}${v !== "county" ? '<span class="soon">soon</span>' : ""}</button>`).join("")}</div>
        <p class="muted small">Now voting: <b>${REGION}, Florida</b>. More areas are coming.</p>
      </div>
      <div class="card">
        <h3>2. Which courses?</h3>
        <div class="seg" id="access">${access.map(([v, l]) =>
          `<button type="button" data-v="${v}" aria-pressed="${S.access === v}">${l}</button>`).join("")}</div>
        <p class="muted small" id="acc-note"></p>
      </div>
      <div class="card">
        <h3>3. How do you want to vote?</h3>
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
        : "No private courses on the ballot yet. Choose Public or Both.";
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
    wire("access", "access"); wire("mode", "mode"); notes();
    document.getElementById("startbtn").addEventListener("click", () => go("#vote"));
  }

  // ---------- vote: by course ----------
  function renderByCourse() {
    const list = visibleCourses();
    app.innerHTML = `
      <h1>${S.access === "both" ? "All" : S.access === "public" ? "Public" : "Private"} courses in ${REGION}</h1>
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
        <p class="desc">${esc(h.description)}${h.description_status === "scorecard-draft" ? '<span class="draft">draft</span>' : ""}</p>
        <label class="check fav ${on ? "on" : ""}"><input type="checkbox" data-fav="${h.number}" ${on ? "checked" : ""}>
          <span>Yes. This is my favorite ${holeName(h.number)} in ${REGION}.</span></label>${other}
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
          <p class="desc">${esc(h.description)}${h.description_status === "scorecard-draft" ? '<span class="draft">draft</span>' : ""}</p>
          ${opt("fav", `Yes. This is my favorite ${holeName(n)} in ${REGION}.`, fav, "fav")}
          ${opt("good", "Good hole but not great", r === "good")}
          ${opt("hate", "I hate this hole", r === "hate")}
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
      <p class="lede">${REGION}${favCount() < 18 ? ` · <a href="#vote">${18 - favCount()} hole${18 - favCount() > 1 ? "s" : ""} still to pick</a>` : " · Complete!"}</p>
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
      <a class="btn secondary block" href="#vote">Change my picks</a>`;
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
    return `I just built my Dream 18 from the best holes in ${REGION}${par ? ` (par ${par}, ${fmt(yds)} yards)` : ""}. Which holes would make yours? ⛳`;
  }
  function wireShare(rows, par, yds) {
    const url = SITE + "?utm_source=share";
    const text = shareText(par, yds);
    document.getElementById("sh-fb").href = "https://www.facebook.com/sharer/sharer.php?u=" + encodeURIComponent(url);
    document.getElementById("sh-x").href = "https://twitter.com/intent/tweet?text=" + encodeURIComponent(text) + "&url=" + encodeURIComponent(url);
    const body = text + "\n\n" + rows.filter((r) => r.c).map((r) => `#${r.n}  ${r.c.name} (${r.h.yards} yd par ${r.h.par})`).join("\n") + "\n\nBuild yours: " + url;
    document.getElementById("sh-mail").href = "mailto:?subject=" + encodeURIComponent("My Dream 18 in " + REGION) + "&body=" + encodeURIComponent(body);
    document.getElementById("sh-copy").onclick = async () => {
      try { await navigator.clipboard.writeText(text + " " + url); toast("Link copied"); }
      catch (e) {
        // Clipboard blocked: show the link in a selectable box instead of prompt()
        const box = document.createElement("input");
        box.value = url; box.readOnly = true; box.className = "copybox";
        document.getElementById("sh-copy").replaceWith(box);
        box.focus(); box.select();
        toast("Select the link to copy it");
      }
    };
    document.getElementById("sh-img").onclick = async () => {
      const blob = await drawCard(rows, par, yds);
      const file = new File([blob], "my-dream-18.png", { type: "image/png" });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        try { await navigator.share({ files: [file], text: text + " " + url }); return; } catch (e) { if (e.name === "AbortError") return; }
      }
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob); a.download = "my-dream-18.png"; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      toast("Image saved: post it to Instagram or TikTok");
    };
    const nat = document.getElementById("sh-native");
    if (navigator.share) {
      nat.hidden = false;
      nat.onclick = () => navigator.share({ title: "My Dream 18", text, url }).catch(() => {});
    }
  }

  // 1080x1350 share card (Instagram portrait size)
  function drawCard(rows, par, yds) {
    const W = 1080, H = 1350, cv = document.createElement("canvas");
    cv.width = W; cv.height = H;
    const g = cv.getContext("2d");
    g.fillStyle = "#1f4d36"; g.fillRect(0, 0, W, H);
    g.fillStyle = "#eef3ea"; roundRect(g, 50, 230, W - 100, 960, 28); g.fill();
    g.fillStyle = "#fff"; g.textAlign = "center";
    g.font = "bold 72px Georgia, serif"; g.fillText(`${S.user.name.split(" ")[0]}'s Dream 18`, W / 2, 120);
    g.font = "36px -apple-system, Helvetica, Arial, sans-serif"; g.fillStyle = "#d9e8dd";
    g.fillText(`${REGION}${par ? `  ·  Par ${par}  ·  ${fmt(yds)} yds` : ""}`, W / 2, 180);
    g.textAlign = "left";
    const rowH = 50, top = 285;
    rows.forEach((r, i) => {
      const y = top + i * rowH + (i >= 9 ? 14 : 0);
      g.fillStyle = "#1f4d36"; g.font = "bold 32px Georgia, serif"; g.fillText(String(r.n), 90, y);
      g.font = "30px -apple-system, Helvetica, Arial, sans-serif";
      if (r.c) {
        g.fillStyle = "#1c2420"; g.fillText(fit(g, r.c.name, 600), 160, y);
        g.fillStyle = "#5d6b63"; g.textAlign = "right"; g.fillText(`${r.h.yards}  ·  par ${r.h.par}`, W - 90, y); g.textAlign = "left";
      } else { g.fillStyle = "#9aa69f"; g.fillText("—", 160, y); }
      if (i === 8) { g.fillStyle = "#c7d4c3"; g.fillRect(90, y + 22, W - 180, 2); }
    });
    g.fillStyle = "#fff"; g.textAlign = "center";
    g.font = "bold 44px Georgia, serif"; g.fillText("Build yours ⛳ golfer-survey.com", W / 2, 1275);
    return new Promise((res) => cv.toBlob(res, "image/png"));
  }
  function fit(g, s, max) { if (g.measureText(s).width <= max) return s; while (s.length && g.measureText(s + "…").width > max) s = s.slice(0, -1); return s + "…"; }
  function roundRect(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }

  // ---------- boot ----------
  fetch("/data/courses.json", { cache: "no-cache" })
    .then((r) => r.json())
    .then((d) => { COURSES = d.courses.slice().sort((a, b) => a.name.localeCompare(b.name)); render(); })
    .catch(() => { app.innerHTML = '<div class="card"><h2>Something went wrong</h2><p>Course data could not load. Please refresh.</p></div>'; });
})();
