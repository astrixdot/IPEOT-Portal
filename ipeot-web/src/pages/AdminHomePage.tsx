import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import { api, errorText } from "../api";
import { useSession } from "../auth";
import { Banner } from "../ui";

type InstituteCard = { id: number; code: string; name: string; members: number };

export function AdminHomePage() {
  const session = useSession();
  const user = session.data?.user;
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const admin = user?.roles.some((role) => role.code === "SYS_ADMIN" || role.code === "ADMIN") && !user.impersonator;
  const institutes = useQuery({
    queryKey: ["admin-institutes"],
    enabled: Boolean(admin),
    queryFn: () => api<{ data: InstituteCard[] }>("/api/crud/v1/admin/institutes"),
  });
  const open = useMutation({
    mutationFn: (instituteId: number) =>
      api<{ institute: InstituteCard }>("/api/auth/manage", { method: "POST", body: JSON.stringify({ instituteId }) }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["me"] });
      navigate("/admin/people");
    },
  });

  if (!admin) return <Banner>This page is for the portal administrator.</Banner>;

  return (
    <div>
      <p className="text-[12px] font-semibold tracking-[0.14em] text-wc-gold uppercase">Portal admin</p>
      <h1 className="mt-1 text-[28px] font-bold text-wc-ink">Workflows</h1>
      <p className="mt-1 max-w-2xl text-sm text-wc-ink2">
        Choose the workflow to manage. You then see everyone in that workflow, can appoint its coordinators, and can open the portal as any of them.
      </p>
      {institutes.isError ? <Banner>{errorText(institutes.error)}</Banner> : null}
      {open.isError ? <Banner>{errorText(open.error)}</Banner> : null}
      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        {(institutes.data?.data || []).map((item) => {
          const current = user?.managingInstitute?.id === item.id;
          const dnt = item.code === "DNT";
          return (
            <button
              key={item.id}
              type="button"
              disabled={open.isPending}
              onClick={() => open.mutate(item.id)}
              className="rounded-[16px] border bg-white p-5 text-left shadow-[0_8px_24px_-18px_rgb(58_42_5/0.45)] disabled:opacity-60"
              style={{ borderColor: current ? (dnt ? "#1f7a4d" : "#e0b000") : "#f0e2b8", borderWidth: current ? 2 : 1 }}
            >
              <p className="text-[11px] font-bold tracking-[0.14em] uppercase" style={{ color: dnt ? "#1f7a4d" : "#8a6500" }}>{item.code}</p>
              <p className="mt-1 text-[20px] font-bold text-wc-ink">{item.name}</p>
              <p className="mt-2 text-sm text-wc-ink2">{item.members} {item.members === 1 ? "person" : "people"} in this workflow</p>
              <p className="mt-4 text-sm font-semibold" style={{ color: dnt ? "#1f7a4d" : "#8a6500" }}>{current ? "Continue" : "Open"}</p>
            </button>
          );
        })}
      </div>
    </div>
  );
}
