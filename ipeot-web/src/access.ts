import type { SessionUser } from "./types";

export function can(user: SessionUser | null | undefined, permission: string) {
  if (!user) return false;
  if (user.roles.some((role) => role.code === "ADMIN" || role.code === "SYS_ADMIN")) return true;
  if (user.permissions.includes("SYS_ADMIN")) return true;
  return user.permissions.includes(permission);
}

export function isWcCoordinator(user: SessionUser | null | undefined) {
  if (!user) return false;
  return user.roles.some((role) => role.code === "WC_COORDINATOR");
}

export function isPccCoordinator(user: SessionUser | null | undefined) {
  if (!user) return false;
  return user.roles.some((role) => role.code === "PCC_AWP_CELL");
}
