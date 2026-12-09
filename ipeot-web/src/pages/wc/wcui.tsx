import type { ButtonHTMLAttributes, ReactNode } from "react";
import { Link, useNavigate } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { Bell, ChevronRight } from "lucide-react";
import { api } from "../../api";
import { cx } from "../../lib/format";

export type WcContext = {
  workCentre: { work_centre_id: number; work_centre_code: string; work_centre_name: string; work_centre_type: string } | null;
  user: { id: number; name: string; designation: string | null; cpf: string; mobile: string | null };
  isCoordinator: boolean;
  cycle: WcCycle | null;
  badges: { new_unscheduled: number; unread: number; pending_access: number };
};

export type WcCycle = {
  cycle_id: number;
  cycle_code: string;
  title: string;
  status: string;
  submission_open_at: string;
  submission_close_at: string;
  fy_label: string;
  days_left: number;
  is_open: boolean;
};

export function useWcContext() {
  return useQuery({ queryKey: ["wc-context"], queryFn: () => api<WcContext>("/api/crud/v1/wc/context"), staleTime: 30_000 });
}

export const WC_API = "/api/crud/v1/wc";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function toDate(v: string | Date | null | undefined) {
  if (!v) return null;
  const d = v instanceof Date ? v : new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function fmtDate(v: string | Date | null | undefined, fallback = "—") {
  const d = toDate(v);
  if (!d) return fallback;
  return `${String(d.getDate()).padStart(2, "0")}-${MONTHS[d.getMonth()]}-${d.getFullYear()}`;
}

export function fmtShort(v: string | Date | null | undefined, fallback = "—") {
  const d = toDate(v);
  if (!d) return fallback;
  return `${String(d.getDate()).padStart(2, "0")}-${MONTHS[d.getMonth()]}`;
}

export function fmtTime(v: string | Date | null | undefined) {
  const d = toDate(v);
  if (!d) return "";
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

export function fmtWhen(v: string | Date | null | undefined) {
  const d = toDate(v);
  if (!d) return "—";
  const today = new Date();
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  const t = d.getTime();
  if (t >= start) return `Today ${fmtTime(d)}`;
  if (t >= start - 86_400_000) return `Yesterday ${fmtTime(d)}`;
  return d.getFullYear() === today.getFullYear() ? fmtShort(d) : fmtDate(d);
}

export function fmtSize(bytes: number | null | undefined) {
  if (!bytes) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function isoDay(v: string | Date | null | undefined) {
  const d = toDate(v);
  if (!d) return "";
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export const wcInput =
  "h-10 w-full rounded-[10px] border border-wc-line bg-white px-3 text-[13.5px] text-wc-ink outline-none transition placeholder:text-wc-ink3 focus:border-[#d9a441] focus:ring-2 focus:ring-[#ffe49a] disabled:bg-wc-line-soft/60 disabled:text-wc-ink2";
export const wcTextarea =
  "min-h-[84px] w-full rounded-[10px] border border-wc-line bg-white px-3 py-2.5 text-[13.5px] leading-relaxed text-wc-ink outline-none transition placeholder:text-wc-ink3 focus:border-[#d9a441] focus:ring-2 focus:ring-[#ffe49a]";

export function Field({ label, req, hint, children, className }: { label: string; req?: boolean; hint?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <label className={cx("flex flex-col gap-1.5", className)}>
      <span className="text-[12.5px] font-semibold text-wc-ink2">
        {label}
        {req ? <span className="ml-0.5 text-wc-red-ink">*</span> : null}
      </span>
      {children}
      {hint ? <span className="text-[11.5px] text-wc-ink3">{hint}</span> : null}
    </label>
  );
}

type BtnVariant = "primary" | "outline" | "soft" | "ghost" | "danger";

export function Btn({ variant = "outline", className, children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: BtnVariant }) {
  return (
    <button type="button" {...rest} className={cx(btnClass(variant), className)}>
      {children}
    </button>
  );
}

export function btnClass(variant: BtnVariant = "outline") {
  return cx(
    "inline-flex h-10 items-center justify-center gap-2 rounded-[11px] px-4 text-[13.5px] font-semibold whitespace-nowrap no-underline transition disabled:cursor-not-allowed disabled:opacity-50",
    variant === "primary" && "bg-gradient-to-b from-[#b4721f] to-[#8e5713] text-white shadow-[0_6px_14px_-6px_rgb(142_87_19/0.7)] hover:from-[#a9691a] hover:to-[#7f4c0f]",
    variant === "outline" && "border border-[#ecd9a8] bg-white text-wc-ink shadow-[0_1px_2px_rgb(150_100_20/0.08)] hover:bg-wc-yellow-soft",
    variant === "soft" && "bg-wc-yellow text-wc-ink hover:bg-[#ffdb7a]",
    variant === "ghost" && "text-wc-gold hover:bg-wc-yellow-soft",
    variant === "danger" && "border border-[#f3c9c4] bg-white text-wc-red-ink hover:bg-wc-red",
  );
}

export function Card({ title, right, children, className, bodyClass }: { title?: ReactNode; right?: ReactNode; children: ReactNode; className?: string; bodyClass?: string }) {
  return (
    <section className={cx("rounded-[16px] border border-wc-line bg-white shadow-wc", className)}>
      {title || right ? (
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-wc-line-soft px-5 py-3.5">
          <h2 className="text-[14.5px] font-semibold text-wc-ink">{title}</h2>
          {right ? <div className="flex flex-wrap items-center gap-2 text-[12.5px] text-wc-ink3">{right}</div> : null}
        </header>
      ) : null}
      <div className={cx("p-5", bodyClass)}>{children}</div>
    </section>
  );
}

export type Tone = "gold" | "yellow" | "tan" | "green" | "peach" | "blue" | "red" | "gray" | "solid" | "ok" | "act" | "no" | "wait" | "draft";

const TONES: Record<Tone, string> = {
  gold: "bg-wc-badge text-[#3a2a05]",
  yellow: "bg-wc-yellow-soft text-[#7a5600] ring-1 ring-[#f4dc8c]",
  tan: "bg-wc-tan text-wc-tan-ink",
  green: "bg-wc-green text-wc-green-ink",
  peach: "bg-wc-peach text-wc-peach-ink",
  blue: "bg-wc-blue text-wc-blue-ink",
  red: "bg-wc-red text-wc-red-ink",
  gray: "bg-[#f1ede3] text-wc-ink2",
  solid: "bg-wc-gold text-white",
  ok: "bg-wc-green text-wc-green-ink",
  act: "bg-wc-peach text-wc-peach-ink",
  no: "bg-wc-red text-wc-red-ink",
  wait: "bg-wc-yellow-soft text-[#7a5600]",
  draft: "bg-[#f1ede3] text-wc-ink2",
};

export function Pill({ tone = "tan", children, className, dot }: { tone?: Tone; children: ReactNode; className?: string; dot?: boolean }) {
  return (
    <span className={cx("inline-flex items-center gap-1.5 rounded-full px-2.5 py-[3px] text-[11.5px] font-semibold whitespace-nowrap", TONES[tone], className)}>
      {dot ? <i className="size-1.5 rounded-full bg-current opacity-80" /> : null}
      {children}
    </span>
  );
}

export function Count({ n, tone = "gold" }: { n: ReactNode; tone?: "gold" | "light" | "red" }) {
  return (
    <span
      className={cx(
        "inline-flex min-w-[22px] items-center justify-center rounded-full px-1.5 py-px text-[11px] leading-[18px] font-bold",
        tone === "gold" && "bg-wc-badge text-[#3a2a05]",
        tone === "light" && "bg-[#f6ebcf] text-wc-tan-ink",
        tone === "red" && "bg-[#e5372a] text-white",
      )}
    >
      {n}
    </span>
  );
}

const DEPT_TONE: Record<string, Tone> = { D1: "blue", D2: "green", D3: "green", D4: "peach", D5: "blue", D6: "peach", D7: "green", TSG: "tan" };

export function deptTone(code?: string | null): Tone {
  if (!code) return "tan";
  return DEPT_TONE[code] || "tan";
}

export function DeptChip({ code, label }: { code?: string | null; label: ReactNode }) {
  return (
    <Pill tone={deptTone(code)} className="max-w-full leading-snug whitespace-normal!">
      {label}
    </Pill>
  );
}

export function categoryTone(code?: string | null, label?: string | null): Tone {
  if (label === "Pending IPEOT review") return "wait";
  if (code === "SCHEDULED") return "yellow";
  if (code === "UNSCHEDULED") return "peach";
  if (code === "SHORT_TERM") return "blue";
  return "tan";
}

export function Tabs<T extends string>({ items, value, onChange, size = "md" }: { items: { id: T; label: ReactNode; count?: number }[]; value: T; onChange: (v: T) => void; size?: "sm" | "md" }) {
  return (
    <div className="flex flex-wrap gap-2" role="tablist">
      {items.map((t) => {
        const on = t.id === value;
        return (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={on}
            onClick={() => onChange(t.id)}
            className={cx(
              "inline-flex items-center gap-2 rounded-full border font-semibold transition",
              size === "md" ? "h-10 px-4 text-[13.5px]" : "h-8 px-3 text-[12.5px]",
              on ? "border-[#f3cf62] bg-wc-yellow text-wc-ink shadow-[0_4px_12px_-6px_rgb(200_150_30/0.6)]" : "border-wc-line bg-white text-wc-ink2 hover:bg-wc-yellow-soft",
            )}
          >
            {t.label}
            {t.count !== undefined ? <Count n={t.count} tone={on ? "gold" : "light"} /> : null}
          </button>
        );
      })}
    </div>
  );
}

export function Stepper({ steps, current, compact }: { steps: string[]; current: number; compact?: boolean }) {
  return (
    <ol className="flex w-full items-start">
      {steps.map((s, i) => {
        const done = i < current;
        const on = i === current;
        return (
          <li key={s} className="relative flex flex-1 flex-col items-center text-center">
            {i > 0 ? <span className={cx("absolute top-[13px] right-1/2 h-[3px] w-full -translate-y-1/2 rounded", done || on ? "bg-[#e3a83a]" : "bg-wc-line")} /> : null}
            <span
              className={cx(
                "relative z-[1] grid size-[26px] place-items-center rounded-full text-[11.5px] font-bold",
                done && "bg-wc-gold text-white",
                on && "bg-wc-badge text-[#3a2a05] ring-4 ring-wc-yellow-soft",
                !done && !on && "border border-wc-line bg-white text-wc-ink3",
              )}
            >
              {done ? "✓" : i + 1}
            </span>
            <span className={cx("mt-1.5 px-1 leading-tight", compact ? "text-[10.5px]" : "text-[11.5px]", on ? "font-semibold text-wc-ink" : "text-wc-ink3")}>{s}</span>
          </li>
        );
      })}
    </ol>
  );
}

export function PageHead({ crumbs, title, sub, right }: { crumbs: { label: string; to?: string }[]; title: ReactNode; sub?: ReactNode; right?: ReactNode }) {
  const ctx = useWcContext();
  const navigate = useNavigate();
  const unread = ctx.data?.badges.unread || 0;
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1 text-[12px] text-wc-ink3">
          {crumbs.map((c, i) => (
            <span key={c.label + i} className="inline-flex items-center gap-1">
              {i > 0 ? <ChevronRight className="size-3" /> : null}
              {c.to ? (
                <Link to={c.to} className="text-wc-ink3 no-underline hover:text-wc-gold">
                  {c.label}
                </Link>
              ) : (
                <span className={i === crumbs.length - 1 ? "font-medium text-wc-ink2" : ""}>{c.label}</span>
              )}
            </span>
          ))}
        </nav>
        <h1 className="mt-1 text-[22px] leading-tight font-bold tracking-[-0.01em] text-wc-ink">{title}</h1>
        {sub ? <p className="mt-1 text-[13px] text-wc-ink2">{sub}</p> : null}
      </div>
      <div className="ml-auto flex flex-wrap items-center justify-end gap-2.5">
        {right}
        <button type="button" onClick={() => navigate("/wc/notifications")} className={cx(btnClass("outline"), "h-9 px-3")}>
          <Bell className="size-4 text-wc-gold" />
          Notifications
          {unread ? <Count n={unread} /> : null}
        </button>
      </div>
    </div>
  );
}

export function Loading({ label = "Loading…" }: { label?: string }) {
  return <div className="rounded-[16px] border border-wc-line bg-white p-10 text-center text-sm text-wc-ink3">{label}</div>;
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-xl border border-dashed border-wc-line bg-wc-panel px-4 py-6 text-center text-[13px] text-wc-ink3">{children}</p>;
}

export function Banner({ tone = "yellow", children }: { tone?: "yellow" | "red" | "green" | "blue"; children: ReactNode }) {
  return (
    <div
      className={cx(
        "rounded-xl border px-4 py-3 text-[13px] leading-relaxed",
        tone === "yellow" && "border-[#f4dc8c] bg-wc-yellow-soft text-[#6b4c00]",
        tone === "red" && "border-[#f3c9c4] bg-wc-red text-wc-red-ink",
        tone === "green" && "border-[#cfe5c2] bg-wc-green text-wc-green-ink",
        tone === "blue" && "border-[#c9def2] bg-wc-blue text-wc-blue-ink",
      )}
    >
      {children}
    </div>
  );
}

export function OngcLogo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} role="img" aria-label="ONGC">
      <rect width="64" height="64" rx="8" fill="#c8102e" />
      <text x="32" y="15" textAnchor="middle" fontSize="7.5" fontWeight="700" fill="#fff" fontFamily="sans-serif">
        ओएनजीसी
      </text>
      <circle cx="32" cy="32" r="11" fill="none" stroke="#fff" strokeWidth="2" />
      <path d="M32 21v22M26 27l6-6 6 6M27 38h10" stroke="#fff" strokeWidth="2" fill="none" strokeLinecap="round" />
      <text x="32" y="57" textAnchor="middle" fontSize="11" fontWeight="800" fill="#fff" fontFamily="sans-serif" letterSpacing="1">
        ONGC
      </text>
    </svg>
  );
}

