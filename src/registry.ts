import type { ComponentType } from "react";
import {
  Search20Regular,
  Table20Regular,
  List20Regular,
} from "@fluentui/react-icons";
import type { Lang, Client } from "./types";
export type ToolProps = { client: Client; lang: Lang; toolId?: string };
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
  {
    id: "fields",
    name: { en: "All Fields", ru: "Все поля" },
    icon: Table20Regular,
    available: (client) => !!client.env.record?.id,
    requires: ["tables", "meta", "record"],
    load: () => import("./form/Inspector"),
  },
  {
    id: "options",
    name: { en: "Option Sets", ru: "Option Sets" },
    icon: List20Regular,
    available: (client) => !!client.env.record?.name,
    requires: ["tables", "meta", "record"],
    load: () => import("./form/Inspector"),
  },
];
export const available = (client: Client, registry = tools) =>
  registry.filter(
    (t) =>
      t.available(client) &&
      t.requires.every((k) => typeof client[k] === "function"),
  );
