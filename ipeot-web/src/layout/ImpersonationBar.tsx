import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import { api } from "../api";
import { useSession } from "../auth";

export function ImpersonationBar() {
  const session = useSession();
  const user = session.data?.user;
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  if (!user?.impersonator) return null;

  async function stop() {
    await api("/api/auth/impersonate/stop", { method: "POST" });
    queryClient.clear();
    navigate("/admin/people", { replace: true });
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 bg-[#3a2a05] px-4 py-2 text-sm text-white">
      <p>
        Viewing the portal as <b>{user.name}</b>, CPF {user.cpf}. Actions are recorded as this person.
      </p>
      <button type="button" onClick={() => void stop()} className="rounded-lg bg-[#ffdf57] px-3 py-1.5 text-[13px] font-semibold text-[#3a2a05]">
        Return to admin
      </button>
    </div>
  );
}
