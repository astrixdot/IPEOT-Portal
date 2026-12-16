import { useSession } from "../auth";

export function NoRolePage() {
  const session = useSession();
  const code = session.data?.user?.instituteCode || "this institute";
  return (
    <section className="mx-auto max-w-lg px-4 py-16">
      <h1 className="text-2xl font-bold text-ink">You have no role in this institute</h1>
      <p className="mt-3 text-sm text-ink-3">
        Your CPF belongs to {code}, and no role has been assigned there. Nothing from this institute is shown.
      </p>
    </section>
  );
}
