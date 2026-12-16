import fs from "node:fs";
import { zipSync, unzipSync, strFromU8 } from "fflate";
import { createHash } from "node:crypto";
import { version } from "./version.mjs";
const v = JSON.parse(fs.readFileSync("package.json", "utf8")).version;
const release = version(process.env.RELEASE_TAG || "v" + v);
if (release.version_name !== v) throw Error("Tag and package version differ");
const files = {};
for (const file of fs.readdirSync("dist", { recursive: true })) {
  const path = file.replaceAll("\\", "/");
  if (fs.statSync("dist/" + path).isDirectory()) continue;
  if (
    !/^(manifest\.json|background\.js|index\.html|popup\.html|icons\/icon(16|24|32|48|64|128)\.png|assets\/[\w-]+\.(css|js)|THIRD_PARTY\.txt)$/.test(
      path,
    )
  )
    throw Error(path);
  const bytes = fs.readFileSync("dist/" + path);
  if (
    path.endsWith(".js") &&
    /Alpine Studio|northwind\.example|sourceMappingURL=/.test(bytes.toString())
  )
    throw Error("Development data");
  files[path] = bytes;
}
fs.mkdirSync("artifacts", { recursive: true });
const name = "dataverse-workbench-v" + v + ".zip";
const archive = zipSync(files, { level: 9 });
const verified = unzipSync(archive);
const manifest = JSON.parse(strFromU8(verified["manifest.json"]));
if (
  manifest.version !== release.version ||
  manifest.version_name !== v ||
  manifest.host_permissions ||
  !verified["assets/inspector.js"] ||
  !verified[manifest.background.service_worker] ||
  !verified[manifest.action.default_popup]
)
  throw Error("Manifest mismatch");
for (const path of Object.values(manifest.icons))
  if (!verified[path]) throw Error(path);
fs.writeFileSync("artifacts/" + name, archive);
fs.writeFileSync(
  "artifacts/" + name + ".sha256",
  createHash("sha256").update(archive).digest("hex") + "  " + name + "\n",
);
console.log(name, archive.length, manifest.version);
