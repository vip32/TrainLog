import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { defineConfig } from "vite";

// A classic bundle works under file:// without fetching an ES module.
// Credentials are never Vite configuration. Each build has exactly one entry.
export default defineConfig(({ mode, command }) => {
  const lab = mode === "lab";
  const preview = mode === "preview-test";
  const authTest = mode === "auth-test";
  const app = !lab && !preview;
  const approved = process.env.TRAINLOG_OAUTH_APPROVED === "true";
  const entry = lab ? "tests/lab.ts" : preview ? "tests/preview.tsx" : "src/app/main.tsx";
  const outDir = !app || authTest ? `test-results/${mode}` : "dist";
  const dev = command === "serve";
  const connections = [
    ...(dev ? ["'self'", "ws://localhost:*", "ws://127.0.0.1:*"] : []),
    ...(app ? ["https://intervals.icu"] : []),
  ];
  const configureHtml = (html: string) =>
    html
      .replace(
        "connect-src 'self' ws://localhost:* ws://127.0.0.1:*",
        `connect-src ${connections.join(" ") || "'none'"}`,
      )
      .replace("/src/app/main.tsx", `/${entry}`);
  return {
    base: "./",
    define: {
      ...(!dev && { "process.env.NODE_ENV": JSON.stringify("production") }),
      // Test the other approval state with intercepted requests outside the release directory.
      __OAUTH_ENABLED__: JSON.stringify(authTest ? !approved : approved),
      __SCENERY__: JSON.stringify(app ? readFileSync("../peaks.svg").toString("base64") : ""),
    },
    build: {
      outDir,
      emptyOutDir: true,
      lib: {
        entry,
        formats: ["iife"],
        name: "TrainLog",
        fileName: () => "app.js",
        cssFileName: "app",
      },
    },
    plugins: [
      {
        name: "dev-entry",
        apply: "serve",
        transformIndexHtml: { order: "pre", handler: configureHtml },
      },
      {
        name: "static-entry",
        apply: "build",
        enforce: "post",
        generateBundle(_, bundle) {
          const html = lab
            ? readFileSync("tests/lab.html", "utf8")
            : configureHtml(readFileSync("index.html", "utf8")).replace(
                `<script type="module" src="/${entry}"></script>`,
                '<link rel="stylesheet" href="./app.css"><script defer src="./app.js"></script>',
              );
          let index = html;
          if (app) {
            // The download runs from one file. Pin its script instead of allowing arbitrary inline JS.
            const js = bundle["app.js"],
              css = bundle["app.css"];
            if (js?.type !== "chunk" || css?.type !== "asset") throw Error("Missing local assets");
            // HTML tokenization replaces literal NULs in router keys before CSP checks the hash.
            const script = js.code
              .replace(/<\/script/gi, "<\\/script")
              .replaceAll("\0", "\\x00")
              .replaceAll("\r\n", "\n");
            const hash = createHash("sha256").update(script).digest("base64");
            const styles =
              typeof css.source === "string" ? css.source : new TextDecoder().decode(css.source);
            // Pages can revalidate the document while keeping the previous assets fresh.
            const version = (content: string) =>
              createHash("sha256").update(content).digest("hex").slice(0, 16);
            index = html
              .replace("./app.js", `./app.js?v=${version(js.code)}`)
              .replace("./app.css", `./app.css?v=${version(styles)}`);
            const source = html
              .replace("script-src 'self'", `script-src 'sha256-${hash}'`)
              .replace(
                '<link rel="stylesheet" href="./app.css"><script defer src="./app.js"></script>',
                () => `<style>${styles}</style>`,
              )
              .replace("</body>", () => `<script>${script}</script></body>`);
            this.emitFile({ type: "asset", fileName: "TrainLog.html", source });
          }
          this.emitFile({ type: "asset", fileName: "index.html", source: index });
        },
      },
    ],
  };
});
