import { useMemo, useState } from "react";
import { Link } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, errorText } from "../../api";

type Item = {
  proposal_id: number;
  proposal_no: string;
  title: string;
  status: string;
  work_centre_name: string;
  work_centre_code: string;
  department_id: number | null;
  department_name: string;
  department_code: string;
  type_name: string;
  original_category: string;
  final_category: string;
  submitter_name: string;
  first_submitted_at: string;
  background_reasons: string;
  custom_data?: { secondaryDepartmentIds?: number[]; flag?: boolean } | null;
};

const CHIP = {
  tint: "bg-[var(--tint)] text-[var(--tint-text)]",
  g: "bg-[#E3F2E0] text-[#2E7339]",
  o: "bg-[#FFE9D0] text-[#B35A0E]",
  b: "bg-[#E1ECFA] text-[#2457A6]",
} as const;

const BARS = ["#F2B705", "#2E8B57", "#F2B705", "#A8A21A", "#2E8B57", "#0F8A6B", "#1F4F4A"];
const ROMAN = ["", "I", "II", "III", "IV", "V", "VI", "VII"];
const DEPT_TONE = ["tint", "b", "g", "g", "o", "b", "g", "o"] as const;

function shortPlace(name: string) {
  return (name || "—").replace(/\s+(Asset|Plant|Basin|Services)$/i, "");
}

function deptNumber(code: string, name: string) {
  const fromCode = (code || "").toUpperCase().match(/^D(\d)$/);
  if (fromCode) return Number(fromCode[1]);
  const text = `${name} ${code}`.toUpperCase();
  for (const [roman, n] of [["VII", 7], ["VI", 6], ["IV", 4], ["III", 3], ["II", 2], ["V", 5], ["I", 1]] as const) {
    if (text.includes(`-${roman}`) || new RegExp(`(^|[^A-Z])${roman}([^A-Z]|$)`).test(text)) return n;
  }
  return 0;
}

function deptTone(code: string, name: string): keyof typeof CHIP {
  return DEPT_TONE[deptNumber(code, name)] || "g";
}

function deptLabel(code: string, name: string) {
  const n = deptNumber(code, name);
  return n ? `Dept-${ROMAN[n]}` : code || name || "—";
}

function whenLabel(iso: string) {
  if (!iso) return "";
  const date = new Date(iso);
  const today = new Date();
  if (date.toDateString() === today.toDateString()) {
    return date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false });
  }
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  if (date.toDateString() === yesterday.toDateString()) return "Yesterday";
  const day = String(date.getDate()).padStart(2, "0");
  const mon = date.toLocaleDateString("en-GB", { month: "short" });
  return `${day}-${mon}`;
}

