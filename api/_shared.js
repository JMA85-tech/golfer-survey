// Shared helpers for the share page (/r/<id>) and the preview image (/api/og).
export const DB_URL = "https://egoosfcoidhpbbviqopa.supabase.co";
export const DB_KEY = "sb_publishable_EF5qEI1k5kdjpA6yk52G3w_A4GWZhMA"; // public by design; only RPCs are allowed
export const REGION = "Palm Beach County";

export const SURVEYS = {
  "dream18":          { title: "Dream 18",                 cta: "Build your own Dream 18" },
  "best-par3":        { title: "Top 5 Par 3s",             cta: "Rank your top 5 par 3s" },
  "best-par5":        { title: "Top 5 Par 5s",             cta: "Rank your top 5 par 5s" },
  "best-closing":     { title: "Top 5 Closing Holes",      cta: "Rank your top 5 closing holes" },
  "best-starting":    { title: "Top 5 Starting Holes",     cta: "Rank your top 5 starting holes" },
  "hardest-closing":  { title: "5 Hardest Closing Holes",  cta: "Rank the 5 hardest closing holes" },
  "hardest-starting": { title: "5 Hardest Starting Holes", cta: "Rank the 5 hardest starting holes" },
};

export async function getShare(id) {
  if (!/^[a-z0-9]{4,12}$/i.test(id || "")) return null;
  const r = await fetch(`${DB_URL}/rest/v1/rpc/get_share`, {
    method: "POST", headers: { apikey: DB_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ p_id: id }),
  });
  if (!r.ok) return null;
  return r.json();
}

export async function getCourses(origin) {
  const r = await fetch(`${origin}/data/courses.json`);
  return (await r.json()).courses;
}

// Turn a share into display rows: [{rank, course, hole, par, yards, description}]
export function shareRows(share, courses) {
  const byId = Object.fromEntries(courses.map((c) => [c.id, c]));
  const rows = [];
  if (share.survey === "dream18") {
    for (let n = 1; n <= 18; n++) {
      const c = byId[share.picks[n]];
      const h = c && c.holes[n - 1];
      rows.push(h ? { rank: n, course: c.name, hole: n, par: h.par, yards: h.yards, description: h.description } : { rank: n });
    }
  } else {
    for (let r = 1; r <= 5; r++) {
      const [cid, n] = String(share.picks[r] || "").split(":");
      const c = byId[cid];
      const h = c && c.holes[+n - 1];
      rows.push(h ? { rank: r, course: c.name, hole: +n, par: h.par, yards: h.yards, description: h.description } : { rank: r });
    }
  }
  return rows;
}

export const fmt = (n) => Number(n).toLocaleString("en-US");
export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
