import { useState, type FormEvent } from "react";
import { Navigate } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import { api, errorText } from "../api";
import { useSession } from "../auth";
import { cx } from "../lib/format";
import { Banner } from "./wc/wcui";

type Institute = { instituteId: number; instituteCode: string; instituteName: string };

export function LoginPage() {
  const session = useSession();
  const queryClient = useQueryClient();
  const [cpf, setCpf] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [institutes, setInstitutes] = useState<Institute[]>([]);
  const [instituteId, setInstituteId] = useState<number | null>(null);

  if (session.data?.user) return <Navigate to="/" replace />;

  async function signIn(nextInstituteId: number | null) {
    setPending(true);
    setError("");
    try {
      const result = await api<{ user?: { id: number }; chooseInstitute?: boolean; institutes?: Institute[] }>(
        "/api/auth/login",
        { method: "POST", body: JSON.stringify({ cpf, password, instituteId: nextInstituteId }) },
      );
      if (result.chooseInstitute) {
        setInstitutes(result.institutes || []);
        setInstituteId(null);
        return;
      }
      await queryClient.invalidateQueries({ queryKey: ["me"] });
    } catch (err) {
      setError(errorText(err));
    } finally {
      setPending(false);
    }
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    void signIn(instituteId);
  }

  const choosing = institutes.length > 1;
  const field = "h-11 w-full rounded-[10px] border border-[#e4e4e7] bg-white px-3 text-[14px] text-[#18181b] outline-none transition placeholder:text-[#a1a1aa] focus:border-[#18181b] focus:ring-2 focus:ring-[#e4e4e7]";

  return (
    <main className="grid min-h-screen bg-white text-[#18181b] lg:grid-cols-[minmax(0,1.08fr)_minmax(420px,0.92fr)]">
      <section className="flex flex-col justify-between gap-10 border-r border-[#f4f4f5] px-8 py-10 lg:px-14 lg:py-12">
        <div className="inline-flex w-fit max-w-full items-center gap-5 rounded-2xl border border-[#e4e4e7] bg-white px-5 py-4 shadow-sm">
          <img src="/brand/ongc-emblem.svg" alt="ONGC" className="h-[108px] w-[108px] object-contain" />
          <span className="h-16 w-px bg-[#e4e4e7]" aria-hidden="true" />
          <img src="/brand/ongc-wordmark.jpg" alt="ONGC — Energy: Now and Next" className="h-[96px] w-auto object-contain" />
        </div>
        <div className="flex max-w-xl flex-col gap-4">
          <h1 className="text-5xl font-bold tracking-[0.16em] lg:text-6xl">PRAGATI</h1>
          <span className="h-[3px] w-24 rounded-full bg-[#18181b]" />
          <p className="max-w-md text-lg leading-relaxed text-[#52525b]">
            <b className="text-[#18181b]">PR</b>oject <b className="text-[#18181b]">A</b>pproval, <b className="text-[#18181b]">G</b>overnance, <b className="text-[#18181b]">A</b>llocation, <b className="text-[#18181b]">T</b>racking &amp;{" "}
            <b className="text-[#18181b]">I</b>mplementation
          </p>
        </div>
        <p className="text-[12.5px] text-[#a1a1aa]">Work centres and institutes · ONGC</p>
      </section>

      <section className="flex items-center justify-center bg-[#fafafa] px-6 py-12 lg:px-10">
        <div className="flex w-full max-w-[440px] flex-col gap-6 rounded-[20px] border border-[#e4e4e7] bg-white p-7 shadow-sm">
          {choosing ? (
            <form className="flex flex-col gap-4" onSubmit={onSubmit}>
              <div>
                <h2 className="text-[26px] font-semibold tracking-tight">Choose a workflow</h2>
                <p className="mt-1.5 text-[13.5px] text-[#71717a]">This account belongs to more than one. You can switch again from the header.</p>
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
                      instituteId === item.instituteId ? "border-[#18181b] bg-[#fafafa]" : "border-[#e4e4e7] bg-white hover:bg-[#fafafa]",
                    )}
                  >
                    <span className="block text-[14px] font-semibold">{item.instituteName}</span>
                    <span className="text-[12px] text-[#71717a]">{item.instituteCode}</span>
                  </button>
                ))}
              </div>
              <button type="submit" disabled={pending || !instituteId} className="h-11 rounded-[11px] bg-[#18181b] text-[13.5px] font-semibold text-white disabled:opacity-50">
                {pending ? "Signing in…" : "Continue"}
              </button>
              <button type="button" className="self-start text-[13px] font-semibold text-[#3f3f46] hover:underline" onClick={() => { setInstitutes([]); setInstituteId(null); setError(""); }}>
                Use a different CPF
              </button>
            </form>
          ) : (
            <form className="flex flex-col gap-4" onSubmit={(event) => { event.preventDefault(); void signIn(null); }}>
              <div>
                <h2 className="text-[26px] font-semibold tracking-tight">Sign in</h2>
                <p className="mt-1.5 text-[13.5px] text-[#71717a]">Use your ONGC domain / CPF credentials</p>
              </div>
              {error ? <Banner tone="red">{error}</Banner> : null}
              <label className="flex flex-col gap-1.5 text-[12.5px] font-semibold text-[#3f3f46]">
                CPF no. / Domain ID
                <input className={field} value={cpf} onChange={(event) => setCpf(event.target.value)} required autoComplete="username" />
              </label>
              <label className="flex flex-col gap-1.5 text-[12.5px] font-semibold text-[#3f3f46]">
                Password
                <input type="password" className={field} value={password} onChange={(event) => setPassword(event.target.value)} required autoComplete="current-password" />
              </label>
              <button type="submit" disabled={pending} className="h-11 rounded-[11px] bg-[#18181b] text-[13.5px] font-semibold text-white disabled:opacity-50">
                {pending ? "Signing in…" : "Sign in"}
              </button>
            </form>
          )}
          <p className="text-[11.5px] text-[#a1a1aa]">ONGC network only · encrypted · every sign-in is logged</p>
        </div>
      </section>
    </main>
  );
}
