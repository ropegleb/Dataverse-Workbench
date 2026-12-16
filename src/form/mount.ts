import type { AdminId } from "../admin/tools";
import type { Env, Lang } from "../types";
export type OverlayConfig = {
  env: Env;
  lang: Lang;
  dark: boolean;
  tool: "fields" | "options" | AdminId;
};
export type OverlayHost = typeof globalThis & {
  dvWorkbenchInspector?: (config: OverlayConfig) => boolean;
  dvWorkbenchDismiss?: () => void;
};

export async function mountInspector(config: OverlayConfig) {
  const target = { tabId: config.env.tab, frameIds: [0] };
  const [result] = await chrome.scripting.executeScript({
    target,
    world: "ISOLATED",
    files: ["assets/inspector.js"],
  });
  const [response] = await chrome.scripting.executeScript({
    target: { tabId: config.env.tab, documentIds: [result.documentId!] },
    world: "ISOLATED",
    func: (settings: OverlayConfig) =>
      (globalThis as OverlayHost).dvWorkbenchInspector?.(settings),
    args: [config],
  });
  if (!response?.result) throw Error("DISCONNECTED");
}