export function IpeotLogo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} role="img" aria-label="IPEOT">
      <defs>
        <linearGradient id="ipeot-g" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f6c445" />
          <stop offset="1" stopColor="#b4721f" />
        </linearGradient>
      </defs>
      <circle cx="32" cy="32" r="30" fill="#fff" stroke="url(#ipeot-g)" strokeWidth="3" />
      <path d="M32 12c7 10 12 16 12 23a12 12 0 0 1-24 0c0-7 5-13 12-23z" fill="url(#ipeot-g)" />
      <path d="M27 37a5 5 0 0 0 5 5" stroke="#fff" strokeWidth="2.5" fill="none" strokeLinecap="round" />
      <text x="32" y="58" textAnchor="middle" fontSize="7" fontWeight="800" fill="#8b5310" fontFamily="sans-serif" letterSpacing="0.6">
        IPEOT
      </text>
    </svg>
  );
}

export function RigSkyline({ className, opacity = 1 }: { className?: string; opacity?: number }) {
  return (
    <svg viewBox="0 0 320 140" preserveAspectRatio="xMidYMax meet" className={className} aria-hidden="true" style={{ opacity }}>
      <defs>
        <linearGradient id="rig-a" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f2b12c" />
          <stop offset="1" stopColor="#f7cf6b" />
        </linearGradient>
        <linearGradient id="rig-b" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffe3a0" stopOpacity="0.9" />
          <stop offset="1" stopColor="#fff1c9" stopOpacity="0.4" />
        </linearGradient>
      </defs>
      <path d="M0 112c40-10 70 6 110-2s70-18 110-8 70 12 100 4v34H0z" fill="url(#rig-b)" />
      <g fill="url(#rig-a)">
        <path d="M38 118 50 30h4l12 88h-5l-3-22h-12l-3 22zm9-28h10l-2-16h-6zm2-22h6l-2-14h-2z" />
        <rect x="49" y="22" width="6" height="8" />
        <path d="M84 118V84h8v-8h10v8h8v34z" />
        <rect x="114" y="92" width="22" height="26" rx="3" />
        <rect x="140" y="98" width="16" height="20" rx="3" />
        <path d="M170 118 178 58h3l8 60h-4l-2-14h-8l-2 14zm6-20h6l-1-12h-4z" />
        <rect x="176" y="52" width="4" height="6" />
        <path d="M206 118V96h28v22z" />
        <path d="M212 96V80h4v16zM224 96V74h4v22z" />
        <path d="M250 118 258 70h3l8 48h-4l-2-12h-8l-2 12zm6-18h5l-1-10h-3z" />
        <rect x="280" y="100" width="20" height="18" rx="3" />
        <rect x="16" y="104" width="16" height="14" rx="2" />
      </g>
      <path d="M0 122c50-8 90 8 150 0s100-10 170-2v20H0z" fill="#fbe2a2" opacity="0.8" />
      <path d="M0 130c60-6 110 6 170 0s100-6 150 0v10H0z" fill="#f8d47c" opacity="0.6" />
    </svg>
  );
}

export function Kv({ k, v }: { k: ReactNode; v: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className="text-[11.5px] font-medium tracking-wide text-wc-ink3 uppercase">{k}</span>
      <span className="text-[13.5px] text-wc-ink">{v || "—"}</span>
    </div>
  );
}

export function SectionLabel({ children }: { children: ReactNode }) {
  return <p className="text-[11px] font-bold tracking-[0.14em] text-wc-gold uppercase">{children}</p>;
}
