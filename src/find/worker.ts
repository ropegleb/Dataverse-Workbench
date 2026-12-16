import { project, serialize } from "./export";
self.onmessage = ({ data }) => {
  try {
    const bytes = serialize(
      project(data.rows, data.keys, data.mode),
      data.format,
    );
    self.postMessage({ bytes });
  } catch (e) {
    self.postMessage({ error: String(e) });
  }
};
