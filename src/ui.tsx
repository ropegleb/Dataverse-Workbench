import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import {
  ChevronDown16Regular,
  Dismiss20Regular,
  Search16Regular,
} from "@fluentui/react-icons";
import type { Lang } from "./types";
export const Language = createContext<Lang>("en");
export function useT() {
  const l = useContext(Language);
  return (en: string, ru: string) => (l === "ru" ? ru : en);
}
export function Dialog({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <section>
        <div className="row">
          <h2>{title}</h2>
          <span className="spacer" />
          <button aria-label="Close" onClick={close}>
            <Dismiss20Regular />
          </button>
        </div>
        {children}
      </section>
    </dialog>
  );
}
export type Option = [string, string, string?];
export function Picker({
  label,
  options,
  value,
  change,
  icon,
  placeholder,
}: {
  label: string;
  options: Option[];
  value: string;
  change: (s: string) => void;
  icon?: ReactNode;
  placeholder?: string;
}) {
  const t = useT(),
    ref = useRef<HTMLButtonElement>(null);
  const [open, set] = useState(false),
    [search, query] = useState(""),
    [index, focus] = useState(0);
  const current = options.find((o) => o[0] === value);
  const list = options
    .filter((o) => o.join(" ").toLowerCase().includes(search.toLowerCase()))
    .slice(0, 120);
  const pos = ref.current?.getBoundingClientRect();
  const width = Math.min(380, innerWidth - 24);
  const select = (s: string) => {
    set(false);
    change(s);
    ref.current?.focus();
  };
  const host = ref.current?.closest("dialog") || document.body;
  return (
    <>
      <button
        ref={ref}
        aria-label={label}
        aria-expanded={open}
        className="picker"
        title={current?.[1] || value || label}
        onClick={() => {
          query("");
          focus(0);
          set(true);
        }}
      >
        {icon}
        <span>{current?.[1] || value || placeholder || label}</span>
        <ChevronDown16Regular />
      </button>
      {open &&
        pos &&
        createPortal(
          <div
            className="back"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) set(false);
            }}
          >
            <div
              className="picklist"
              style={{
                width,
                left: Math.min(pos.left, innerWidth - width - 10),
                ...(pos.bottom + 320 > innerHeight && pos.top > 320
                  ? { bottom: innerHeight - pos.top + 4 }
                  : { top: pos.bottom + 4 }),
              }}
              onKeyDown={(e) => {
                if (e.key === "Escape" || e.key === "Tab") {
                  e.preventDefault();
                  set(false);
                  ref.current?.focus();
                }
                if (e.key === "Enter" && list[index]) {
                  e.preventDefault();
                  select(list[index][0]);
                }
                if (["ArrowDown", "ArrowUp"].includes(e.key)) {
                  e.preventDefault();
                  const n = Math.max(
                    0,
                    Math.min(
                      list.length - 1,
                      index + (e.key === "ArrowDown" ? 1 : -1),
                    ),
                  );
                  focus(n);
                  e.currentTarget
                    .querySelectorAll("button")
                    .item(n)
                    ?.scrollIntoView({ block: "nearest" });
                }
              }}
            >
              <label className="row">
                <Search16Regular />
                <input
                  autoFocus
                  placeholder={t("Search", "Поиск")}
                  aria-label={label}
                  value={search}
                  onChange={(e) => {
                    query(e.target.value);
                    focus(0);
                  }}
                />
              </label>
              <div>
                {list.map(([k, n, d], i) => (
                  <button
                    key={k}
                    className={index === i ? "hot" : ""}
                    onClick={() => select(k)}
                  >
                    <span>{n}</span>
                    <small>{d}</small>
                  </button>
                ))}
                {!list.length && <p>{t("No matches", "Нет совпадений")}</p>}
              </div>
            </div>
          </div>,
          host,
        )}
    </>
  );
}
export function Menu({
  label,
  children,
}: {
  label: ReactNode;
  children: ReactNode;
}) {
  const [open, set] = useState(false),
    ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (e: Event) => {
      if (!ref.current?.contains(e.target as Node)) set(false);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, []);
  return (
    <div
      className="menu"
      ref={ref}
      onKeyDown={(e) => {
        if (e.key === "Escape") set(false);
      }}
    >
      <button aria-expanded={open} onClick={() => set(!open)}>
        {label}
        <ChevronDown16Regular />
      </button>
      {open && (
        <div className="popover" onClick={() => set(false)}>
          {children}
        </div>
      )}
    </div>
  );
}
