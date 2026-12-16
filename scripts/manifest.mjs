import fs from "node:fs";
import { build } from "vite";
// Chrome injects a classic script into an isolated world on explicit invocation.
await build({
  configFile: false,
  publicDir: false,
  define: { "process.env.NODE_ENV": JSON.stringify("production") },
  esbuild: { jsx: "automatic" },
  build: {
    rollupOptions: {
      onwarn(warning, warn) {
        if (warning.code !== "MODULE_LEVEL_DIRECTIVE") warn(warning);
      },
    },
    target: "chrome120",
    emptyOutDir: false,
    lib: {
      entry: "src/form/overlay.tsx",
      name: "WorkbenchInspector",
      formats: ["iife"],
      fileName: () => "assets/inspector.js",
    },
  },
});
import { version } from "./version.mjs";
const pkg = JSON.parse(fs.readFileSync("package.json", "utf8"));
const { version: v, version_name } = version("v" + pkg.version);
const icons = JSON.parse(
  fs.readFileSync("Dataverse-Workbench-Layers/manifest-fragment.json", "utf8"),
);
fs.writeFileSync(
  "dist/manifest.json",
  JSON.stringify(
    {
      manifest_version: 3,
      name: "Dataverse Workbench",
      description:
        "Search Dataverse, inspect records and choices, and work with forms on your Dynamics 365 tab.",
      minimum_chrome_version: "120",
      version: v,
      version_name,
      permissions: [
        "activeTab",
        "scripting",
        "storage",
        "declarativeNetRequestWithHostAccess",
      ],
      background: { service_worker: "background.js", type: "module" },
      icons: icons.icons,
      action: { ...icons.action, default_popup: "popup.html" },
    },
    null,
    2,
  ),
);
await import("./notices.mjs");
