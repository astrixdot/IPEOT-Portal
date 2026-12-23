import { useState } from "react";
import { api, errorText } from "../api";
import { useSession } from "../auth";

export function NoRolePage() {
  const session = useSession();
  const user = session.data?.user;
  const code = user?.instituteCode || "this institute";
  const [roleCode, setRoleCode] = useState("L3_PROPOSER");
  const [justification, setJustification] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function requestAccess() {
    setBusy(true);
    setMessage("");
    try {
      await api("/api/crud/v1/wc/access/requests", { method: "POST", body: JSON.stringify({ roleCode, justification }) });
      setMessage("Request sent to the work centre coordinator.");
    } catch (err) {
      setMessage(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mx-auto max-w-lg px-4 py-16">
      <h1 className="text-2xl font-bold text-ink">You have no role in this institute</h1>
      <p className="mt-3 text-sm text-ink-3">
        Your CPF belongs to {code}, and no role has been assigned there. Nothing from this institute is shown.
      </p>
      {user?.workCentreId ? (
        <form
          className="mt-6 flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            void requestAccess();
          }}
        >
          <label className="text-sm text-ink">
            Request access
            <select className="mt-1 h-10 w-full rounded-lg border border-line bg-white px-2" value={roleCode} onChange={(event) => setRoleCode(event.target.value)}>
              <option value="L3_PROPOSER">Unscheduled submitter</option>
              <option value="WC_L2">L-2 officer</option>
              <option value="WC_VIEWER">Viewer</option>
            </select>
          </label>
          <label className="text-sm text-ink">
            Reason
            <textarea className="mt-1 min-h-20 w-full rounded-lg border border-line bg-white px-2 py-2" value={justification} onChange={(event) => setJustification(event.target.value)} />
          </label>
          <button type="submit" disabled={busy} className="h-10 rounded-lg bg-ink px-4 text-sm font-semibold text-white disabled:opacity-50">
            Send request
          </button>
          {message ? <p className="text-sm text-ink-3">{message}</p> : null}
        </form>
      ) : null}
    </section>
  );
}
