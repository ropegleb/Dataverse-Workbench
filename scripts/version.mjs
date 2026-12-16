export function version(tag) {
  const m =
    /^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-(beta|rc)\.([1-9]\d*))?$/.exec(
      tag,
    );
  if (!m || m.slice(1, 4).some((n) => +n > 65535) || Number(m[5]) > 29999)
    throw Error("Invalid release tag");
  const build = m[4] ? Number(m[5]) + (m[4] === "rc" ? 30000 : 0) : 65535;
  return {
    version: [...m.slice(1, 4), build].join("."),
    version_name: tag.slice(1),
    preview: !!m[4],
  };
}
