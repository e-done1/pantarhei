import fs from "node:fs";
import path from "node:path";
import url from "node:url";

const __dirname = path.dirname(url.fileURLToPath(import.meta.url));
export const ROOT_DIR = path.resolve(__dirname, "..");

function stripTagPrefix(raw) {
  return String(raw || "").trim().replace(/^v(?=\d)/i, "");
}

/**
 * Resolves the active PantaRhei version from CI tag metadata or package.json:
 * 1. SKIN_VERSION env override
 * 2. GitHub tag ref (GITHUB_REF / GITHUB_REF_NAME on tag workflows)
 * 3. package.json version (single local source of truth)
 */
export function resolveAppVersion(rootDir = ROOT_DIR) {
  const explicit = stripTagPrefix(process.env.SKIN_VERSION);
  if (explicit) return explicit;

  const ghRef = String(process.env.GITHUB_REF || "");
  if (ghRef.startsWith("refs/tags/v")) {
    const tagVer = stripTagPrefix(ghRef.slice("refs/tags/".length));
    if (tagVer) return tagVer;
  }

  if (process.env.GITHUB_REF_TYPE === "tag" && process.env.GITHUB_REF_NAME) {
    const tagVer = stripTagPrefix(process.env.GITHUB_REF_NAME);
    if (tagVer) return tagVer;
  }

  const pkgPath = path.join(rootDir, "package.json");
  const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf-8"));
  return stripTagPrefix(pkg.version) || "1.0.0";
}

export function syncManifestFiles(version, rootDir = ROOT_DIR) {
  const candidates = [
    path.join(rootDir, "public", "manifest.json"),
    path.join(rootDir, "public", "skin-manifest.json"),
    path.join(rootDir, "manifest.json"),
    path.join(rootDir, "skin-manifest.json"),
    path.join(rootDir, "dist", "manifest.json"),
    path.join(rootDir, "dist", "skin-manifest.json"),
  ];

  const updated = [];
  for (const filePath of candidates) {
    if (!fs.existsSync(filePath)) continue;
    const raw = fs.readFileSync(filePath, "utf-8");
    const json = JSON.parse(raw);
    if (json.version !== version) {
      json.version = version;
      fs.writeFileSync(filePath, `${JSON.stringify(json, null, 2)}\n`, "utf-8");
      updated.push(path.relative(rootDir, filePath));
    }
  }
  return updated;
}

if (path.resolve(process.argv[1] || "") === path.resolve(url.fileURLToPath(import.meta.url))) {
  const version = resolveAppVersion();
  const updated = syncManifestFiles(version);
  console.log(
    updated.length > 0
      ? `[sync-version] Version ${version} synced to: ${updated.join(", ")}`
      : `[sync-version] All manifests already at version ${version}`
  );
}
