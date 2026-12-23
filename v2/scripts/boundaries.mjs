import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { posix } from "node:path";
import ts from "typescript";

const layers = {
  domain: [],
  application: ["domain"],
  infrastructure: ["application", "domain"],
  features: ["application", "ui", "domain"],
  ui: [],
  app: ["domain", "application", "features", "ui", "infrastructure"],
};
function check(files) {
  const graph = new Map();
  for (const [name, source] of Object.entries(files)) {
    const layer = name.split("/")[0];
    assert.ok(Object.hasOwn(layers, layer), `Unknown layer ${name}`);
    const links = [];
    const file = ts.createSourceFile(name, source, ts.ScriptTarget.Latest, true);
    function visit(node) {
      if (
        layer !== "infrastructure" &&
        ts.isIdentifier(node) &&
        [
          "fetch",
          "indexedDB",
          "XMLHttpRequest",
          "localStorage",
          "sessionStorage",
          "WebSocket",
        ].includes(node.text)
      )
        throw Error(`${name} must use an adapter for ${node.text}`);
      if (
        ["domain", "application"].includes(layer) &&
        ts.isIdentifier(node) &&
        ["window", "document", "navigator"].includes(node.text)
      )
        throw Error(`${name} must be browser-independent`);
      const dynamic =
        ts.isCallExpression(node) &&
        (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
          node.expression.getText() === "require");
      const spec = dynamic ? node.arguments[0] : node.moduleSpecifier;
      if (dynamic || spec) {
        assert.ok(spec && ts.isStringLiteral(spec), `Non-static dependency in ${name}`);
        const id = spec.text;
        if (id.startsWith(".")) {
          const base = posix.normalize(posix.join(posix.dirname(name), id));
          const target = [
            base,
            `${base}.ts`,
            `${base}.tsx`,
            `${base}/index.ts`,
            `${base}/index.tsx`,
          ].find((f) => Object.hasOwn(files, f));
          if (!target) throw Error(`Unresolved import ${name} → ${base}`);
          const dependency = target.split("/")[0];
          if (layer !== dependency && !layers[layer].includes(dependency))
            throw Error(`Forbidden import ${name} → ${target}`);
          links.push(target);
        } else {
          const allowed =
            layer === "infrastructure"
              ? ["zod", "dexie"]
              : layer === "app"
                ? ["react", "react-dom", "@tanstack/react-router"]
                : ["features", "ui"].includes(layer)
                  ? ["react", "react-dom"]
                  : [];
          const pkg = id.startsWith("@") ? id.split("/").slice(0, 2).join("/") : id.split("/")[0];
          if (!allowed.includes(pkg)) throw Error(`Forbidden package ${name} → ${id}`);
        }
      }
      ts.forEachChild(node, visit);
    }
    if (!name.endsWith(".css")) visit(file);
    graph.set(name, links);
  }
  const done = new Set(),
    active = new Set();
  function walk(file) {
    if (done.has(file)) return;
    if (active.has(file)) throw Error(`Dependency cycle at ${file}`);
    active.add(file);
    for (const next of graph.get(file)) walk(next);
    active.delete(file);
    done.add(file);
  }
  for (const file of graph.keys()) walk(file);
}

assert.throws(
  () => check({ "features/a.ts": 'import "../infrastructure/b"', "infrastructure/b.ts": "" }),
  /Forbidden import/,
);
assert.throws(() => check({ "domain/a.ts": 'import("react")' }), /Forbidden package/);
assert.throws(
  () => check({ "domain/a.ts": 'import "./b"', "domain/b.ts": 'export * from "./a"' }),
  /cycle/,
);
assert.throws(() => check({ "features/a.ts": 'window.fetch("/")' }), /adapter/);
const sources = {};
for (const path of readdirSync("src", { recursive: true })) {
  if (/\.(tsx?|css)$/.test(path))
    sources[path.replaceAll("\\", "/")] = readFileSync(`src/${path}`, "utf8");
}
check(sources);
// Phase 1 contains synthetic in-source fixtures only. Reject data dumps
// and common identifying fields before a test or a build can consume them.
function checkFixture(path, text) {
  // The event schema and synthetic owner checks exercise the provider's ownership field.
  // Keep the rejection for literal athlete IDs and all other fixtures.
  const allowedOwner = {
    "resources.ts": "text",
    "sharing.test.ts": "owner",
    "authentication.mjs": '"test"',
  }[path];
  if (allowedOwner)
    text = text.replaceAll("athlete_id: " + allowedOwner + ",", "athleteId: " + allowedOwner + ",");
  if (
    !/\.(tsx?|mjs|css|html)$/.test(path) ||
    /\b(?:i\d{7,}|ghp_\w+|github_pat_\w+)\b|[\w.+-]+@[\w.-]+\.[a-z]{2,}|\b(?:latitude|longitude|start_latlng|athlete_id)\b["']?\s*:|[a-z]:[\\/]Users[\\/]|\bBearer\s+[\w.-]{16,}/i.test(
      text,
    )
  )
    throw Error(`Unexpected fixture or possible personal data in ${path}`);
}
assert.throws(() => checkFixture("sample.ts", "person@example.invalid"), /personal data/);
assert.throws(() => checkFixture("authentication.mjs", 'athlete_id: "i123",'), /personal data/);
assert.throws(() => checkFixture("ride.fit", ""), /Unexpected fixture/);
for (const dir of ["src", "tests"]) {
  for (const path of readdirSync(dir, { recursive: true, withFileTypes: true })) {
    if (path.isFile())
      checkFixture(path.name, readFileSync(posix.join(path.parentPath, path.name), "utf8"));
  }
}
console.log("Layer, package, browser API and cycle checks passed");
