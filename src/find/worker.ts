import { project, serialize } from "./export";
import { checkWorkbook } from "./checkWorkbook";
self.onmessage = ({ data }) => {
  try {
    const result = data.excel
      ? checkWorkbook(data.excel)
      : {
          bytes: serialize(
            project(data.rows, data.keys, data.mode),
            data.format,
          ),
        };
    self.postMessage(result);
  } catch (e) {
    self.postMessage({ error: e instanceof Error ? e.message : String(e) });
  }
};
