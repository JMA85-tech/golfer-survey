// Link-preview image (1200x630) for a share: /api/og?id=<share id>. No id → the site's generic card.
import { ImageResponse } from "@vercel/og";
import { getShare, getCourses, shareRows, SURVEYS, REGION, fmt } from "./_shared.js";

export const config = { runtime: "edge" };

const GREEN = "#0b1f45", FAIRWAY = "#ffffff", GOLD = "#23820a", PALE = "#c9d3e6", INK = "#14213b", MUTED = "#5b6678";

// tiny element builder (no JSX build step)
const h = (type, style, ...children) => {
  const kids = children.flat().filter((c) => c !== null && c !== undefined && c !== false);
  return { type, props: { style: { display: "flex", ...style }, children: kids.length === 1 ? kids[0] : kids } };
};

const fonts = Promise.all([
  fetch(new URL("./_fonts/merriweather-latin-700-normal.woff", import.meta.url)).then((r) => r.arrayBuffer()),
  fetch(new URL("./_fonts/inter-latin-400-normal.woff", import.meta.url)).then((r) => r.arrayBuffer()),
  fetch(new URL("./_fonts/inter-latin-700-normal.woff", import.meta.url)).then((r) => r.arrayBuffer()),
]);

const shortName = (s) => s.replace(/ (Golf (& |and )?Country Club|Municipal Golf Course|Golf Course|Golf Club|Country Club)$/i, "");
const clip = (s, n) => (s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s);

function header(title, sub) {
  return h("div", { flexDirection: "column", alignItems: "center", marginBottom: 22 },
    h("div", { fontFamily: "Inter", fontWeight: 700, fontSize: 48, color: "#fff" }, title),
    h("div", { fontSize: 24, color: PALE, marginTop: 6 }, sub));
}
const footer = h("div", { position: "absolute", bottom: 22, left: 0, right: 0, justifyContent: "center", fontSize: 22, color: PALE },
  "golfer-survey.com  ·  What are yours?");

function top5(share, rows) {
  const s = SURVEYS[share.survey];
  return [
    header(clip(`${share.first}'s ${s.title}`, 34), REGION),
    h("div", { flexDirection: "column", width: 1040 },
      rows.map((r) => h("div", { alignItems: "center", background: FAIRWAY, borderRadius: 16, padding: "10px 24px", marginBottom: 10, height: 74 },
        h("div", { fontFamily: "Inter", fontWeight: 700, fontSize: 38, color: GOLD, width: 62 }, String(r.rank)),
        r.course
          ? h("div", { flexDirection: "column" },
              h("div", { fontSize: 29, fontWeight: 700, color: INK }, clip(`${r.course} #${r.hole}`, 46)),
              h("div", { fontSize: 20, color: MUTED }, `${r.yards} yd par ${r.par}`))
          : h("div", { fontSize: 26, color: MUTED }, "No pick")))),
  ];
}

function dream18(share, rows) {
  const picked = rows.filter((r) => r.course);
  const par = picked.reduce((a, r) => a + r.par, 0), yds = picked.reduce((a, r) => a + r.yards, 0);
  const col = (list) => h("div", { flexDirection: "column", width: 528, background: FAIRWAY, borderRadius: 16, padding: "10px 18px" },
    list.map((r) => h("div", { alignItems: "center", height: 39 },
      h("div", { fontFamily: "Inter", fontWeight: 700, fontSize: 20, color: GOLD, width: 40 }, String(r.rank)),
      h("div", { fontSize: 20, fontWeight: 700, color: r.course ? INK : MUTED, flexGrow: 1 }, r.course ? clip(shortName(r.course), 32) : "—"),
      h("div", { fontSize: 18, color: MUTED }, r.course ? `${r.yards} · ${r.par}` : ""))));
  return [
    header(clip(`${share.first}'s Dream 18`, 34),
      `${REGION}${picked.length ? `  ·  Par ${par}  ·  ${fmt(yds)} yds` : ""}${picked.length < 18 ? `  ·  ${picked.length} of 18 picked` : ""}`),
    h("div", { justifyContent: "space-between", width: 1080 }, col(rows.slice(0, 9)), col(rows.slice(9))),
  ];
}

function generic() {
  const list = ["Dream 18", "Best Par 3s", "Best Par 5s", "Best Starting Holes", "Best Closing Holes", "Hardest Holes"];
  return [
    h("div", { fontSize: 28, color: "#7fd35a", letterSpacing: 6, marginTop: 110, marginBottom: 10 }, "GOLFER SURVEY"),
    header("Build Your Dream 18", `The best public holes in ${REGION}, picked by golfers`),
    h("div", { flexWrap: "wrap", justifyContent: "center", width: 1000, marginTop: 10 },
      list.map((t) => h("div", { background: FAIRWAY, color: GREEN, fontSize: 26, fontWeight: 700, borderRadius: 999, padding: "10px 24px", margin: 8 }, t))),
  ];
}

export default async function handler(req) {
  const url = new URL(req.url);
  const id = url.searchParams.get("id");
  let body = null, share = null;
  try {
    share = id ? await getShare(id) : null;
    if (share && SURVEYS[share.survey]) {
      const rows = shareRows(share, await getCourses(url.origin));
      body = share.survey === "dream18" ? dream18(share, rows) : top5(share, rows);
    }
  } catch (e) { body = null; }
  if (!body) body = generic();

  const [serif, sans, sansBold] = await fonts;
  return new ImageResponse(
    h("div", { width: "100%", height: "100%", flexDirection: "column", alignItems: "center", background: GREEN, padding: "30px 0 0", fontFamily: "Inter", position: "relative" },
      ...body, footer),
    {
      width: 1200, height: 630,
      fonts: [
        { name: "Merriweather", data: serif, weight: 700, style: "normal" },
        { name: "Inter", data: sans, weight: 400, style: "normal" },
        { name: "Inter", data: sansBold, weight: 700, style: "normal" },
      ],
      headers: { "Cache-Control": share ? "public, max-age=31536000, immutable" : "public, max-age=86400" },
    });
}
