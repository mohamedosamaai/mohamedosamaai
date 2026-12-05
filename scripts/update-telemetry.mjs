#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";

const OWNER = process.env.GITHUB_REPOSITORY_OWNER || "mohamedosamaai";
const TOKEN = process.env.PROFILE_STATS_TOKEN || process.env.GITHUB_TOKEN || "";
const SANS = "Segoe UI, Roboto, Helvetica, Arial, sans-serif";
const MONO = "SFMono-Regular, Consolas, Liberation Mono, Menlo, monospace";

const PLATFORMS = [
  { name: "Bagback Ops ERP", domain: "ops.bagbacktech.com", url: "https://ops.bagbacktech.com/" },
  { name: "ELITK Growth OS", domain: "elitk.com", url: "https://elitk.com/" },
  { name: "Mail Elitk", domain: "mail.elitk.com", url: "https://mail.elitk.com/" },
  { name: "AI Workspace", domain: "ai.bagbacktech.com", url: "https://ai.bagbacktech.com/" },
  { name: "BagbackTech Studio", domain: "bagbacktech.com", url: "https://bagbacktech.com/" },
  { name: "Bagback Commerce", domain: "bagback.shop", url: "https://bagback.shop/" },
  { name: "Elitk Resonance 8", domain: "8.elitk.com", url: "https://8.elitk.com/" },
  { name: "Mohamed Osama", domain: "mohamedosama.me", url: "https://mohamedosama.me/" },
];

const LANG_COLORS = {
  TypeScript: "#3178C6", Python: "#3776AB", PHP: "#777BB4", JavaScript: "#EAB308",
  CSS: "#06B6D4", HTML: "#E34F26", Shell: "#22C55E", Dockerfile: "#2496ED",
  Blade: "#FF2D20", PLpgSQL: "#4169E1", Other: "#64748B",
};

async function probePlatform(p) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  try {
    const res = await fetch(p.url, { method: "GET", redirect: "follow", signal: controller.signal, headers: { "User-Agent": "Bagback-Profile-HealthCheck/2.0" } });
    clearTimeout(timeout);
    return { ...p, ok: res.status < 500 };
  } catch {
    clearTimeout(timeout);
    return { ...p, ok: false };
  }
}

async function fetchAllOwnedRepos(headers) {
  const all = [];
  for (let page = 1; page <= 5; page++) {
    let res = await fetch(`https://api.github.com/user/repos?affiliation=owner&per_page=100&page=${page}&sort=updated`, { headers });
    if (!res.ok) res = await fetch(`https://api.github.com/users/${OWNER}/repos?type=owner&per_page=100&page=${page}`, { headers });
    if (!res.ok) break;
    const batch = await res.json();
    if (!Array.isArray(batch) || batch.length === 0) break;
    all.push(...batch);
    if (batch.length < 100) break;
  }
  return all;
}

