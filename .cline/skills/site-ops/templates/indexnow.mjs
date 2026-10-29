// IndexNow on deploy: submit only the URLs a production deploy changed.
//
// Copied into a site repo as scripts/indexnow.mjs by site-ops launch mode. Plain Node 20+,
// no dependencies. Run by .github/workflows/indexnow.yml after the host reports a
// successful Production deployment, never on push: a push fires before the deploy lands.
//
// It diffs the previous successful production deployment's commit against this one,
// maps each changed file to public URLs through indexnow.config.json, and POSTs the set
// once to api.indexnow.org, which shares it with every participating engine (Bing,
// Yandex, Seznam, Naver, Yep). A deploy that maps to no URL submits nothing.
//
// indexnow.config.json:
//   { "origin": "https://example.org", "key": "<hex key>",
//     "rules": [ { "match": "^data/tools/([^/]+)\\.yaml$", "urls": ["/tools/$1"] },
//                { "match": "^data/", "urls": ["/", "/changes/{month}"] } ] }
// "$1".."$9" take regex groups; "{month}" is the current UTC YYYY-MM.

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const cfg = JSON.parse(readFileSync("indexnow.config.json", "utf8"));
const { GITHUB_TOKEN, GITHUB_REPOSITORY, DEPLOY_SHA, DEPLOY_ENV = "Production" } = process.env;
const api = (path) =>
  fetch(`https://api.github.com/repos/${GITHUB_REPOSITORY}${path}`, {
    headers: { Authorization: `Bearer ${GITHUB_TOKEN}`, Accept: "application/vnd.github+json" },
  }).then((r) => r.json());

async function previousDeploySha() {
  const deps = await api(`/deployments?environment=${encodeURIComponent(DEPLOY_ENV)}&per_page=30`);
  for (const d of deps) {
    if (d.sha === DEPLOY_SHA) continue;
    const statuses = await api(`/deployments/${d.id}/statuses?per_page=10`);
    if (statuses.some((s) => s.state === "success")) return d.sha;
  }
  return null;
}

const prev = await previousDeploySha();
if (!prev) {
  console.log("indexnow: no earlier successful deployment to diff against; nothing submitted");
  process.exit(0);
}
const files = execFileSync("git", ["diff", "--name-only", `${prev}..${DEPLOY_SHA}`], {
  encoding: "utf8",
})
  .split("\n")
  .filter(Boolean);
const month = new Date().toISOString().slice(0, 7);
const urls = new Set();
for (const f of files) {
  for (const rule of cfg.rules) {
    const m = f.match(new RegExp(rule.match));
    if (!m) continue;
    for (const u of rule.urls) {
      const path = u.replace(/\$(\d)/g, (_, i) => m[Number(i)] ?? "").replace("{month}", month);
      urls.add(new URL(path, cfg.origin).href);
    }
  }
}
console.log(`indexnow: ${files.length} changed file(s) ${prev.slice(0, 7)}..${DEPLOY_SHA.slice(0, 7)} -> ${urls.size} URL(s)`);
if (urls.size === 0) process.exit(0);

const host = new URL(cfg.origin).host;
const res = await fetch("https://api.indexnow.org/indexnow", {
  method: "POST",
  headers: { "Content-Type": "application/json; charset=utf-8" },
  body: JSON.stringify({
    host,
    key: cfg.key,
    keyLocation: `${cfg.origin}/${cfg.key}.txt`,
    urlList: [...urls].slice(0, 10000),
  }),
});
console.log(`indexnow: HTTP ${res.status}`);
for (const u of urls) console.log(`  ${u}`);
process.exit(res.status === 200 || res.status === 202 ? 0 : 1);
