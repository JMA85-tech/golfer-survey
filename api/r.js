// Personal share page: golfer-survey.com/r/<id> (rewritten to /api/r?id=<id>).
// Server-rendered so Facebook, X, iMessage etc. see the title, description and preview image.
import { getShare, getCourses, shareRows, SURVEYS, REGION, fmt, esc } from "./_shared.js";

export const config = { runtime: "edge" };
const SITE = "https://www.golfer-survey.com";

export default async function handler(req) {
  const url = new URL(req.url);
  const id = (url.searchParams.get("id") || "").toLowerCase();
  let share = null, rows = [];
  try {
    share = await getShare(id);
    if (share && SURVEYS[share.survey]) rows = shareRows(share, await getCourses(url.origin));
    else share = null;
  } catch (e) { share = null; }

  if (!share) {
    return new Response(page({
      title: "Golfer Survey: Build Your Dream 18",
      desc: `Vote for the best public golf holes in ${REGION}.`,
      image: `${SITE}/api/og`, canonical: SITE + "/",
      body: `<h1>That link has expired</h1><p class="lede">But the surveys are open.</p>
             <a class="btn block" href="/">Start voting</a>`,
    }), { status: 404, headers: { "Content-Type": "text/html; charset=utf-8" } });
  }

  const s = SURVEYS[share.survey];
  const isD18 = share.survey === "dream18";
  const picked = rows.filter((r) => r.course);
  const heading = `${share.first}'s ${s.title}`;
  const target = isD18 ? "#setup" : `#s/${share.survey}`;
  const cta = `/?utm_source=share&utm_medium=${encodeURIComponent(share.survey)}${target}`;

  let desc;
  if (isD18) {
    const par = picked.reduce((a, r) => a + r.par, 0), yds = picked.reduce((a, r) => a + r.yards, 0);
    desc = picked.length
      ? `Par ${par}, ${fmt(yds)} yards, built from the best holes in ${REGION}. Which holes would make yours?`
      : `Which holes would make your Dream 18 in ${REGION}?`;
  } else {
    desc = picked.map((r) => `#${r.rank} ${r.course} #${r.hole}`).join(" · ") + ". Agree? Cast your own vote.";
  }

  const list = isD18
    ? `<table class="score"><thead><tr><th>#</th><th>Course</th><th style="text-align:right">Yds</th><th style="text-align:right">Par</th></tr></thead><tbody>
        ${rows.map((r) => r.course
          ? `<tr><td class="n">${r.rank}</td><td>${esc(r.course)}</td><td class="r">${r.yards}</td><td class="r">${r.par}</td></tr>`
          : `<tr><td class="n">${r.rank}</td><td class="empty">No pick</td><td class="r">–</td><td class="r">–</td></tr>`).join("")}
       </tbody></table>`
    : `<ol class="slots result">${rows.map((r) => `<li class="${r.course ? "filled" : ""}"><span class="slot-n">#${r.rank}</span>
         <span class="slot-text">${r.course ? `<b>${esc(r.course)} #${r.hole}</b> · ${r.yards} yd par ${r.par}
           <br><span class="small muted">${esc(r.description || "")}</span>` : "<i>No pick</i>"}</span></li>`).join("")}</ol>`;

  return new Response(page({
    title: `${heading} · ${REGION}`,
    desc,
    image: `${SITE}/api/og?id=${share.id}`,
    canonical: `${SITE}/r/${share.id}`,
    body: `
      <h1>${esc(heading)}</h1>
      <p class="lede">${REGION}${isD18 && picked.length ? ` · Par ${picked.reduce((a, r) => a + r.par, 0)} · ${fmt(picked.reduce((a, r) => a + r.yards, 0))} yds` : ""}</p>
      ${list}
      <div class="card" style="text-align:center">
        <h2 style="margin-top:0">Think you can do better?</h2>
        <p class="muted">Golfers are voting on the best public holes in ${REGION}. Make your picks and see the community leaderboard.</p>
        <a class="btn block" href="${cta}">${esc(s.cta)}</a>
      </div>`,
  }), { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=300, s-maxage=86400" } });
}

function page({ title, desc, image, canonical, body }) {
  return `<!DOCTYPE html>
<html lang="en"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${esc(canonical)}">
<meta property="og:site_name" content="Golfer Survey">
<meta property="og:type" content="website">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${esc(canonical)}">
<meta property="og:image" content="${esc(image)}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(desc)}">
<meta name="twitter:image" content="${esc(image)}">
<link rel="icon" type="image/png" sizes="32x32" href="/assets/icon-32.png">
<link rel="apple-touch-icon" href="/assets/icon-180.png">
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/style.css">
</head><body>
<header class="top"><a class="brand" href="/"><img src="/assets/logo.png" alt="Golfer Survey" width="1000" height="294"></a></header>
<main>${body}</main>
<footer class="foot">
  <p>Shared by a golfer who voted. Only first names are shown on share pages.</p>
  <p>Course yardages from back tees. Hole descriptions are drafts; know a hole better? Tell us.</p>
</footer>
</body></html>`;
}