export function PccProjectCenter() {
  const qc = useQueryClient();
  const [by, setBy] = useState<"wc" | "dept">("wc");
  const [filter, setFilter] = useState("ALL");
  const [selected, setSelected] = useState<number | null>(null);
  const [departmentId, setDepartmentId] = useState("");
  const [secondary, setSecondary] = useState<string[]>([]);
  const [adding, setAdding] = useState(false);
  const [remarks, setRemarks] = useState("");
  const [shortTerm, setShortTerm] = useState(false);
  const [error, setError] = useState("");

  const q = useQuery({
    queryKey: ["pcc-inbox", "inbox"],
    queryFn: () => api<{ items: Item[]; departments: Array<{ department_id: number; department_code: string; department_name: string }> }>("/api/crud/v1/pcc/inbox?tab=inbox"),
  });
  const actions = useQuery({
    queryKey: ["pcc-actions"],
    queryFn: () => api<{ items: unknown[] }>("/api/crud/v1/pcc/actions"),
  });

  const items = q.data?.items || [];
  const depts = q.data?.departments || [];

  const keys = useMemo(() => {
    if (by === "wc") return [...new Set(items.map((i) => i.work_centre_code).filter(Boolean))];
    return [...new Set(items.map((i) => i.department_code).filter(Boolean))];
  }, [items, by]);

  const visible = items.filter((i) => {
    if (filter === "ALL") return true;
    return by === "wc" ? i.work_centre_code === filter : i.department_code === filter;
  });
  const current = visible.find((i) => i.proposal_id === selected) || visible[0];

  const forward = useMutation({
    mutationFn: () =>
      api(`/api/crud/v1/pcc/inbox/${current!.proposal_id}/forward`, {
        method: "POST",
        body: JSON.stringify({ departmentId: Number(departmentId || current?.department_id), secondaryDepartmentIds: secondary.map(Number), remarks, shortTerm: shortTerm && /unscheduled/i.test(current?.final_category || "") }),
      }),
    onSuccess: async () => {
      setError("");
      setSelected(null);
      await qc.invalidateQueries({ queryKey: ["pcc-inbox"] });
      await qc.invalidateQueries({ queryKey: ["pcc-dashboard"] });
    },
    onError: (err) => setError(errorText(err)),
  });
  const ret = useMutation({
    mutationFn: () => api(`/api/crud/v1/pcc/inbox/${current!.proposal_id}/return`, { method: "POST", body: JSON.stringify({ remarks: remarks || "Returned by PCC" }) }),
    onSuccess: async () => {
      setError("");
      await qc.invalidateQueries({ queryKey: ["pcc-inbox"] });
    },
    onError: (err) => setError(errorText(err)),
  });

  function chipCount(key: string) {
    if (key === "ALL") return items.length;
    return items.filter((i) => (by === "wc" ? i.work_centre_code === key : i.department_code === key)).length;
  }

  const chip = "inline-block rounded-full px-2.5 py-[3px] text-xs font-medium mr-1.5";

  return (
    <>
      <p className="text-xs tracking-[0.04em] text-[var(--text3)]">Project Center</p>
      <h1 className="mt-1 mb-6 text-[26px] font-semibold tracking-[-0.02em]">Proposals to route</h1>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-0.5 rounded-xl bg-[var(--tint)] p-1">
          <span className="inline-flex items-center rounded-[9px] bg-[var(--surface)] px-4 py-2 text-sm font-semibold shadow-[0_1px_2px_rgba(42,29,22,.08)]">
            Project Center <em className="ml-2 rounded-full bg-[var(--c3)] px-2 py-px text-[11px] font-bold text-[var(--tint-text)] not-italic">{items.length}</em>
          </span>
          <Link to="/pcc/actions" className="inline-flex items-center rounded-[9px] px-4 py-2 text-sm font-medium text-[var(--text2)] no-underline">
            Actions taken <em className="ml-2 rounded-full bg-[var(--c3)] px-2 py-px text-[11px] font-bold text-[var(--tint-text)] not-italic">{actions.data?.items.length ?? 0}</em>
          </Link>
        </div>
        <div className="flex gap-0.5 rounded-xl bg-[var(--tint)] p-1">
          {(["wc", "dept"] as const).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => { setBy(k); setFilter("ALL"); }}
              className={`rounded-[9px] px-4 py-2 text-sm font-medium ${by === k ? "bg-[var(--surface)] font-semibold text-[var(--text)] shadow-[0_1px_2px_rgba(42,29,22,.08)]" : "text-[var(--text2)]"}`}
            >
              {k === "wc" ? "Work centre" : "Department"}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-[18px] flex flex-wrap gap-2">
        {["ALL", ...keys].map((key) => {
          const on = filter === key;
              const raw = key === "ALL" ? "All" : by === "wc" ? items.find((i) => i.work_centre_code === key)?.work_centre_name || key : key;
              const label = key === "ALL" || by === "dept" ? (by === "dept" && key !== "ALL" ? deptLabel(key, raw) : raw) : shortPlace(raw);
          return (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`inline-flex items-center rounded-full border px-4 py-[7px] text-sm font-medium ${on ? "border-[var(--primary)] bg-[var(--primary)] text-white" : "border-[var(--border)] bg-[var(--surface)] text-[var(--text2)]"}`}
            >
              {label} <em className={`ml-2 rounded-full px-2 py-px text-[11px] font-bold not-italic ${on ? "bg-white/20 text-white" : "bg-[var(--c3)] text-[var(--tint-text)]"}`}>{chipCount(key)}</em>
            </button>
          );
        })}
      </div>

      {error ? <p className="text-sm text-[#A15C07]">{error}</p> : null}

      <section className="mt-5 grid h-[720px] grid-cols-1 gap-5 lg:grid-cols-[340px_minmax(0,1fr)]">
        <div className="flex flex-col gap-2.5 overflow-y-auto pr-1">
          {visible.length === 0 ? <p className="py-10 text-center text-[13px] text-[var(--text3)]">Nothing here</p> : null}
          {visible.map((item, index) => {
            const on = current?.proposal_id === item.proposal_id;
            const bar = BARS[index % BARS.length];
            const extra = item.custom_data?.secondaryDepartmentIds?.length || 0;
            const flagged = Boolean(item.custom_data?.flag) || /unscheduled/i.test(item.original_category || "");
            return (
              <button
                key={item.proposal_id}
                type="button"
                onClick={() => {
                  setSelected(item.proposal_id);
                  setDepartmentId(item.department_id ? String(item.department_id) : "");
                  setSecondary([]);
                  setAdding(false);
                  setShortTerm(false);
                }}
                className="rounded-xl border border-l-4 bg-[var(--surface)] px-4 py-3.5 text-left shadow-[0_1px_2px_rgba(42,29,22,.04)]"
                style={{
                  borderLeftColor: bar,
                  borderTopColor: on ? "var(--accent)" : "var(--border)",
                  borderRightColor: on ? "var(--accent)" : "var(--border)",
                  borderBottomColor: on ? "var(--accent)" : "var(--border)",
                  boxShadow: on ? "0 2px 10px rgba(42,29,22,.08)" : undefined,
                }}
              >
                <span className="flex items-start justify-between gap-2.5">
                  <span className="text-sm font-semibold leading-snug">{item.title}</span>
                  <time className="shrink-0 text-xs font-normal text-[var(--text3)]">{whenLabel(item.first_submitted_at)}</time>
                </span>
                <span className="mt-2 flex flex-wrap items-center">
                  <span className={`${chip} ${CHIP.tint}`}>{shortPlace(item.work_centre_name)}</span>
                  <span className={`${chip} ${CHIP[deptTone(item.department_code, item.department_name)]}`}>
                    {deptLabel(item.department_code, item.department_name)}
                    {extra ? ` +${extra}` : ""}
                  </span>
                  {flagged ? <span className="inline-block size-2.5 rounded-full bg-[#F2B705]" aria-label="Flagged" /> : null}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-col gap-5 overflow-y-auto rounded-xl border border-[var(--border)] bg-[var(--surface)] px-7 py-[26px] shadow-[0_1px_2px_rgba(42,29,22,.06)]">
          {!current ? (
            <p className="text-sm text-[var(--text3)]">Nothing here</p>
          ) : (
            <>
              <div className="flex flex-col gap-2.5">
                <span className="flex flex-wrap items-center gap-2">
                  <span className={`${chip} ${CHIP.tint}`}>{current.original_category}</span>
                  <span className="text-[13px] text-[var(--text2)]">{shortPlace(current.work_centre_name)} · {current.submitter_name}{current.first_submitted_at ? ` · ${whenLabel(current.first_submitted_at)}` : ""}</span>
                </span>
                <h2 className="text-[22px] leading-snug font-semibold tracking-[-0.015em]">{current.title}</h2>
                <p className="text-[13.5px] leading-relaxed text-[var(--text2)]">
                  {current.background_reasons}{" "}
                  <Link to={`/pcc/proposals/${current.proposal_id}`} className="font-medium text-[var(--accent)] no-underline">Full proposal ›</Link>
                </p>
              </div>
              <div className="rounded-xl border border-[var(--border)] border-l-[3px] border-l-[var(--accent)] bg-gradient-to-r from-[var(--tint)] to-[var(--surface)] px-5 py-4">
                <span className="text-xs font-semibold tracking-[0.06em] text-[var(--tint-text)]">SUGGESTED</span>
                <div className="mt-1.5 text-[17px] font-semibold">{current.department_name || "Choose a department"}</div>
                {current.type_name ? <span className="mt-2.5 inline-block rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 py-[3px] text-xs">{current.type_name}</span> : null}
              </div>
              <div className="grid grid-cols-[110px_minmax(0,1fr)] items-center gap-3.5">
                <span className="text-[var(--text2)]">Primary</span>
                <select
                  className="h-11 max-w-[340px] rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 text-sm"
                  value={departmentId || (current.department_id ? String(current.department_id) : "")}
                  onChange={(e) => setDepartmentId(e.target.value)}
                >
                  <option value="">Choose department…</option>
                  {depts.map((d) => (
                    <option key={d.department_id} value={d.department_id}>{d.department_name}</option>
                  ))}
                </select>
                <span className="text-[var(--text2)]">Secondary</span>
                <div className="flex flex-wrap items-center gap-2">
                  {secondary.map((id) => {
                    const d = depts.find((x) => String(x.department_id) === id);
                    return (
                      <span key={id} className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium ${CHIP[d ? deptTone(d.department_code, d.department_name) : "g"]}`}>
                        {d ? deptLabel(d.department_code, d.department_name) : id}
                        <button type="button" className="pl-1.5" onClick={() => setSecondary(secondary.filter((x) => x !== id))}>×</button>
                      </span>
                    );
                  })}
                  {adding ? (
                    <select
                      className="h-8 max-w-[240px] rounded-xl border border-[var(--border)] bg-[var(--surface)] px-2 text-xs"
                      defaultValue=""
                      onChange={(e) => {
                        if (e.target.value) setSecondary([...secondary, e.target.value]);
                        setAdding(false);
                      }}
                    >
                      <option value="">Choose department…</option>
                      {depts.filter((d) => String(d.department_id) !== departmentId && !secondary.includes(String(d.department_id))).map((d) => (
                        <option key={d.department_id} value={d.department_id}>{d.department_name}</option>
                      ))}
                    </select>
                  ) : null}
                  <button type="button" className="w-max rounded-full border border-dashed border-[var(--accent)] px-3.5 py-1.5 text-sm font-medium text-[var(--accent)]" onClick={() => setAdding(true)}>
                    + Add
                  </button>
                </div>
              </div>
              {/unscheduled/i.test(current.final_category || "") ? (
                <label className="flex items-center gap-2.5 text-sm text-[var(--text2)]">
                  <input type="checkbox" className="size-4 accent-[var(--primary)]" checked={shortTerm} onChange={(e) => setShortTerm(e.target.checked)} />
                  Mark as short-term
                </label>
              ) : null}
              <label className="text-[var(--text2)]">
                Return remarks
                <textarea className="mt-2 h-20 w-full resize-none rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-3 text-sm text-[var(--text)]" value={remarks} onChange={(e) => setRemarks(e.target.value)} />
              </label>
              <div className="mt-1 flex flex-wrap gap-3">
                <button type="button" className="rounded-xl border border-[var(--primary)] bg-[var(--primary)] px-[22px] py-[11px] text-sm font-semibold text-white hover:bg-[var(--primary-h)]" disabled={forward.isPending} onClick={() => forward.mutate()}>
                  Forward to HOD
                </button>
                <button type="button" className="rounded-xl border border-[var(--primary)] bg-transparent px-[22px] py-[11px] text-sm font-semibold text-[var(--primary)]" disabled={ret.isPending} onClick={() => ret.mutate()}>
                  Return
                </button>
              </div>
            </>
          )}
        </div>
      </section>
    </>
  );
}
