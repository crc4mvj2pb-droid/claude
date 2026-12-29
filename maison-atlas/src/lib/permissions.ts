import type { Role } from "@/db/schema";
export type Permission = "dashboard" | "catalog" | "content" | "orders" | "refund" | "customers" | "promos" | "newsletter" | "settings" | "team";
const MAP: Record<Role, Permission[]> = {
  customer: [],
  support: ["dashboard", "orders", "customers"],
  editor: ["dashboard", "catalog", "content", "newsletter"],
  admin: ["dashboard", "catalog", "content", "orders", "refund", "customers", "promos", "newsletter", "settings", "team"],
};
export const can = (role: Role, p: Permission) => MAP[role].includes(p);
export const isStaff = (role: Role) => MAP[role].length > 0;
export const ROLE_LABEL: Record<Role, string> = { customer: "Client", support: "Service client", editor: "Éditorial", admin: "Administration" };
