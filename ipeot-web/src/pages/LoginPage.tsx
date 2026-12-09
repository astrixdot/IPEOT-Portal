import { useState, type FormEvent } from "react";
import { Navigate } from "react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, errorText } from "../api";
import { useSession } from "../auth";
import { cx } from "../lib/format";
import { Banner, RigSkyline, btnClass, wcInput } from "./wc/wcui";

type Org = "Asset" | "Institute";

export function LoginPage() {
  const session = useSession();
  const queryClient = useQueryClient();
  useQuery({
    queryKey: ["auth-config"],
    queryFn: () => api<{ ldap: boolean; devHint: { cpf: string; password: string } | null }>("/api/auth/config"),
  });
  const [step, setStep] = useState(0);
  const [org, setOrg] = useState<Org>("Institute");
  const [cpf, setCpf] = useState("");
  const [password, setPassword] = useState("");
  const [otp, setOtp] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [institutes, setInstitutes] = useState<Array<{ instituteId: number; instituteCode: string; instituteName: string }>>([]);
  const [instituteId, setInstituteId] = useState<number | null>(null);

  if (session.data?.user) return <Navigate to="/" replace />;

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError("");
    try {
      const result = await api<{ user?: { id: number }; chooseInstitute?: boolean; institutes?: Array<{ instituteId: number; instituteCode: string; instituteName: string }> }>(
        "/api/auth/login",
        { method: "POST", body: JSON.stringify({ cpf, password, instituteId }) },
      );
      if (result.chooseInstitute) {
        setInstitutes(result.institutes || []);
        setStep(3);
        return;
      }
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
    ["Institute", "PCC, HODs, I/Cs, investigators and HOI", "I"],
  ];

  return (
    <main className="wc-theme grid min-h-screen lg:grid-cols-[minmax(0,1.08fr)_minmax(420px,0.92fr)]">
      <section className="relative flex flex-col justify-between gap-10 overflow-hidden px-8 py-10 lg:px-14 lg:py-12">
        <div className="inline-flex w-fit max-w-full items-center gap-5 rounded-2xl border border-wc-line bg-white px-5 py-4 shadow-wc">
          <img src="/brand/ongc-emblem.svg" alt="ONGC" className="h-[108px] w-[108px] object-contain" />
          <span className="h-16 w-px bg-wc-line" aria-hidden="true" />
          <img src="/brand/ongc-wordmark.jpg" alt="ONGC — Energy: Now and Next" className="h-[96px] w-auto object-contain" />
        </div>

        <div className="relative z-10 flex max-w-xl flex-col gap-4">
          <h1 className="text-5xl font-bold tracking-[0.16em] text-wc-ink lg:text-6xl">PRAGATI</h1>
          <span className="h-[3px] w-24 rounded-full bg-gradient-to-r from-[#c45a3a] via-[#c9a24a] to-[#2f8a4a]" />
          <p className="max-w-md text-lg leading-relaxed text-wc-ink2">
            <b className="text-wc-ink">PR</b>oject <b className="text-wc-ink">A</b>pproval, <b className="text-wc-ink">G</b>overnance, <b className="text-wc-ink">A</b>llocation, <b className="text-wc-ink">T</b>racking &amp;{" "}
            <b className="text-wc-ink">I</b>mplementation
          </p>
        </div>

        <p className="relative z-10 text-[12.5px] text-wc-ink3">Work centres and institutes · ONGC</p>
        <RigSkyline className="pointer-events-none absolute inset-x-0 bottom-0 hidden h-32 w-full lg:block" opacity={0.85} />
      </section>

      <section className="flex items-center justify-center px-6 py-12 lg:px-10">
        <div className="flex w-full max-w-[440px] flex-col gap-6 rounded-[20px] border border-wc-line bg-white p-7 shadow-wc">
          <div className="flex gap-1.5" aria-hidden="true">
            {[0, 1, 2].map((i) => (
              <span key={i} className={cx("h-[3px] rounded-full", i <= step ? "bg-wc-gold" : "bg-wc-line", i === step ? "w-8" : "w-4")} />
            ))}
          </div>

          {step === 0 ? (
            <>
              <div>
                <h2 className="text-[26px] font-semibold tracking-tight text-wc-ink">Sign in as</h2>
                <p className="mt-1.5 text-[13.5px] text-wc-ink3">Choose where you work</p>
              </div>
              <div className="grid grid-cols-2 gap-3.5">
                {orgs.map(([key, sub, mark]) => {
                  const on = org === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setOrg(key)}
                      className={cx(
                        "flex min-h-[170px] flex-col items-start gap-2.5 rounded-[14px] p-5 text-left transition",
                        on ? "border-2 border-wc-gold bg-wc-yellow-soft shadow-[0_8px_18px_-12px_rgb(168_102_26/0.8)]" : "border border-wc-line bg-white hover:bg-wc-yellow-soft/50",
                      )}
                    >
                      <span className={cx("grid size-10 place-items-center rounded-[10px] text-base font-bold", on ? "bg-gradient-to-b from-[#b4721f] to-[#8e5713] text-white" : "bg-wc-tan text-wc-tan-ink")}>{mark}</span>
                      <span className="text-lg font-semibold text-wc-ink">{key}</span>
                      <span className="text-[12.5px] leading-snug text-wc-ink2">{sub}</span>
                    </button>
                  );
                })}
              </div>
              <button type="button" className={cx(btnClass("primary"), "h-11")} onClick={() => setStep(1)}>
                Continue as {org}
              </button>
            </>
          ) : null}

          {step === 1 ? (
            <form
              className="flex flex-col gap-4"
              onSubmit={(e) => {
                e.preventDefault();
                setStep(2);
              }}
            >
              <div>
                <p className="text-xs font-semibold tracking-wider text-wc-gold uppercase">{org}</p>
                <h2 className="mt-1 text-[26px] font-semibold tracking-tight text-wc-ink">Sign in</h2>
                <p className="mt-1.5 text-[13.5px] text-wc-ink3">Use your ONGC domain / CPF credentials</p>
              </div>
              {error ? <Banner tone="red">{error}</Banner> : null}
              <label className="flex flex-col gap-1.5 text-[12.5px] font-semibold text-wc-ink2">
                CPF no. / Domain ID
                <input className={wcInput} value={cpf} onChange={(e) => setCpf(e.target.value)} required autoComplete="username" />
              </label>
              <label className="flex flex-col gap-1.5 text-[12.5px] font-semibold text-wc-ink2">
                Password
                <input type="password" className={wcInput} value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="current-password" />
              </label>
              <button type="submit" className={cx(btnClass("primary"), "h-11")}>
                Continue with ONGC SSO
              </button>
              <button type="button" className="self-start text-[13px] font-semibold text-wc-gold hover:underline" onClick={() => setStep(0)}>
                ← Change: Asset / Institute
              </button>
            </form>
          ) : null}

          {step === 3 ? (
            <form
              className="flex flex-col gap-4"
              onSubmit={(event) => {
                event.preventDefault();
                if (!instituteId) {
                  setError("Choose an institute.");
                  return;
                }
                void onSubmit(event);
              }}
            >
              <div>
                <h2 className="text-[26px] font-semibold tracking-tight text-wc-ink">Choose institute</h2>
                <p className="mt-1.5 text-[13.5px] text-wc-ink3">This CPF belongs to more than one institute.</p>
              </div>
              {error ? <Banner tone="red">{error}</Banner> : null}
              <div className="flex flex-col gap-2">
                {institutes.map((item) => (
                  <button
                    key={item.instituteId}
                    type="button"
                    onClick={() => setInstituteId(item.instituteId)}
                    className={cx(
                      "rounded-[14px] border px-4 py-3 text-left",
                      instituteId === item.instituteId ? "border-wc-gold bg-wc-yellow-soft" : "border-wc-line bg-white",
                    )}
                  >
                    <span className="block text-[14px] font-semibold text-wc-ink">{item.instituteName}</span>
                    <span className="text-[12px] text-wc-ink2">{item.instituteCode}</span>
                  </button>
                ))}
              </div>
              <button type="submit" disabled={pending || !instituteId} className={cx(btnClass("primary"), "h-11")}>
                {pending ? "Signing in…" : "Continue"}
              </button>
            </form>
          ) : null}

          {step === 2 ? (
            <form className="flex flex-col gap-4" onSubmit={onSubmit}>
              <div>
                <h2 className="text-[26px] font-semibold tracking-tight text-wc-ink">Verify it's you</h2>
                <p className="mt-1.5 text-[13.5px] text-wc-ink3">Development sign-in skips SMS. Enter any 4-digit code.</p>
              </div>
              <label className="flex flex-col gap-1.5 text-[12.5px] font-semibold text-wc-ink2">
                One-time code
                <input className={cx(wcInput, "h-12 tracking-[0.5em]")} value={otp} onChange={(e) => setOtp(e.target.value)} required minLength={4} inputMode="numeric" autoComplete="one-time-code" />
              </label>
              <button type="submit" disabled={pending} className={cx(btnClass("primary"), "h-11")}>
                {pending ? "Signing in…" : "Verify & enter PRAGATI"}
              </button>
            </form>
          ) : null}

          <p className="text-[11.5px] text-wc-ink3">ONGC network only · encrypted · every sign-in is logged</p>
          <p className="text-[11.5px] text-wc-ink3">Dev: Asset 100010 · Institute 100002 · password Ipeot@123</p>
        </div>
      </section>
    </main>
  );
}
