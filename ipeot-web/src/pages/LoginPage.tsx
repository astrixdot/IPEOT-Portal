import { useState, type FormEvent } from "react";
import { Navigate } from "react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, errorText } from "../api";
import { useSession } from "../auth";
import { Banner, btn, field } from "../ui";

type Side = "asset" | "ipeot" | null;

export function LoginPage() {
  const session = useSession();
  const queryClient = useQueryClient();
  const config = useQuery({
    queryKey: ["auth-config"],
    queryFn: () => api<{ ldap: boolean; devHint: { cpf: string; password: string } | null }>("/api/auth/config"),
  });
  const [side, setSide] = useState<Side>(null);
  const [cpf, setCpf] = useState("");
  const [password, setPassword] = useState("");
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
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="grid min-h-screen bg-bg lg:grid-cols-[1.05fr_0.95fr]">
      <section
        className="relative hidden flex-col justify-between overflow-hidden px-14 py-12 text-navy-ink lg:flex"
        style={{ background: "radial-gradient(100% 80% at 10% 0%, rgb(15 107 115 / 0.35), transparent 50%), #13272a" }}
      >
        <div>
          <p className="font-display text-4xl font-semibold tracking-tight text-white">PRAGATI</p>
          <p className="mt-3 max-w-md text-sm leading-relaxed text-navy-mute">
            Project Registration, Approval, Governance, Allocation, Tracking &amp; Implementation
          </p>
        </div>
        <div>
          <p className="text-sm text-navy-mute">Institute of Petroleum Engineering &amp; Offshore Technology · ONGC · Panvel</p>
          <h1 className="mt-4 max-w-xl font-display text-4xl font-semibold leading-[1.1] tracking-tight text-white">
            One portal for work centres and the AWP cell.
          </h1>
        </div>
        <p className="text-xs text-navy-mute">ONGC network only · encrypted · every sign-in is logged</p>
      </section>

      <section className="flex items-center justify-center bg-surface px-6 py-16">
        {!side ? (
          <div className="w-full max-w-sm">
            <p className="text-[11px] font-semibold tracking-[0.14em] text-teal-ink uppercase">PRAGATI</p>
            <h2 className="mt-2 font-display text-3xl font-semibold tracking-tight text-ink">Sign in as</h2>
            <p className="mt-2 text-sm text-ink-3">Choose where you work</p>
            <div className="mt-8 grid gap-3">
              <button type="button" className="rounded-2xl border border-line bg-bg px-5 py-5 text-left transition hover:border-teal/50" onClick={() => setSide("asset")}>
                <p className="font-display text-lg font-semibold text-ink">Asset / Plant / Services</p>
                <p className="mt-1 text-sm text-ink-3">Work centre coordinator, L-2 / L-3 submitters, viewers</p>
              </button>
              <button type="button" className="rounded-2xl border border-line bg-bg px-5 py-5 text-left transition hover:border-teal/50" onClick={() => setSide("ipeot")}>
                <p className="font-display text-lg font-semibold text-ink">IPEOT</p>
                <p className="mt-1 text-sm text-ink-3">PCC, HODs, I/Cs, investigators and HOI</p>
              </button>
            </div>
            {config.data?.devHint ? (
              <p className="mt-6 text-xs text-ink-3">
                Dev: WC <code className="font-mono">100010</code> · PCC <code className="font-mono">100002</code> · password <code className="font-mono">{config.data.devHint.password}</code>
              </p>
            ) : null}
          </div>
        ) : (
          <form onSubmit={onSubmit} className="w-full max-w-sm">
            <button type="button" className="text-xs font-semibold text-teal-ink" onClick={() => setSide(null)}>
              ← Change: Asset / IPEOT
            </button>
            <h2 className="mt-3 font-display text-3xl font-semibold tracking-tight text-ink">Sign in</h2>
            <p className="mt-2 text-sm text-ink-3">
              {side === "asset" ? "Work centre access" : "IPEOT AWP cell & institute roles"} · ONGC domain / CPF
            </p>
            {error ? (
              <div className="mt-4">
                <Banner>{error}</Banner>
              </div>
            ) : null}
            <label className="mt-8 block text-sm font-medium text-ink" htmlFor="cpf">
              CPF no. / Domain ID
            </label>
            <input id="cpf" className={`${field} mt-1.5`} autoComplete="username" value={cpf} onChange={(e) => setCpf(e.target.value)} required />
            <label className="mt-4 block text-sm font-medium text-ink" htmlFor="password">
              Password
            </label>
            <input id="password" type="password" className={`${field} mt-1.5`} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
            <button type="submit" className={`${btn} mt-6 w-full bg-navy text-white`} disabled={pending}>
              {pending ? "Signing in…" : "Continue with ONGC SSO"}
            </button>
            <p className="mt-4 text-center text-[11px] text-ink-3">Verify it's you · 2FA applies on the ONGC network</p>
          </form>
        )}
      </section>
    </main>
  );
}
