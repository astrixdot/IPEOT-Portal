import { useState, type FormEvent } from "react";
import { Navigate } from "react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, errorText } from "../api";
import { useSession } from "../auth";

type Org = "Asset" | "IPEOT";

export function LoginPage() {
  const session = useSession();
  const queryClient = useQueryClient();
  useQuery({
    queryKey: ["auth-config"],
    queryFn: () => api<{ ldap: boolean; devHint: { cpf: string; password: string } | null }>("/api/auth/config"),
  });
  const [step, setStep] = useState(0);
  const [org, setOrg] = useState<Org>("IPEOT");
  const [cpf, setCpf] = useState("");
  const [password, setPassword] = useState("");
  const [otp, setOtp] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  if (session.data?.user) return <Navigate to="/" replace />;

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError("");
    try {
      await api("/api/auth/login", { method: "POST", body: JSON.stringify({ cpf, password }) });
      await queryClient.invalidateQueries({ queryKey: ["me"] });
    } catch (err) {
      setError(errorText(err));
      setStep(1);
    } finally {
      setPending(false);
    }
  }

  const orgs: Array<[Org, string, string]> = [
    ["Asset", "Assets, Plants & Services · coordinators and authorised officers", "A"],
    ["IPEOT", "PCC, HODs, I/Cs, investigators and HOI", "I"],
  ];

  return (
    <main className="grid min-h-screen bg-[var(--bg)] text-[var(--text)] lg:grid-cols-2" style={{ fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif" }}>
      <section className="flex flex-col justify-between gap-10 px-10 py-12 lg:px-16 lg:py-14" style={{ background: "var(--hero)", color: "var(--hero-text)" }}>
        <div className="grid h-28 w-24 place-items-center rounded-[18px] bg-[var(--surface)] text-sm font-semibold text-[var(--primary)]">IPEOT</div>
        <div className="flex flex-col gap-4">
          <p className="text-5xl font-bold tracking-[0.22em] text-[var(--hero-text)] lg:text-6xl">PRAGATI</p>
          <p className="max-w-md text-lg leading-relaxed text-[var(--hero-sub)]">
            <b>PR</b>oject <b>A</b>pproval, <b>G</b>overnance, <b>A</b>llocation, <b>T</b>racking &amp; <b>I</b>mplementation
          </p>
        </div>
        <p className="text-[12.5px] text-[var(--hero-sub)]">Institute of Petroleum Engineering &amp; Offshore Technology · ONGC · Panvel</p>
      </section>

      <section className="flex items-center justify-center bg-[var(--bg)] px-8 py-14">
        <div className="flex w-full max-w-[420px] flex-col gap-6">
          <div className="flex gap-1.5">
            {[0, 1, 2].map((i) => (
              <span key={i} className={`h-[3px] rounded-sm ${i <= step ? "bg-[var(--primary)]" : "bg-[var(--border)]"} ${i === step ? "w-8" : "w-4"}`} />
            ))}
          </div>

          {step === 0 ? (
            <>
              <div>
                <h1 className="text-[26px] font-medium">Sign in as</h1>
                <p className="mt-1.5 text-[13.5px] text-[var(--text3)]">Choose where you work</p>
              </div>
              <div className="grid grid-cols-2 gap-3.5">
                {orgs.map(([key, sub, mark]) => {
                  const on = org === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setOrg(key)}
                      className={`flex min-h-[170px] flex-col items-start gap-2.5 rounded-xl p-5 text-left ${on ? "border-2 border-[var(--primary)] bg-[var(--surface)]" : "border border-[var(--border)] bg-[var(--surface)]"}`}
                    >
                      <span className={`grid size-10 place-items-center rounded-[10px] text-base font-bold ${on ? "bg-[var(--primary)] text-white" : "bg-[var(--tint)] text-[var(--tint-text)]"}`}>{mark}</span>
                      <span className="text-lg font-semibold">{key}</span>
                      <span className="text-[12.5px] leading-snug text-[var(--text2)]">{sub}</span>
                    </button>
                  );
                })}
              </div>
              <button type="button" className="inline-flex h-11 items-center justify-center rounded-xl bg-[var(--primary)] text-sm font-semibold text-white" onClick={() => setStep(1)}>
                Continue as {org}
              </button>
            </>
          ) : null}

          {step === 1 ? (
            <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); setStep(2); }}>
              <div>
                <p className="text-xs font-semibold tracking-wider text-[var(--accent)] uppercase">{org}</p>
                <h1 className="mt-1 text-[26px] font-medium">Sign in</h1>
                <p className="mt-1.5 text-[13.5px] text-[var(--text3)]">Use your ONGC domain / CPF credentials</p>
              </div>
              {error ? <p className="rounded-lg bg-[#2a1215] px-3 py-2 text-sm text-[#ff8a80]">{error}</p> : null}
              <label className="flex flex-col gap-1.5 text-[12.5px] text-[var(--text2)]">
                CPF no. / Domain ID
                <input className="h-11 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-sm text-[var(--text)]" value={cpf} onChange={(e) => setCpf(e.target.value)} required autoComplete="username" />
              </label>
              <label className="flex flex-col gap-1.5 text-[12.5px] text-[var(--text2)]">
                Password
                <input type="password" className="h-11 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-sm text-[var(--text)]" value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="current-password" />
              </label>
              <button type="submit" className="inline-flex h-11 items-center justify-center rounded-xl bg-[var(--primary)] text-sm font-semibold text-white">
                Continue with ONGC SSO
              </button>
              <button type="button" className="self-start text-[13px] text-[var(--accent)]" onClick={() => setStep(0)}>
                ← Change: Asset / IPEOT
              </button>
            </form>
          ) : null}

          {step === 2 ? (
            <form className="flex flex-col gap-4" onSubmit={onSubmit}>
              <div>
                <h1 className="text-[26px] font-medium">Verify it's you</h1>
                <p className="mt-1.5 text-[13.5px] text-[var(--text3)]">Development sign-in skips SMS. Enter any 4-digit code.</p>
              </div>
              <label className="flex flex-col gap-1.5 text-[12.5px] text-[var(--text2)]">
                One-time code
                <input className="h-12 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-xl tracking-[0.5em] text-[var(--text)]" value={otp} onChange={(e) => setOtp(e.target.value)} required minLength={4} />
              </label>
              <button type="submit" disabled={pending} className="inline-flex h-11 items-center justify-center rounded-xl bg-[var(--primary)] text-sm font-semibold text-white">
                {pending ? "Signing in…" : "Verify & enter PRAGATI"}
              </button>
            </form>
          ) : null}

          <p className="text-[11.5px] text-[var(--text3)]">ONGC network only · encrypted · every sign-in is logged</p>
          <p className="text-[11.5px] text-[var(--text3)]">Dev: Asset 100010 · IPEOT 100002 · password Ipeot@123</p>
        </div>
      </section>
    </main>
  );
}
