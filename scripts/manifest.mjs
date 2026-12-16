import fs from "node:fs";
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
        "Build and run read-only Advanced Find queries from your Dynamics 365 tab.",
      minimum_chrome_version: "120",
      version: v,
      version_name,
      permissions: ["activeTab", "scripting", "storage"],
      icons: icons.icons,
      action: { ...icons.action, default_popup: "popup.html" },
    },
    null,
    2,
  ),
);
await import("./notices.mjs");
