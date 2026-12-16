import type { ComponentType } from "react";
import { Search20Regular } from "@fluentui/react-icons";
import type { Lang, Client } from "./types";
export type ToolProps = { client: Client; lang: Lang };
export type Tool = {
  id: string;
  name: Record<Lang, string>;
  icon: ComponentType;
  available: (client: Client) => boolean;
  requires: (keyof Client)[];
  load: () => Promise<{ default: ComponentType<ToolProps> }>;
};
export const tools: Tool[] = [
  {
    id: "find",
    name: { en: "Advanced Find", ru: "Расширенный поиск" },
    icon: Search20Regular,
    available: () => true,
    requires: ["tables", "read", "meta"],
    load: () => import("./find/Workspace"),
  },
];
export const available = (client: Client, registry = tools) =>
  registry.filter(
    (t) =>
      t.available(client) &&
      t.requires.every((k) => typeof client[k] === "function"),
  );
