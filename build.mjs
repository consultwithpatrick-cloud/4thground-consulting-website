#!/usr/bin/env node

/**
 * Selective deploy build for Fourth Ground Consulting.
 *
 * Reads publish.config.json, copies only "publish" HTML pages from public/
 * into dist/, resolves all local asset references (images, fonts, SVGs, CSS
 * url() paths), and copies those assets alongside the HTML.
 *
 * Usage:  node build.mjs
 *         node build.mjs --dry-run
 */

import { readFileSync, writeFileSync, mkdirSync, cpSync, rmSync, existsSync, readdirSync, statSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = dirname(fileURLToPath(import.meta.url));
const PUBLIC = join(ROOT, "public");
const DIST = join(ROOT, "dist");
const CONFIG = join(ROOT, "publish.config.json");
const DRY = process.argv.includes("--dry-run");

// ── Helpers ──────────────────────────────────────────────────────────────────

const log  = (tag, msg) => console.log(`  [${tag}] ${msg}`);
const ok   = (msg) => log("OK", msg);
const warn = (msg) => log("!!", msg);
const step = (msg) => log("*", msg);

function copyFile(src, dst) {
  if (DRY) return;
  mkdirSync(dirname(dst), { recursive: true });
  cpSync(src, dst, { force: true });
}

function copyDir(src, dst) {
  if (DRY) return;
  cpSync(src, dst, { recursive: true, force: true });
}

// ── Step 1: Read config ──────────────────────────────────────────────────────

console.log();
console.log("  Fourth Ground Consulting - Deploy Build");
console.log("  =====================================");
console.log();

if (!existsSync(CONFIG)) {
  warn("publish.config.json not found. Nothing to build.");
  process.exit(1);
}

const config = JSON.parse(readFileSync(CONFIG, "utf8"));
const publishFiles = Object.entries(config.pages)
  .filter(([, v]) => v.status === "publish" || v.status === "ready")
  .map(([k]) => k);

if (publishFiles.length === 0) {
  warn('No pages set to "publish" in publish.config.json. Nothing to build.');
  console.log('  Tip: Change "status" from "draft" to "publish" for pages you want deployed.');
  console.log();
  process.exit(0);
}

step(`${publishFiles.length} page(s) to publish: ${publishFiles.join(", ")}`);
console.log();

// ── Step 1b: Google Tag Manager presence gate ──────────────────────────────
// Every "ready"/"publish" page MUST carry the GTM-M6MMQRQ8 container so
// analytics, conversion tracking, and any third-party tag wired through GTM
// fires on the live site. A missing snippet fails the build before anything
// reaches dist/. To install or backfill, run: node scripts/inject-gtm.mjs

const GTM_ID = "GTM-M6MMQRQ8";
step(`Verifying ${GTM_ID} presence on every "ready"/"publish" page ...`);

const gtmMissing = [];
for (const file of publishFiles) {
  const src = join(PUBLIC, file);
  if (!existsSync(src)) continue; // missing-file warning handled in step 3
  const content = readFileSync(src, "utf8");
  if (!content.includes(GTM_ID)) gtmMissing.push(file);
}

if (gtmMissing.length === 0) {
  ok(`All ${publishFiles.length} publishable page(s) carry ${GTM_ID}`);
} else {
  warn(`${gtmMissing.length} page(s) missing ${GTM_ID}:`);
  for (const f of gtmMissing) console.log(`       ! ${f}`);
  console.log();
  console.log(`  Fix: node scripts/inject-gtm.mjs`);
  console.log(`  Then re-run the deploy.`);
  console.log();
  process.exit(1);
}
console.log();

// ── Step 2: Clean dist/ ─────────────────────────────────────────────────────

step("Preparing dist/ ...");
if (!DRY) {
  if (existsSync(DIST)) rmSync(DIST, { recursive: true, force: true });
  mkdirSync(DIST, { recursive: true });
}
ok("dist/ ready");
console.log();

// ── Step 3: Copy HTML files ─────────────────────────────────────────────────

step("Copying HTML files ...");

const copiedHtml = [];
for (const file of publishFiles) {
  const src = join(PUBLIC, file);
  if (existsSync(src)) {
    copyFile(src, join(DIST, file));
    copiedHtml.push(file);
    console.log(`       + ${file}`);
  } else {
    warn(`Missing: public/${file} (listed in config but file not found)`);
  }
}
ok(`${copiedHtml.length} HTML file(s) copied`);
console.log();

// ── Step 4: Resolve and copy assets ─────────────────────────────────────────

step("Scanning for referenced assets ...");

const assets = new Set();
const KNOWN_DIRS = ["fonts", "assets", "Brands", "images", "svg", "logos"];

// Regex patterns for local asset references
const ATTR_RE = /(?:src|href)\s*=\s*"([^"#]+)"/g;
const URL_RE  = /url\(['"]?([^'")\s]+)['"]?\)/g;

for (const file of copiedHtml) {
  const content = readFileSync(join(PUBLIC, file), "utf8");

  for (const re of [ATTR_RE, URL_RE]) {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(content)) !== null) {
      const ref = m[1].trim();
      // Skip external, data URIs, protocols, other HTML pages
      if (/^(https?:\/\/|data:|javascript:|mailto:|tel:|%)/.test(ref)) continue;
      if (/\.html$/.test(ref)) continue;
      // Skip self-directory refs (e.g. href="." used for "current page" anchors) —
      // these resolve to PUBLIC/ itself and would cause the entire source tree to
      // be copied into dist/, leaking draft pages like about.html, scale.html, etc.
      if (ref === "." || ref === "./" || ref === "" || ref === "/") continue;
      assets.add(ref);
    }
  }
}

