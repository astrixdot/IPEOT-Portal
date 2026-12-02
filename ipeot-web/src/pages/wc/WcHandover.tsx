import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, errorText } from "../../api";
import { Banner, btn, field } from "../../ui";

export function WcHandover() {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["wc-handover"],
    queryFn: () =>
      api<{
        current: { full_name: string; cpf_no: string; designation: string; valid_from: string } | null;
        history: Array<{ full_name: string; cpf_no: string; valid_from: string; valid_to: string | null; is_active: boolean }>;
        inventory: { submitted: number; drafts: number; open_actions: number; users_administered: number };
        handovers: Array<{ handover_id: number; status: string; reason: string; effective_from: string; handover_type: string }>;
      }>("/api/crud/v1/wc/handover"),
  });
  const [error, setError] = useState("");
  const [form, setForm] = useState({
    incomingCpf: "",
    incomingName: "",
    incomingDesignation: "",
    reason: "TRANSFER",
    relievingDate: "",
    effectiveFrom: "",
    handoverType: "PERMANENT",
    temporaryEndDate: "",
    handoverNote: "",
  });

  const save = useMutation({
    mutationFn: (saveAsDraft: boolean) =>
      api("/api/crud/v1/wc/handover", { method: "POST", body: JSON.stringify({ ...form, saveAsDraft }) }),
    onSuccess: async () => {
      setError("");
      await qc.invalidateQueries({ queryKey: ["wc-handover"] });
    },
    onError: (err) => setError(errorText(err)),
  });

  function onSubmit(e: FormEvent, draft: boolean) {
    e.preventDefault();
    save.mutate(draft);
  }

  const steps = [
    "1 · Initiate handover",
    "2 · Incoming accepts",
    "3 · L-1 approves",
    "4 · IPEOT PCC updated",
    "5 · Charge transferred",
  ];

  return (
    <div className="space-y-8">
      <div>
        <p className="text-xs text-ink-3"><Link to="/wc" className="text-teal-ink hover:underline">Dashboard</Link> / Handover of Charge</p>
        <h1 className="mt-1 font-display text-3xl font-semibold">Handover of Coordinator Charge</h1>
        <p className="mt-1 text-sm text-ink-3">Use on transfer, superannuation or a change of coordinator</p>
      </div>

      <ol className="grid gap-2 sm:grid-cols-5">
        {steps.map((s, i) => (
          <li key={s} className={`rounded-xl border px-3 py-3 text-xs font-semibold ${i === 0 ? "border-teal/40 bg-teal/10 text-teal-ink" : "border-line bg-surface text-ink-3"}`}>{s}</li>
        ))}
      </ol>

      {error ? <Banner>{error}</Banner> : null}

      <div className="grid gap-6 lg:grid-cols-[1.2fr_0.8fr]">
        <form className="rounded-2xl border border-line bg-surface p-5 space-y-4" onSubmit={(e) => onSubmit(e, false)}>
          <h2 className="font-display text-lg font-semibold">Handover details</h2>
          <div className="rounded-xl bg-bg px-4 py-3 text-sm">
            <p className="font-medium">{q.data?.current?.full_name}</p>
            <p className="text-ink-3">{q.data?.current?.designation} · CPF {q.data?.current?.cpf_no}</p>
            <p className="text-xs text-ink-3">Coordinator since {q.data?.current?.valid_from ? new Date(q.data.current.valid_from).toLocaleDateString("en-IN") : "—"}</p>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            <label className="text-sm"><span className="font-medium">Incoming coordinator CPF *</span>
              <input className={`${field} mt-1`} required value={form.incomingCpf} onChange={(e) => setForm({ ...form, incomingCpf: e.target.value })} /></label>
            <label className="text-sm"><span className="font-medium">Name</span>
              <input className={`${field} mt-1`} value={form.incomingName} onChange={(e) => setForm({ ...form, incomingName: e.target.value })} /></label>
            <label className="text-sm md:col-span-2"><span className="font-medium">Reason *</span>
              <select className={`${field} mt-1`} value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })}>
                <option value="TRANSFER">Transfer</option>
                <option value="SUPERANNUATION">Superannuation</option>
                <option value="CHANGE_OF_ASSIGNMENT">Change of assignment</option>
                <option value="LONG_LEAVE">Long leave (temporary)</option>
              </select>
            </label>
            <label className="text-sm"><span className="font-medium">Relieving date *</span>
              <input type="date" className={`${field} mt-1`} required value={form.relievingDate} onChange={(e) => setForm({ ...form, relievingDate: e.target.value })} /></label>
            <label className="text-sm"><span className="font-medium">Charge effective from *</span>
              <input type="date" className={`${field} mt-1`} required value={form.effectiveFrom} onChange={(e) => setForm({ ...form, effectiveFrom: e.target.value })} /></label>
            <label className="text-sm"><span className="font-medium">Type of handover</span>
              <select className={`${field} mt-1`} value={form.handoverType} onChange={(e) => setForm({ ...form, handoverType: e.target.value })}>
                <option value="PERMANENT">Permanent</option>
                <option value="TEMPORARY">Temporary (additional charge)</option>
              </select>
            </label>
            {form.handoverType === "TEMPORARY" ? (
              <label className="text-sm"><span className="font-medium">Temporary end date</span>
                <input type="date" className={`${field} mt-1`} value={form.temporaryEndDate} onChange={(e) => setForm({ ...form, temporaryEndDate: e.target.value })} /></label>
            ) : null}
          </div>
          <label className="block text-sm"><span className="font-medium">Handover note</span>
            <textarea className={`${field} mt-1 min-h-24`} value={form.handoverNote} onChange={(e) => setForm({ ...form, handoverNote: e.target.value })} /></label>
          <div className="flex gap-3">
            <button type="button" className={btn} onClick={(e) => onSubmit(e as unknown as FormEvent, true)}>Save as draft</button>
            <button type="submit" className={`${btn} bg-navy text-white`} disabled={save.isPending}>Send handover request</button>
          </div>
        </form>

        <aside className="space-y-4">
          <div className="rounded-2xl border border-line bg-surface p-5 text-sm">
            <h2 className="font-display text-lg font-semibold">What will be handed over</h2>
            <ul className="mt-3 space-y-2 text-ink-2">
              <li>AWP submission ({q.data?.inventory.submitted ?? 0} submitted, {q.data?.inventory.drafts ?? 0} drafts)</li>
              <li>Pending IPEOT reviews / follow-ups · {q.data?.inventory.open_actions ?? 0}</li>
              <li>Asset users administered · {q.data?.inventory.users_administered ?? 0}</li>
              <li>Notification subscriptions · Moved automatically</li>
            </ul>
          </div>
          <div className="rounded-2xl border border-line bg-surface p-5">
            <h2 className="font-display text-lg font-semibold">Coordinator history</h2>
            <ul className="mt-3 divide-y divide-line text-sm">
              {(q.data?.history || []).map((h, i) => (
                <li key={`${h.cpf_no}-${i}`} className="flex justify-between gap-2 py-2">
                  <span>{h.full_name}</span>
                  <span className="text-xs text-ink-3">
                    {new Date(h.valid_from).toLocaleDateString("en-IN")}
                    {h.is_active ? " · Current" : h.valid_to ? ` → ${new Date(h.valid_to).toLocaleDateString("en-IN")}` : ""}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </aside>
      </div>
    </div>
  );
}
