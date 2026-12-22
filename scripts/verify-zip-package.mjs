import fs from "node:fs";
import path from "node:path";
import url from "node:url";
import { execFileSync } from "node:child_process";

const __dirname = path.dirname(url.fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");

const FORBIDDEN_PATTERNS = [
  /(^|\/)\.env($|\.)/i,
  /(^|\/)context\.md$/i,
  /(^|\/)\.git\//i,
];

function fail(msg) {
  console.error(`[verify-pkg] FAILED: ${msg}`);
  process.exit(1);
}

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, "utf-8"));
}

function listFilesRelative(dir, base = dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...listFilesRelative(full, base));
    } else if (entry.isFile()) {
      out.push(path.relative(base, full).replace(/\\/g, "/"));
    }
  }
  return out;
}

function verifyDirectory(distDir, expectedVersion) {
  if (!fs.existsSync(distDir)) {
    fail(`Missing dist directory: ${distDir}`);
  }

  const indexPath = path.join(distDir, "index.html");
  if (!fs.existsSync(indexPath)) {
    fail("dist/index.html is missing");
  }
  const indexHtml = fs.readFileSync(indexPath, "utf-8");
  const scriptMatch = /src=["']\.?\/?(assets\/[^"']+\.js)["']/.exec(indexHtml);
  if (!scriptMatch) {
    fail("dist/index.html does not reference a built JS bundle under assets/");
  }
  const bundlePath = path.join(distDir, scriptMatch[1]);
  if (!fs.existsSync(bundlePath)) {
    fail(`Referenced bundle missing: ${bundlePath}`);
  }

  for (const manifestName of ["manifest.json", "skin-manifest.json"]) {
    const mPath = path.join(distDir, manifestName);
    if (!fs.existsSync(mPath)) {
      fail(`dist/${manifestName} is missing`);
    }
    const parsed = readJson(mPath);
    if (parsed.version !== expectedVersion) {
      fail(`dist/${manifestName} version "${parsed.version}" !== package.json "${expectedVersion}"`);
    }
  }

  const files = listFilesRelative(distDir);
  for (const rel of files) {
    for (const pat of FORBIDDEN_PATTERNS) {
      if (pat.test(rel)) {
        fail(`Forbidden file found in dist/: ${rel}`);
      }
    }
  }
  console.log(`[verify-pkg] dist/ verified (${files.length} files, version ${expectedVersion})`);
}

function verifyZipArchive(zipPath, expectedVersion) {
  if (!fs.existsSync(zipPath)) {
    fail(`Missing zip archive: ${zipPath}`);
  }
  let entries = [];
  try {
    const out = execFileSync("unzip", ["-Z1", zipPath], { encoding: "utf-8" });
    entries = out.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  } catch {
    fail(`Unable to inspect zip archive "${zipPath}" (requires unzip binary in CI/shell)`);
  }

  for (const req of ["index.html", "manifest.json", "skin-manifest.json"]) {
    if (!entries.includes(req)) {
      fail(`Zip archive missing required root entry: ${req}`);
    }
  }
  for (const rel of entries) {
    for (const pat of FORBIDDEN_PATTERNS) {
      if (pat.test(rel)) {
        fail(`Forbidden file found in zip: ${rel}`);
      }
    }
  }
  console.log(`[verify-pkg] ${path.basename(zipPath)} verified (${entries.length} entries, version ${expectedVersion})`);
}

function main() {
  const pkg = readJson(path.join(ROOT_DIR, "package.json"));
  const expectedVersion = String(pkg.version || "").trim();
  if (!expectedVersion) fail("package.json missing version");

  verifyDirectory(path.join(ROOT_DIR, "dist"), expectedVersion);

  const zipIdx = process.argv.indexOf("--zip");
  if (zipIdx !== -1 && process.argv[zipIdx + 1]) {
    verifyZipArchive(path.resolve(ROOT_DIR, process.argv[zipIdx + 1]), expectedVersion);
  }
}

main();
