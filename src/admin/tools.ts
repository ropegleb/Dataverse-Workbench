import {
  Building20Regular,
  People20Regular,
  Person20Regular,
  ShieldCheckmark20Regular,
  Clock20Regular,
  Code20Regular,
  Table20Regular,
} from "@fluentui/react-icons";
export const adminTools = [
  {
    id: "environment",
    icon: Building20Regular,
    en: "Environment Info",
    ru: "О среде",
  },
  {
    id: "jobs",
    icon: Clock20Regular,
    en: "System Jobs",
    ru: "Системные задания",
  },
  {
    id: "traces",
    icon: Code20Regular,
    en: "Plugin Trace Log",
    ru: "Журнал плагинов",
  },
  {
    id: "user",
    icon: Person20Regular,
    en: "User Inspector",
    ru: "Пользователь",
  },
  {
    id: "users",
    icon: People20Regular,
    en: "Compare Users",
    ru: "Сравнить пользователей",
  },
  {
    id: "access",
    icon: ShieldCheckmark20Regular,
    en: "Check Record Access",
    ru: "Права на запись",
  },
  {
    id: "compare",
    icon: Table20Regular,
    en: "Record Compare",
    ru: "Сравнить записи",
  },
] as const;
export type AdminId = (typeof adminTools)[number]["id"];
export const isAdmin = (id: string): id is AdminId =>
  adminTools.some((item) => item.id === id);
export const needsRecord = (id: string) => id === "access" || id === "compare";