// Also crawl any referenced .webmanifest for icon srcs (e.g. android-chrome PNGs)
const manifestRefs = [...assets].filter((a) => a.endsWith(".webmanifest"));
for (const mref of manifestRefs) {
  const mPath = join(PUBLIC, mref);
  if (!existsSync(mPath)) continue;
  try {
    const manifest = JSON.parse(readFileSync(mPath, "utf8"));
    for (const icon of manifest.icons || []) {
      if (!icon.src) continue;
      // Strip leading "/" so the path is treated as relative to public/
      assets.add(icon.src.replace(/^\//, ""));
    }
  } catch (e) {
    warn(`Could not parse ${mref}: ${e.message}`);
  }
}

let copiedAssets = 0;
const missingAssets = [];

for (const asset of assets) {
  // Skip assets inside known dirs (copied as whole directories below)
  if (KNOWN_DIRS.some((d) => asset.startsWith(d + "/") || asset.startsWith(d + "\\"))) continue;

  const src = join(PUBLIC, asset);
  if (existsSync(src)) {
    if (statSync(src).isDirectory()) {
      copyDir(src, join(DIST, asset));
      console.log(`       + ${asset} (directory)`);
    } else {
      copyFile(src, join(DIST, asset));
      console.log(`       + ${asset}`);
    }
    copiedAssets++;
  } else {
    missingAssets.push(asset);
  }
}

// Copy known asset directories if referenced or essential
for (const dir of KNOWN_DIRS) {
  const srcDir = join(PUBLIC, dir);
  if (!existsSync(srcDir)) continue;

  const referenced = [...assets].some((a) => a.startsWith(dir + "/") || a.startsWith(dir + "\\"));
  if (referenced || dir === "fonts") {
    copyDir(srcDir, join(DIST, dir));
    console.log(`       + ${dir}/ (directory)`);
  }
}

ok(`${copiedAssets} asset(s) copied`);

if (missingAssets.length > 0) {
  console.log();
  warn(`${missingAssets.length} referenced asset(s) not found:`);
  for (const a of missingAssets) console.log(`       ? ${a}`);
}
console.log();

// ── Step 4b: Copy /proposals/ directory ─────────────────────────────────────
// Private custom proposals live in public/proposals/*.html. They are never
// listed in publish.config.json and never appear in sitemap.xml. Files whose
// name starts with "_" (e.g. _template.html) are NOT deployed.

const proposalsSrc = join(PUBLIC, "proposals");
if (existsSync(proposalsSrc)) {
  step("Copying /proposals/ directory (private, excluded from sitemap) ...");
  const proposalFiles = readdirSync(proposalsSrc).filter((f) => !f.startsWith("_"));
  let copiedProposals = 0;
  for (const file of proposalFiles) {
    const src = join(proposalsSrc, file);
    if (statSync(src).isFile() && /\.(html|css|js|png|jpg|jpeg|svg|webp|pdf)$/i.test(file)) {
      copyFile(src, join(DIST, "proposals", file));
      console.log(`       + proposals/${file}`);
      copiedProposals++;
    }
  }
  ok(`${copiedProposals} proposal file(s) copied (template files excluded)`);
  console.log();
}

// ── Step 5: Verify links ────────────────────────────────────────────────────

step("Verifying internal links ...");

let brokenLinks = [];
let checked = 0;

for (const file of copiedHtml) {
  const content = readFileSync(join(DRY ? PUBLIC : DIST, file), "utf8");

  // Check HTML page links
  const linkRe = /href="([^"#]*\.html)(?:#[^"]*)?"/g;
  let m;
  while ((m = linkRe.exec(content)) !== null) {
    const target = m[1].trim();
    checked++;
    const targetPath = join(DRY ? PUBLIC : DIST, target);
    if (!existsSync(targetPath)) {
      brokenLinks.push({ source: file, target });
    }
  }

  // Check asset links
  const assetRe = /(?:src|href)\s*=\s*"([^"#]+)"/g;
  while ((m = assetRe.exec(content)) !== null) {
    const ref = m[1].trim();
    if (/^(https?:\/\/|data:|javascript:|mailto:|tel:|%)/.test(ref)) continue;
    if (/\.html$/.test(ref)) continue;
    checked++;

    const base = DRY ? PUBLIC : DIST;
    const refPath = join(base, ref);
    if (!existsSync(refPath)) {
      // Check if it's inside a known dir that was copied
      const inKnownDir = KNOWN_DIRS.some((d) => {
        if (ref.startsWith(d + "/") || ref.startsWith(d + "\\")) {
          return existsSync(join(base, d));
        }
        return false;
      });
      if (!inKnownDir) {
        brokenLinks.push({ source: file, target: ref });
      }
    }
  }
}

// Deduplicate broken links
const seen = new Set();
brokenLinks = brokenLinks.filter((bl) => {
  const key = `${bl.source}:${bl.target}`;
  if (seen.has(key)) return false;
  seen.add(key);
  return true;
});

if (brokenLinks.length === 0) {
  ok(`All ${checked} link(s) verified - no broken references`);
} else {
  warn(`${brokenLinks.length} broken link(s) found out of ${checked} checked:`);
  for (const bl of brokenLinks) {
    console.log(`       ${bl.source} -> ${bl.target}`);
  }
}

// ── Step 6: Generate sitemap.xml + copy robots.txt ─────────────────────────

step("Generating sitemap.xml with current date ...");

const DOMAIN = "https://4thground.consulting";
const today = new Date().toISOString().slice(0, 10);

const priorityMap = {
  "index.html": { priority: "1.0", freq: "weekly" },
  "about.html": { priority: "0.9", freq: "monthly" },
  "growth.html": { priority: "0.9", freq: "monthly" },
  "clarity.html": { priority: "0.8", freq: "monthly" },
  "authority.html": { priority: "0.8", freq: "monthly" },
  "power.html": { priority: "0.8", freq: "monthly" },
  "book-a-call-with-patmae.html": { priority: "0.7", freq: "monthly" },
  "build-your-plan.html": { priority: "0.7", freq: "monthly" },
  "build-your-plan-v3.html": { priority: "0.4", freq: "monthly" },
  "growth-platform.html": { priority: "0.8", freq: "monthly" },
  "growth-platform/medical/index.html": { priority: "0.7", freq: "monthly" },
  "growth-platform/food-hospitality/index.html": { priority: "0.7", freq: "monthly" },
  "growth-platform/real-estate-professional/index.html": { priority: "0.7", freq: "monthly" },
  "growth-platform/beauty-wellness-retail/index.html": { priority: "0.7", freq: "monthly" },
  "growth-platform/education-coaching/index.html": { priority: "0.7", freq: "monthly" },
  "growth-platform/manufacturing-b2b/index.html": { priority: "0.7", freq: "monthly" },
  "growth-platform/automotive-trade/index.html": { priority: "0.7", freq: "monthly" },
  "landing1.html": { priority: "0.6", freq: "monthly" },
  "dr-mace-case-study.html": { priority: "0.6", freq: "monthly" },
  "privacy.html": { priority: "0.3", freq: "yearly" },
  "terms.html": { priority: "0.3", freq: "yearly" },
  "privacy-policy.html": { priority: "0.3", freq: "yearly" },
  "sitemap.html": { priority: "0.2", freq: "monthly" },
  "checkout-success.html": { priority: "0.1", freq: "yearly" },
  "patmae/index.html": { priority: "0.8", freq: "monthly" },
  "patmae/prompt-to-power/index.html": { priority: "0.7", freq: "monthly" },
  "patmae/ai-checklist/index.html": { priority: "0.5", freq: "monthly" },
  "patmae/quiz/index.html": { priority: "0.5", freq: "monthly" },
  "about/patmae/index.html": { priority: "0.7", freq: "monthly" },
  "about/patrick/index.html": { priority: "0.7", freq: "monthly" },
};

const sitemapUrls = copiedHtml.map((file) => {
  const slug = file === "index.html" ? "/" : "/" + file.replace(/\/index\.html$/, "").replace(/\.html$/, "");
  const conf = priorityMap[file] || { priority: "0.5", freq: "monthly" };
  return `  <url>\n    <loc>${DOMAIN}${slug}</loc>\n    <lastmod>${today}</lastmod>\n    <changefreq>${conf.freq}</changefreq>\n    <priority>${conf.priority}</priority>\n  </url>`;
});

const sitemapXml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${sitemapUrls.join("\n")}\n</urlset>\n`;

if (!DRY) {
  writeFileSync(join(DIST, "sitemap.xml"), sitemapXml, "utf8");
  // Also update the source sitemap for version control
  writeFileSync(join(PUBLIC, "sitemap.xml"), sitemapXml, "utf8");
}
ok(`sitemap.xml generated with ${copiedHtml.length} URL(s), lastmod: ${today}`);

// ── Step 6b: Generate sitemap.html ────────────────────────────────────────

step("Generating sitemap.html with current pages ...");

// Group pages into sections for the visual sitemap
const sitemapSections = {
  "Main": ["index.html", "about.html"],
  '30x &mdash; Business Clarity': ["clarity.html"],
  '60x &mdash; Digital Authority': ["authority.html"],
  '100x &mdash; Brand Power': ["power.html"],
  "Services &amp; Tools": ["growth.html", "build-your-plan.html", "growth-platform.html", "landing1.html", "book-a-call-with-patmae.html"],
  "4G Platform &mdash; Industry Packs": ["growth-platform/medical/index.html", "growth-platform/food-hospitality/index.html", "growth-platform/real-estate-professional/index.html", "growth-platform/beauty-wellness-retail/index.html", "growth-platform/education-coaching/index.html", "growth-platform/manufacturing-b2b/index.html", "growth-platform/automotive-trade/index.html"],
  "Coaching &mdash; Patmae Cubos": ["patmae/index.html", "patmae/prompt-to-power/index.html", "patmae/ai-checklist/index.html", "patmae/quiz/index.html"],
  "Case Studies": ["dr-mace-case-study.html"],
  "Legal": ["privacy.html", "terms.html"],
};

const phaseClass = (label) => {
  if (label.startsWith("30x")) return " phase-30x";
  if (label.startsWith("60x")) return " phase-60x";
  if (label.startsWith("100x")) return " phase-100x";
  return "";
};

const friendlyName = (file) => {
  const names = {
    "index.html": "Home",
    "about.html": "About",
    "growth.html": "Growth Multiplier",
    "clarity.html": "Clarity",
    "authority.html": "Authority",
    "power.html": "Power",
    "book-a-call-with-patmae.html": "Book a Call",
    "build-your-plan.html": "Build Your Plan",
    "build-your-plan-v3.html": "Build Your Plan (V3 Draft)",
    "growth-platform.html": "4G Growth Platform",
    "growth-platform/medical/index.html": "4G Platform &mdash; Medical &amp; Healthcare",
    "growth-platform/food-hospitality/index.html": "4G Platform &mdash; Food &amp; Hospitality",
    "growth-platform/real-estate-professional/index.html": "4G Platform &mdash; Real Estate &amp; Professional",
    "growth-platform/beauty-wellness-retail/index.html": "4G Platform &mdash; Beauty, Wellness &amp; Retail",
    "growth-platform/education-coaching/index.html": "4G Platform &mdash; Education &amp; Coaching",
    "growth-platform/manufacturing-b2b/index.html": "4G Platform &mdash; Manufacturing &amp; B2B",
    "growth-platform/automotive-trade/index.html": "4G Platform &mdash; Automotive &amp; Trade",
    "landing1.html": "Sales Landing",
    "dr-mace-case-study.html": "Dr. MACE Case Study",
    "privacy.html": "Privacy Policy",
    "terms.html": "Terms & Conditions",
    "privacy-policy.html": "Privacy Policy (Legacy)",
    "checkout-success.html": "Order Confirmation",
    "patmae/index.html": "Patmae Cubos — Coaching Hub",
    "patmae/prompt-to-power/index.html": "Prompt to Power Course",
    "patmae/ai-checklist/index.html": "AI Conditioning Checklist",
    "patmae/quiz/index.html": "AI Readiness Quiz",
    "about/patmae/index.html": "Director Profile &mdash; Patmae Joanna Cubos",
    "about/patrick/index.html": "Director Profile &mdash; Patrick Joseph Panuncillon",
  };
  return names[file] || file.replace(/\.html$/, "").replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
};

const dateFormatted = new Date().toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });

let sitemapHtmlContent = "";
for (const [label, files] of Object.entries(sitemapSections)) {
  const activeFiles = files.filter((f) => copiedHtml.includes(f));
  if (activeFiles.length === 0) continue;

  sitemapHtmlContent += `  <div class="sitemap-group">\n`;
  sitemapHtmlContent += `    <p class="sitemap-group-label${phaseClass(label)}">${label}</p>\n`;
  sitemapHtmlContent += `    <ul class="sitemap-list">\n`;
  for (const file of activeFiles) {
    const desc = config.pages[file]?.description || "";
    sitemapHtmlContent += `      <li class="sitemap-item"><a href="${file}">${friendlyName(file)}</a><span class="sitemap-desc">${desc}</span></li>\n`;
  }
  sitemapHtmlContent += `    </ul>\n`;
  sitemapHtmlContent += `  </div>\n\n`;
}

// Also add any published pages not in predefined sections
const allSectioned = Object.values(sitemapSections).flat();
const unsectioned = copiedHtml.filter((f) => !allSectioned.includes(f) && f !== "sitemap.html");
if (unsectioned.length > 0) {
  sitemapHtmlContent += `  <div class="sitemap-group">\n`;
  sitemapHtmlContent += `    <p class="sitemap-group-label">Other</p>\n`;
  sitemapHtmlContent += `    <ul class="sitemap-list">\n`;
  for (const file of unsectioned) {
    const desc = config.pages[file]?.description || "";
    sitemapHtmlContent += `      <li class="sitemap-item"><a href="${file}">${friendlyName(file)}</a><span class="sitemap-desc">${desc}</span></li>\n`;
  }
  sitemapHtmlContent += `    </ul>\n`;
  sitemapHtmlContent += `  </div>\n\n`;
}

// Read the sitemap.html template and replace the content between markers
const sitemapHtmlPath = join(PUBLIC, "sitemap.html");
if (existsSync(sitemapHtmlPath)) {
  let sitemapTemplate = readFileSync(sitemapHtmlPath, "utf8");
  // Replace content between markers
  sitemapTemplate = sitemapTemplate.replace(
    /<!-- SITEMAP_CONTENT_START -->[\s\S]*?<!-- SITEMAP_CONTENT_END -->/,
    `<!-- SITEMAP_CONTENT_START -->\n${sitemapHtmlContent}  <!-- SITEMAP_CONTENT_END -->`
  );
  // Update the date
  sitemapTemplate = sitemapTemplate.replace(
    /<span id="sitemap-date">[^<]*<\/span>/,
    `<span id="sitemap-date">${dateFormatted}</span>`
  );

  if (!DRY) {
    writeFileSync(join(DIST, "sitemap.html"), sitemapTemplate, "utf8");
    writeFileSync(sitemapHtmlPath, sitemapTemplate, "utf8");
  }
  ok(`sitemap.html generated with ${copiedHtml.filter((f) => f !== "sitemap.html").length} page(s), date: ${dateFormatted}`);
} else {
  warn("sitemap.html template not found in public/ — skipping HTML sitemap generation");
}

// Copy robots.txt
const robotsSrc = join(PUBLIC, "robots.txt");
if (existsSync(robotsSrc)) {
  copyFile(robotsSrc, join(DIST, "robots.txt"));
  ok("robots.txt copied to dist/");
} else {
  warn("robots.txt not found in public/");
}

console.log();

// ── Step 7: Generate 301-equivalent redirect stubs ──────────────────────────

step("Generating redirect stubs ...");

const redirects = config.redirects || {};
const redirectEntries = Object.entries(redirects);
let redirectsWritten = 0;

if (redirectEntries.length === 0) {
  ok("No redirects defined in publish.config.json");
} else {
  for (const [from, to] of redirectEntries) {
    // Validate target exists in dist/ (it must be a published page)
    const targetPath = join(DIST, to);
    if (!existsSync(targetPath) && !DRY) {
      warn(`Redirect target missing: ${from} -> ${to} (target not in dist/, skipping)`);
      continue;
    }

    // Don't overwrite a real published page with a redirect stub
    const fromPath = join(DIST, from);
    if (existsSync(fromPath)) {
      warn(`Redirect skipped: ${from} is also a published page (will not overwrite)`);
      continue;
    }

    const toSlug = to === "index.html" ? "/" : "/" + to.replace(/\/index\.html$/, "").replace(/\.html$/, "");
    const toUrl = `${DOMAIN}${toSlug}`;
    const fromSlug = from === "index.html" ? "/" : "/" + from.replace(/\/index\.html$/, "").replace(/\.html$/, "");

    const stub = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Redirecting to ${toUrl}</title>
<meta name="robots" content="noindex, follow">
<link rel="canonical" href="${toUrl}">
<meta http-equiv="refresh" content="0; url=${toUrl}">
<script>window.location.replace("${toUrl}");</script>
<style>
  body{font-family:'Glacial Indifference',-apple-system,system-ui,sans-serif;background:#FAF9F6;color:#3A3A3B;font-weight:300;line-height:1.80;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:2rem;text-align:center}
  a{color:#586B55;text-decoration:none;border-bottom:1px solid rgba(88,107,85,0.3)}
  a:hover{border-color:#586B55}
  .o{font-size:9px;font-weight:800;letter-spacing:0.4em;text-transform:uppercase;color:rgba(88,107,85,0.5);margin-bottom:1rem}
</style>
</head>
<body>
<div>
  <p class="o">Page Moved</p>
  <p>This page has moved. Redirecting you to <a href="${toUrl}">${toUrl}</a>.</p>
</div>
</body>
</html>
`;

    if (!DRY) {
      mkdirSync(dirname(join(DIST, from)), { recursive: true });
      writeFileSync(join(DIST, from), stub, "utf8");
    }
    console.log(`       + ${from} -> ${toSlug}`);
    redirectsWritten++;
  }
  ok(`${redirectsWritten} redirect stub(s) written to dist/`);
}

console.log();

// ── Summary ─────────────────────────────────────────────────────────────────

console.log();
console.log("  =====================================");

if (DRY) {
  console.log("  DRY RUN complete. No files were copied.");
} else {
  const count = (dir) => {
    let n = 0;
    for (const e of readdirSync(dir, { withFileTypes: true, recursive: true })) {
      if (e.isFile()) n++;
    }
    return n;
  };
  ok(`Deploy build complete: ${count(DIST)} file(s) in dist/`);
}

if (brokenLinks.length > 0) {
  warn("Fix broken links before uploading to production.");
}

console.log();
