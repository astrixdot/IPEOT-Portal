import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import { api } from "../api";
import { useSession } from "../auth";
import type { SessionUser } from "../types";

export function InstituteSwitch({ tone = "gold" }: { tone?: "gold" | "plain" }) {
  const session = useSession();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const user = session.data?.user;
  if (!user) return null;
  const memberships = user.memberships || [];
  const label = user.instituteCode || user.instituteName || "Institute";
  const text = tone === "gold" ? "text-wc-ink2" : "text-ink-3";
  const field = tone === "gold"
    ? "h-9 rounded-lg border border-[#f3e2b0] bg-white px-2 text-[13px] font-semibold text-wc-ink"
    : "h-8 rounded-lg border border-line bg-surface px-2 text-sm text-ink";

  async function choose(instituteId: number) {
    const next = await api<{ user: SessionUser }>("/api/auth/institute", {
      method: "POST",
      body: JSON.stringify({ instituteId }),
    });
    queryClient.setQueryData(["me"], next);
    await queryClient.invalidateQueries({ predicate: (query) => query.queryKey[0] !== "me" });
    navigate("/", { replace: true });
  }

  if (memberships.length < 2) {
    return <span className={`hidden text-[12px] font-semibold sm:inline ${text}`}>{label}</span>;
  }

  return (
    <label className={`flex items-center gap-2 text-[12px] font-semibold ${text}`}>
      Institute
      <select className={field} value={user.instituteId ?? ""} aria-label="Institute" onChange={(event) => void choose(Number(event.target.value))}>
        {memberships.map((item) => (
          <option key={item.instituteId} value={item.instituteId}>
            {item.instituteCode}
          </option>
        ))}
      </select>
    </label>
  );
}
