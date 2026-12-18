import type { Permission } from "@/lib/authz/permissions";
import type { IconName } from "@/components/icons";

/** Menu entries and the permission each needs. Hidden links are not security: pages check again. */
export type NavItem = { href: string; key: string; permission: Permission; icon: IconName };

/** The side menu, in groups. Group titles are under "nav.groups" in the messages. */
export const NAV_GROUPS: { key: string; items: NavItem[] }[] = [
  {
    key: "portfolio",
    items: [
      { href: "/overview", key: "overview", permission: "dashboard:read", icon: "pin" },
      { href: "/dashboard", key: "dashboard", permission: "dashboard:read", icon: "home" },
      { href: "/assets", key: "assets", permission: "asset:read", icon: "building" },
      { href: "/owners", key: "owners", permission: "owner:manage", icon: "users" },
      { href: "/leases", key: "leases", permission: "leases:lists", icon: "document" },
      { href: "/cases", key: "cases", permission: "case:read", icon: "folder" },
      {
        href: "/maintenance",
        key: "maintenance",
        permission: "maintenance:read",
        icon: "wrench",
      },
      {
        href: "/compliance",
        key: "compliance",
        permission: "compliance:read",
        icon: "shield",
      },
    ],
  },
  {
    key: "census",
    items: [
      { href: "/intake", key: "intake", permission: "intake:submit", icon: "phone" },
      { href: "/import", key: "import", permission: "import:run", icon: "upload" },
      { href: "/census", key: "census", permission: "census:read", icon: "clipboard" },
      { href: "/scorecards", key: "scorecards", permission: "scorecards:read", icon: "users" },
      { href: "/agents", key: "agents", permission: "asset:assign", icon: "userCog" },
      { href: "/review", key: "review", permission: "review:read", icon: "check" },
    ],
  },
  {
    key: "analysis",
    items: [
      { href: "/trends", key: "trends", permission: "trends:read", icon: "trend" },
      { href: "/net-income", key: "netIncome", permission: "reports:read", icon: "chart" },
      { href: "/fees", key: "fees", permission: "reports:read", icon: "receipt" },
      {
        href: "/classification",
        key: "classification",
        permission: "reports:read",
        icon: "tag",
      },
      { href: "/reports", key: "reports", permission: "reports:read", icon: "chart" },
      { href: "/ai-reading", key: "aiReading", permission: "ai:report", icon: "sparkle" },
    ],
  },
  {
    key: "admin",
    items: [
      { href: "/admin/users", key: "users", permission: "users:manage", icon: "userCog" },
      { href: "/settings", key: "settings", permission: "settings:manage", icon: "cog" },
    ],
  },
];

export const NAV_ITEMS: NavItem[] = NAV_GROUPS.flatMap((g) => g.items);

/**
 * Where each role lands after signing in: the first of these it may open.
 * Kept apart from the menu order so an agent still lands on the phone form.
 */
const LANDING_ORDER = [
  "dashboard",
  "intake",
  "assets",
  "leases",
  "import",
  "census",
  "review",
  "reports",
  "users",
  "settings",
];

export const LANDING_ITEMS: NavItem[] = LANDING_ORDER.map((key) =>
  NAV_ITEMS.find((item) => item.key === key)!,
);
