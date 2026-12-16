import fs from "node:fs";
const packages = JSON.parse(
  fs.readFileSync("package-lock.json", "utf8"),
).packages;
const notices = new Map();
for (const [folder, pkg] of Object.entries(packages)) {
  if (!folder || pkg.dev || !fs.existsSync(folder)) continue;
  const name = folder.split("node_modules/").at(-1);
  const license = fs
    .readdirSync(folder)
    .find((s) => /^licen[cs]e(\.|$)/i.test(s));
  let text;
  if (license) text = fs.readFileSync(folder + "/" + license, "utf8");
  // The npm tarball omits https://github.com/lddubeau/saxes/blob/v6.0.0/LICENSE
  else if (name === "saxes" && pkg.version === "6.0.0")
    text = fs.readFileSync(
      new URL("./saxes-LICENSE.txt", import.meta.url),
      "utf8",
    );
  else if (pkg.license === "MIT") {
    const owner = name.startsWith("embla-carousel")
      ? "David Jerleke"
      : "Microsoft Corporation";
    text = fs
      .readFileSync("node_modules/@fluentui/react-components/LICENSE", "utf8")
      .replace("@fluentui/react-components", name)
      .replace("Microsoft Corporation", owner);
  } else throw Error("Review license " + name);
  const names = notices.get(text) || [];
  names.push(name + " " + pkg.version + " (" + pkg.license + ")");
  notices.set(text, names);
}
fs.writeFileSync(
  "dist/THIRD_PARTY.txt",
  Array.from(notices, ([text, names]) => names.join("\n") + "\n\n" + text).join(
    "\n\n----\n\n",
  ),
);
