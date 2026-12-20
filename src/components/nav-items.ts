import type { Permission } from "@/lib/authz/permissions";
import type { IconName } from "@/components/icons";

/** Menu entries and the permission each needs. Hidden links are not security: pages check again. */
export type NavItem = { href: string; key: string; permission: Permission; icon: IconName };

/** The side menu, in groups. Group titles are under "nav.groups" in the messages. */
export const NAV_GROUPS: { key: string; items: NavItem[] }[] = [
  // Groups follow DESIGN-GUIDE.md section 3.2; census pages sit under Assets
  // and the administration pages under Governance (decided 19 December 2026).
  {
    key: "overview",
    items: [
      { href: "/overview", key: "overview", permission: "dashboard:read", icon: "pin" },
      { href: "/dashboard", key: "dashboard", permission: "dashboard:read", icon: "home" },
      { href: "/trends", key: "trends", permission: "trends:read", icon: "trend" },
      { href: "/compare", key: "compare", permission: "trends:read", icon: "chart" },
      { href: "/scenarios", key: "scenarios", permission: "scenario:read", icon: "branch" },
    ],
  },
  {
    key: "assets",
    items: [
      { href: "/assets", key: "assets", permission: "asset:read", icon: "building" },
      { href: "/owners", key: "owners", permission: "owner:manage", icon: "users" },
      { href: "/intake", key: "intake", permission: "intake:submit", icon: "phone" },
      { href: "/import", key: "import", permission: "import:run", icon: "upload" },
      { href: "/census", key: "census", permission: "census:read", icon: "clipboard" },
      { href: "/review", key: "review", permission: "review:read", icon: "check" },
      { href: "/agents", key: "agents", permission: "asset:assign", icon: "userCog" },
      { href: "/scorecards", key: "scorecards", permission: "scorecards:read", icon: "users" },
    ],
  },
  {
    key: "leases",
    items: [
      { href: "/leases", key: "leases", permission: "leases:lists", icon: "document" },
      { href: "/cases", key: "cases", permission: "case:read", icon: "folder" },
      {
        href: "/short-term/statements",
        key: "statements",
        permission: "shortterm:write",
        icon: "upload",
      },
    ],
  },
  {
    key: "finance",
    items: [
      { href: "/net-income", key: "netIncome", permission: "reports:read", icon: "chart" },
      { href: "/short-term", key: "shortTerm", permission: "shortterm:read", icon: "door" },
      {
        href: "/short-term/calendar",
        key: "calendar",
        permission: "shortterm:read",
        icon: "calendar",
      },
      { href: "/fees", key: "fees", permission: "reports:read", icon: "receipt" },
      {
        href: "/classification",
        key: "classification",
        permission: "reports:read",
        icon: "tag",
      },
      { href: "/reports", key: "reports", permission: "reports:read", icon: "chart" },
    ],
  },
  {
    key: "operations",
    items: [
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
    key: "governance",
    items: [
      { href: "/ai-reading", key: "aiReading", permission: "ai:report", icon: "sparkle" },
      { href: "/admin/users", key: "users", permission: "users:manage", icon: "userCog" },
      { href: "/settings", key: "settings", permission: "settings:read", icon: "cog" },
      { href: "/settings/setup", key: "setup", permission: "settings:manage", icon: "check" },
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
