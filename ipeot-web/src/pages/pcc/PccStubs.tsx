import { Link } from "react-router";

function Stub({ title, crumb, note }: { title: string; crumb: string; note: string }) {
  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs text-ink-3"><Link to="/pcc" className="text-teal-ink hover:underline">Dashboard</Link> / {crumb}</p>
        <h1 className="mt-1 font-display text-3xl font-semibold">{title}</h1>
      </div>
      <div className="rounded-2xl border border-dashed border-line bg-surface p-8 text-sm text-ink-2">
        <p className="font-medium text-ink">Wireframe-ready · Phase 2 data</p>
        <p className="mt-2 max-w-2xl">{note}</p>
      </div>
    </div>
  );
}

export function PccTac() {
  return <Stub title="TAC · agenda, decisions & presentation" crumb="TAC" note="Compile HOI-cleared proposals into a TAC agenda, record decisions, generate PPT and upload signed minutes. Tables pragati.tac_* are seeded; full presentation builder follows." />;
}

export function PccReports() {
  return <Stub title="Reports & Closure" crumb="Reports" note="Accession register, WC feedback and website / PCR distribution after report approval — Phase 2 execution module." />;
}

export function PccKnowledge() {
  return <Stub title="Knowledge & AI" crumb="Knowledge" note="Search reports, PCRs and lab data; Ask PRAGATI AI cites documents you are allowed to see. Runs on ONGC infrastructure — connector lands with knowledge index." />;
}
