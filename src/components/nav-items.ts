import type { Permission } from "@/lib/authz/permissions";

/** Menu entries and the permission each needs. Hidden links are not security: pages check again. */
export const NAV_ITEMS: { href: string; key: string; permission: Permission }[] = [
  { href: "/dashboard", key: "dashboard", permission: "dashboard:read" },
  { href: "/intake", key: "intake", permission: "intake:submit" },
  { href: "/assets", key: "assets", permission: "asset:read" },
  { href: "/leases", key: "leases", permission: "leases:lists" },
  { href: "/import", key: "import", permission: "import:run" },
  { href: "/census", key: "census", permission: "census:read" },
  { href: "/review", key: "review", permission: "review:read" },
  { href: "/reports", key: "reports", permission: "reports:read" },
  { href: "/admin/users", key: "users", permission: "users:manage" },
  { href: "/settings", key: "settings", permission: "settings:manage" },
];
