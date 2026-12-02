import { Navigate, Outlet } from "react-router";
import { useSession } from "./auth";
import { Skeleton } from "./components/ui/primitives";

export function RequireAuth() {
  const session = useSession();
  if (session.isLoading) {
    return (
      <div className="grid min-h-screen place-items-center bg-bg p-8">
        <div className="w-full max-w-sm space-y-3" role="status" aria-label="Opening the portal">
          <Skeleton className="h-8 w-40" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-3/4" />
        </div>
      </div>
    );
  }
  if (!session.data?.user) return <Navigate to="/login" replace />;
  return <Outlet />;
}