async function fetchRealLanguageTotals() {
  if (!TOKEN) return null;
  const headers = { Authorization: `Bearer ${TOKEN}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "Bagback-Profile-Telemetry/2.0" };
  try {
    const repos = await fetchAllOwnedRepos(headers);
    if (!repos.length) return null;
    const totals = {};
    for (const repo of repos) {
      if (repo.fork || repo.archived || !repo.languages_url) continue;
      if (repo.name && repo.name.toLowerCase() === OWNER.toLowerCase()) continue;
      const lr = await fetch(repo.languages_url, { headers });
      if (!lr.ok) continue;
      const langMap = await lr.json();
      for (const [lang, bytes] of Object.entries(langMap)) {
        if (typeof bytes === "number" && bytes > 0) totals[lang] = (totals[lang] || 0) + bytes;
      }
    }
    const grandTotal = Object.values(totals).reduce((a, b) => a + b, 0);
    if (grandTotal === 0) return null;
    const sorted = Object.entries(totals).sort((a, b) => b[1] - a[1]);
    const top4 = sorted.slice(0, 4);
    const restBytes = sorted.slice(4).reduce((s, [, b]) => s + b, 0);
    const result = top4.map(([name, bytes]) => ({ name, pct: Math.max(1, Math.round((bytes / grandTotal) * 100)), color: LANG_COLORS[name] || LANG_COLORS.Other }));
    if (restBytes > 0) {
      const used = result.reduce((s, r) => s + r.pct, 0);
      result.push({ name: "Other", pct: Math.max(1, 100 - used), color: LANG_COLORS.Other });
    } else if (result.length > 0) {
      result[0].pct += 100 - result.reduce((s, r) => s + r.pct, 0);
    }
    return result;
  } catch { return null; }
}

const esc = (str) => String(str).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function renderSvg(theme, statuses, languages, updatedDate, isLiveLangs) {
  const isDark = theme === "dark";
  const bg = isDark ? "#0B1120" : "#FFFFFF", card = isDark ? "#111827" : "#F8FAFC", border = isDark ? "#1E293B" : "#CBD5E1";
  const title = isDark ? "#F8FAFC" : "#0F172A", sub = isDark ? "#94A3B8" : "#64748B", text = isDark ? "#E2E8F0" : "#1E293B";
  const okCol = isDark ? "#4ADE80" : "#15803D", okBg = isDark ? "#052E16" : "#DCFCE7";
  const warnCol = isDark ? "#FBBF24" : "#B45309", warnBg = isDark ? "#451A03" : "#FEF3C7", track = isDark ? "#1E293B" : "#E2E8F0";

  const pRows = statuses.map((p, idx) => {
    const x = 24 + (idx % 2) * 270, y = 76 + Math.floor(idx / 2) * 48;
    const dot = p.ok ? okCol : warnCol, bBg = p.ok ? okBg : warnBg, label = p.ok ? "LIVE" : "CHECK";
    return `\n  <rect x="${x}" y="${y}" width="256" height="38" rx="8" fill="${card}" stroke="${border}" stroke-width="1"/>
  <circle cx="${x + 16}" cy="${y + 19}" r="4" fill="${dot}"/>
  <text x="${x + 28}" y="${y + 16}" font-family="${SANS}" font-size="11.5" font-weight="700" fill="${text}">${esc(p.name)}</text>
  <text x="${x + 28}" y="${y + 30}" font-family="${MONO}" font-size="10" fill="${sub}">${esc(p.domain)}</text>
  <rect x="${x + 194}" y="${y + 10}" width="52" height="18" rx="9" fill="${bBg}"/>
  <text x="${x + 220}" y="${y + 22.5}" text-anchor="middle" font-family="${MONO}" font-size="9.5" font-weight="700" fill="${dot}">${label}</text>`;
  }).join("");

  const barX = 588, barY = 86, barW = 296;
  let currX = barX;
  const segs = languages.map((l) => {
    const w = Number(((barW * l.pct) / 100).toFixed(1));
    const rect = `<rect x="${currX}" y="${barY}" width="${w}" height="12" fill="${l.color}"/>`;
    currX += w;
    return rect;
  }).join("");

  const leg = languages.map((l, i) => {
    const ly = 122 + i * 28;
    return `\n  <circle cx="594" cy="${ly}" r="4.5" fill="${l.color}"/>
  <text x="608" y="${ly + 4}" font-family="${SANS}" font-size="12" font-weight="700" fill="${text}">${esc(l.name)}</text>
  <text x="884" y="${ly + 4}" text-anchor="end" font-family="${MONO}" font-size="11.5" fill="${sub}">${l.pct}%</text>`;
  }).join("");

  const langSub = isLiveLangs
    ? "Live byte-weighted ratio across owned repos (private names hidden)"
    : "Add PROFILE_STATS_TOKEN secret to sync private repositories";

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 920 286" width="920" height="286" role="img" aria-label="Live Production Telemetry and Polyglot Footprint">
  <defs><clipPath id="bar-clip-${theme}"><rect x="${barX}" y="${barY}" width="${barW}" height="12" rx="6"/></clipPath></defs>
  <rect x="1" y="1" width="918" height="284" rx="16" fill="${bg}" stroke="${border}" stroke-width="1.5"/>
  <text x="24" y="34" font-family="${SANS}" font-size="15.5" font-weight="700" fill="${title}">Live Production Platform Telemetry</text>
  <text x="24" y="54" font-family="${MONO}" font-size="10.5" fill="${sub}">Automated HTTP probe · Verified: ${esc(updatedDate)}</text>
  <line x1="564" y1="22" x2="564" y2="264" stroke="${border}" stroke-width="1"/>
  <text x="588" y="34" font-family="${SANS}" font-size="15.5" font-weight="700" fill="${title}">Real Polyglot Code Footprint</text>
  <text x="588" y="54" font-family="${MONO}" font-size="10.5" fill="${sub}">${esc(langSub)}</text>${pRows}
  <rect x="${barX}" y="${barY}" width="${barW}" height="12" rx="6" fill="${track}"/>
  <g clip-path="url(#bar-clip-${theme})">${segs}</g>${leg}
  <text x="588" y="260" font-family="${MONO}" font-size="10" fill="${sub}">Synced via GitHub Actions · Zero private repo disclosure</text>
</svg>\n`;
}

async function main() {
  const statuses = await Promise.all(PLATFORMS.map(probePlatform));
  const realLangs = await fetchRealLanguageTotals();
  const languages = realLangs || [
    { name: "TypeScript", pct: 46, color: LANG_COLORS.TypeScript },
    { name: "Python", pct: 22, color: LANG_COLORS.Python },
    { name: "PHP", pct: 14, color: LANG_COLORS.PHP },
    { name: "JavaScript", pct: 10, color: LANG_COLORS.JavaScript },
    { name: "Other", pct: 8, color: LANG_COLORS.Other },
  ];
  const updatedDate = new Date().toISOString().slice(0, 16).replace("T", " ") + " UTC";
  const assetsDir = path.resolve("assets");
  fs.mkdirSync(assetsDir, { recursive: true });
  fs.writeFileSync(path.join(assetsDir, "telemetry-dark.svg"), renderSvg("dark", statuses, languages, updatedDate, Boolean(realLangs)), "utf8");
  fs.writeFileSync(path.join(assetsDir, "telemetry-light.svg"), renderSvg("light", statuses, languages, updatedDate, Boolean(realLangs)), "utf8");
  console.log("Telemetry SVGs regenerated at:", updatedDate, "| Live private langs:", Boolean(realLangs));
}
main().catch((err) => { console.error(err); process.exit(1); });
