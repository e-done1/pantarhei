import fs from "node:fs/promises";
import path from "node:path";
import url from "node:url";
import ts from "typescript";

const __dirname = path.dirname(url.fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");

function parseRestSpec(yamlContent) {
  const routes = new Map();
  let currentPath = null;

  for (const rawLine of yamlContent.split(/\r?\n/)) {
    const pathMatch = /^  (\/api\/[^:]+):$/.exec(rawLine);
    if (pathMatch) {
      currentPath = pathMatch[1];
      if (!routes.has(currentPath)) {
        routes.set(currentPath, new Set());
      }
      continue;
    }

    if (/^  \S/.test(rawLine) && !/^  \/api\//.test(rawLine)) {
      currentPath = null;
      continue;
    }

    const methodMatch = /^    (get|put|post|delete|patch):$/.exec(rawLine);
    if (methodMatch && currentPath) {
      routes.get(currentPath).add(methodMatch[1].toUpperCase());
      if (currentPath === "/api/v1/plugins/{id}/{endpoint}") {
        for (const m of ["GET", "POST", "PUT", "DELETE", "PATCH"]) {
          routes.get(currentPath).add(m);
        }
      }
    }
  }

  return routes;
}

function parseWebSocketSpec(yamlContent) {
  const addresses = [];
  for (const rawLine of yamlContent.split(/\r?\n/)) {
    const match = /^\s{4}address:\s*(.+)$/.exec(rawLine);
    if (match) {
      const addr = match[1].trim().replace(/^["']|["']$/g, "");
      addresses.push(addr.startsWith("/") ? addr : `/${addr}`);
    }
  }
  return addresses;
}

function matchRouteTemplate(templatePath, concretePath) {
  const tplSegs = templatePath.replace(/\/+$/, "").split("/");
  const actSegs = concretePath.replace(/\/+$/, "").split("/");
  if (tplSegs.length !== actSegs.length) return false;

  for (let i = 0; i < tplSegs.length; i++) {
    const t = tplSegs[i];
    const a = actSegs[i];
    if (t.startsWith("{") && t.endsWith("}")) {
      if (!a || a.length === 0) return false;
      continue;
    }
    if (t !== a && a !== "{param}") {
      return false;
    }
  }
  return true;
}

function collectLocalBindings(sourceFile) {
  const bindings = new Map();
  function visit(node) {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) {
      const vals = resolveExprStrings(node.initializer, bindings);
      if (vals.length > 0 && vals.every((v) => v !== null)) {
        bindings.set(node.name.text, vals);
      }
    }
    ts.forEachChild(node, visit);
  }
  ts.forEachChild(sourceFile, visit);
  return bindings;
}

function resolveExprStrings(expr, bindings, depth = 0) {
  if (!expr || depth > 8) return ["{param}"];

  if (ts.isParenthesizedExpression(expr) || ts.isAsExpression(expr) || ts.isNonNullExpression(expr)) {
    return resolveExprStrings(expr.expression, bindings, depth + 1);
  }

  if (ts.isStringLiteralLike(expr)) {
    return [expr.text];
  }

  if (ts.isNoSubstitutionTemplateLiteral(expr)) {
    return [expr.text];
  }

  if (ts.isIdentifier(expr)) {
    if (bindings && bindings.has(expr.text)) {
      return bindings.get(expr.text);
    }
    return ["{param}"];
  }

  if (ts.isConditionalExpression(expr)) {
    return [
      ...resolveExprStrings(expr.whenTrue, bindings, depth + 1),
      ...resolveExprStrings(expr.whenFalse, bindings, depth + 1),
    ];
  }

  if (ts.isArrayLiteralExpression(expr)) {
    const out = [];
    for (const el of expr.elements) {
      out.push(...resolveExprStrings(el, bindings, depth + 1));
    }
    return out.length > 0 ? out : ["{param}"];
  }

  if (ts.isBinaryExpression(expr) && expr.operatorToken.kind === ts.SyntaxKind.PlusToken) {
    const lefts = resolveExprStrings(expr.left, bindings, depth + 1);
    const rights = resolveExprStrings(expr.right, bindings, depth + 1);
    const combined = [];
    for (const l of lefts) {
      for (const r of rights) {
        combined.push(`${l}${r}`);
      }
    }
    return combined;
  }

  if (ts.isTemplateExpression(expr)) {
    let acc = [expr.head.text];
    for (const span of expr.templateSpans) {
      const spanVals = resolveExprStrings(span.expression, bindings, depth + 1);
      const next = [];
      for (const prefix of acc) {
        for (const val of spanVals) {
          next.push(`${prefix}${val}${span.literal.text}`);
        }
      }
      acc = next;
    }
    return acc;
  }

  if (
    ts.isCallExpression(expr) &&
    ts.isIdentifier(expr.expression) &&
    expr.expression.text === "encodeURIComponent"
  ) {
    return ["{param}"];
  }

  return ["{param}"];
}

function extractHttpMethods(initArg, bindings) {
  if (!initArg) return ["GET"];
  if (ts.isObjectLiteralExpression(initArg)) {
    for (const prop of initArg.properties) {
      if (
        ts.isPropertyAssignment(prop) &&
        ((ts.isIdentifier(prop.name) && prop.name.text === "method") ||
          (ts.isStringLiteralLike(prop.name) && prop.name.text === "method"))
      ) {
        const vals = resolveExprStrings(prop.initializer, bindings)
          .map((v) => v.toUpperCase())
          .filter((v) => ["GET", "POST", "PUT", "DELETE", "PATCH", "HEAD", "OPTIONS"].includes(v));
        if (vals.length > 0) return vals;
      }
    }
  }
  return ["GET"];
}

function extractDecaidApiPath(rawUrl) {
  // Ignore explicit external HTTPS/HTTP hosts such as visualizer.coffee or github.com
  const extMatch = /^https?:\/\/([a-zA-Z0-9.-]+)/i.exec(rawUrl);
  if (extMatch) {
    const host = extMatch[1].toLowerCase();
    const isDynamicHost = host.includes("{param}");
    const isLocalHost =
      host === "localhost" ||
      host === "127.0.0.1" ||
      /^192\.168\./.test(host) ||
      /^10\./.test(host);
    if (!isDynamicHost && !isLocalHost) {
      return null;
    }
  }

  const apiIdx = rawUrl.indexOf("/api/");
  if (apiIdx === -1) return null;

  let apiPath = rawUrl.slice(apiIdx).replace(/[?#].*$/, "").replace(/\/+$/, "");
  // Collapse consecutive {param} segments or trailing query artifacts cleanly
  return apiPath;
}

function extractWebSocketPath(rawUrl) {
  const wsIdx = rawUrl.indexOf("/ws/");
  if (wsIdx === -1) return null;
  return rawUrl.slice(wsIdx).replace(/[?#].*$/, "").replace(/\/+$/, "");
}

async function listTsFiles(dir) {
  const out = [];
  const entries = await fs.readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...(await listTsFiles(full)));
    } else if (entry.isFile() && /\.(ts|tsx)$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

async function main() {
  const restYaml = await fs.readFile(path.join(ROOT_DIR, "docs/api/rest_v1.yml"), "utf-8");
  const wsYaml = await fs.readFile(path.join(ROOT_DIR, "docs/api/websocket_v1.yml"), "utf-8");

  const restRoutes = parseRestSpec(restYaml);
  const wsAddresses = parseWebSocketSpec(wsYaml);
  const files = await listTsFiles(path.join(ROOT_DIR, "src"));

  let restValidated = 0;
  let wsValidated = 0;
  const failures = [];

  for (const filePath of files) {
    const content = await fs.readFile(filePath, "utf-8");
    const sourceFile = ts.createSourceFile(filePath, content, ts.ScriptTarget.Latest, true);
    const bindings = collectLocalBindings(sourceFile);
    const relPath = path.relative(ROOT_DIR, filePath);

    function visit(node) {
      if (
        ts.isCallExpression(node) &&
        ts.isIdentifier(node.expression) &&
        node.expression.text === "fetch" &&
        node.arguments.length > 0
      ) {
        const urlArg = node.arguments[0];
        const initArg = node.arguments[1];
        const methods = extractHttpMethods(initArg, bindings);
        const candidates = resolveExprStrings(urlArg, bindings);
        const line = sourceFile.getLineAndCharacterOfPosition(urlArg.getStart(sourceFile)).line + 1;

        for (const rawUrl of candidates) {
          const apiPath = extractDecaidApiPath(rawUrl);
          if (!apiPath) continue;

          for (const method of methods) {
            let matched = false;
            for (const [specPath, allowedMethods] of restRoutes.entries()) {
              if (matchRouteTemplate(specPath, apiPath) && allowedMethods.has(method)) {
                matched = true;
                break;
              }
            }

            if (matched) {
              restValidated++;
            } else {
              failures.push(`${relPath}:${line} - ${method} ${apiPath}`);
            }
          }
        }
      } else if (
        ts.isNewExpression(node) &&
        ts.isIdentifier(node.expression) &&
        node.expression.text === "WebSocket" &&
        node.arguments &&
        node.arguments.length > 0
      ) {
        const wsArg = node.arguments[0];
        const candidates = resolveExprStrings(wsArg, bindings);
        const line = sourceFile.getLineAndCharacterOfPosition(wsArg.getStart(sourceFile)).line + 1;

        for (const rawUrl of candidates) {
          const wsPath = extractWebSocketPath(rawUrl);
          if (!wsPath) continue;

          const matched = wsAddresses.some((addr) => matchRouteTemplate(addr, wsPath));
          if (matched) {
            wsValidated++;
          } else {
            failures.push(`${relPath}:${line} - WS ${wsPath}`);
          }
        }
      }

      ts.forEachChild(node, visit);
    }

    visit(sourceFile);
  }

  if (failures.length > 0) {
    console.error("Unsupported Decaid API or WebSocket calls detected:");
    for (const f of failures) {
      console.error(`  ${f}`);
    }
    process.exit(1);
  }

  console.log(
    `Decaid API Contract Check PASSED: ${restValidated} REST calls across ${restRoutes.size} OpenAPI routes, ${wsValidated} WebSocket calls across ${wsAddresses.length} AsyncAPI channels.`
  );
}

main().catch((err) => {
  console.error("Contract checker failed:", err);
  process.exit(1);
});
