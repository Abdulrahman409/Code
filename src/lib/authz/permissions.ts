import type { Role } from "@/generated/prisma/enums";

/**
 * What each role may do, from the "Users and roles" table in docs/BRIEF.md.
 *
 * This answers "may this role do this kind of thing at all". Which rows a
 * user may touch (their organization, their owner, their assigned assets) is
 * decided separately by ./scope.ts and enforced in the database client.
 */
export const PERMISSIONS = {
  /** Read assets, units and leases within the user's scope. */
  "asset:read": ["OWNER", "PORTFOLIO_MANAGER", "AGENT", "REVIEWER", "FINANCE"],
  /**
   * Enter or update asset data. Agents only on their assigned assets;
   * reviewers only to correct an asset waiting for review (src/lib/review/status.ts).
   */
  "asset:write": ["PORTFOLIO_MANAGER", "AGENT", "REVIEWER"],
  /** Send an asset for review once its data is ready (decided 15 Dec 2026). */
  "review:send": ["PORTFOLIO_MANAGER", "AGENT"],
  /** Send an entry from the phone form: data and files for an asset (Phase 6). */
  "intake:submit": ["PORTFOLIO_MANAGER", "AGENT"],
  /**
   * Create and change leases and record rent collections (Phase 4). Agents
   * only on their assigned assets; Finance and owners read only.
   */
  "lease:write": ["PORTFOLIO_MANAGER", "AGENT"],
  /**
   * Arrears report, expiry alerts and uncollected units (FR-08 to FR-10),
   * each within the user's scope. Agents see their own assets (decided
   * 15 December 2026).
   */
  "leases:lists": ["OWNER", "PORTFOLIO_MANAGER", "AGENT", "FINANCE"],
  /**
   * Record and correct expenses (after-pilot item 2, decided 17 December 2026).
   * Expenses and their receipts are shown to roles with "reports:read"
   * (owner, manager, finance), not to agents or reviewers (confirmed 17 December 2026).
   */
  "expense:write": ["PORTFOLIO_MANAGER", "FINANCE"],
  /**
   * Arrears case files (after-pilot item 3, decided 17 December 2026).
   * Agents work cases on their assigned properties; only the portfolio
   * manager closes one; finance and owners read; reviewers do not see them.
   */
  "case:read": ["OWNER", "PORTFOLIO_MANAGER", "AGENT", "FINANCE"],
  "case:work": ["PORTFOLIO_MANAGER", "AGENT"],
  "case:close": ["PORTFOLIO_MANAGER"],
  /** Register a new asset under an owner. */
  "asset:create": ["PORTFOLIO_MANAGER", "AGENT"],
  /** AI reading accuracy: the reviewers' marks and the call log (Phase 6). */
  "ai:report": ["PORTFOLIO_MANAGER"],
  /** Register a new owner in the organization. */
  "owner:manage": ["PORTFOLIO_MANAGER"],
  /**
   * Record a property's co-owners and their parts. A share lets that owner
   * see the whole property, so it is the manager's to record, like
   * assignments (decided 20 December 2026).
   */
  "asset:shares": ["PORTFOLIO_MANAGER"],
  /** Assign assets to agents and reviewers. */
  "asset:assign": ["PORTFOLIO_MANAGER"],
  /** Upload a spreadsheet and import it into the register (decided 15 Dec 2026). */
  "import:run": ["PORTFOLIO_MANAGER", "AGENT"],
  /** Apply or dismiss imported rows whose asset code already exists. */
  "import:duplicates": ["PORTFOLIO_MANAGER"],
  /** Approve, correct or return submissions. Reviewers only on assigned assets. */
  "review:act": ["PORTFOLIO_MANAGER", "REVIEWER"],
  /** See the review queue. */
  "review:read": ["OWNER", "PORTFOLIO_MANAGER", "REVIEWER"],
  /** Census progress by agent and district (FR-06). */
  "census:read": ["OWNER", "PORTFOLIO_MANAGER"],
  /** Agent scorecards: collection, vacancy, data completeness (FR-16). */
  "scorecards:read": ["PORTFOLIO_MANAGER"],
  /** Owner dashboard (FR-17). */
  "dashboard:read": ["OWNER", "PORTFOLIO_MANAGER"],
  /** Arrears and fee reports. */
  "reports:read": ["OWNER", "PORTFOLIO_MANAGER", "FINANCE"],
  /** Export reports to PDF or Excel. */
  "reports:export": ["OWNER", "PORTFOLIO_MANAGER", "FINANCE"],
  /** Manage users, reset passwords. */
  "users:manage": ["ADMIN"],
  /** See the company's name and logo (every signed-in user of the company). */
  "branding:read": ["OWNER", "PORTFOLIO_MANAGER", "AGENT", "REVIEWER", "FINANCE", "ADMIN"],
  /**
   * Edit fee values, the AI threshold, the company name, logo and maintenance
   * phone, and see the setup page.
   */
  "settings:manage": ["ADMIN"],
  /**
   * Open the settings page (decided 20 December 2026): the owner sees the
   * rules in force and changes nothing; the manager changes the working rules.
   */
  "settings:read": ["OWNER", "PORTFOLIO_MANAGER", "ADMIN"],
  /** Decline thresholds, scenario settings and classification rules. */
  "settings:rules": ["PORTFOLIO_MANAGER", "ADMIN"],
  /** See the AI reading threshold (the owner does not). */
  "settings:aiRead": ["PORTFOLIO_MANAGER", "ADMIN"],
  /**
   * Set the days late before an arrears case opens by itself. The admin in
   * Settings, and the portfolio manager on the cases page (decided 17 December 2026).
   */
  "case:threshold": ["PORTFOLIO_MANAGER", "ADMIN"],
  /**
   * Maintenance (after-pilot item 1, decided 17 December 2026). Seen like
   * arrears cases: reviewers see nothing.
   */
  "maintenance:read": ["OWNER", "PORTFOLIO_MANAGER", "AGENT", "FINANCE"],
  /** Raise requests, accept tenant requests, send to a contractor, record the visit and the end. */
  "maintenance:work": ["PORTFOLIO_MANAGER", "AGENT"],
  /** Approve a work order above the cost limit. */
  "maintenance:approve": ["PORTFOLIO_MANAGER"],
  /** Create or replace a unit's tenant link and QR code. */
  "maintenance:link": ["PORTFOLIO_MANAGER"],
  /** Keep the contractor list with prices and response times. */
  "contractor:manage": ["PORTFOLIO_MANAGER"],
  /** Set the approval limit and the job types: the manager, and the admin in Settings. */
  "maintenance:setup": ["PORTFOLIO_MANAGER", "ADMIN"],
  /**
   * Compliance obligations (after-pilot item 5, decided 18 December 2026).
   * Seen like maintenance: reviewers see nothing.
   */
  "compliance:read": ["OWNER", "PORTFOLIO_MANAGER", "AGENT", "FINANCE"],
  /** Record documents, renew them and mark "renewal applied for". */
  "compliance:work": ["PORTFOLIO_MANAGER", "AGENT"],
  /** Keep the document types: the manager, and the admin in Settings. */
  "compliance:setup": ["PORTFOLIO_MANAGER", "ADMIN"],
  /**
   * Monthly trends over frozen month-end figures (after-pilot item 10,
   * decided 18 December 2026). Owners see their own properties.
   */
  "trends:read": ["OWNER", "PORTFOLIO_MANAGER", "FINANCE"],
  /**
   * Improvement scenarios per property (after-pilot item 7, decided
   * 19 December 2026): owners see their own by share, finance reads, agents
   * and reviewers see nothing.
   */
  "scenario:read": ["OWNER", "PORTFOLIO_MANAGER", "FINANCE"],
  /** Create, edit and delete scenarios, and change the starting point. */
  "scenario:write": ["PORTFOLIO_MANAGER"],
  /** Mark the option the owner prefers. */
  "scenario:prefer": ["OWNER"],
  /**
   * Short-term rental figures (after-pilot item 11, rules agreed 19 December
   * 2026): owners see their own by share, finance reads, agents, reviewers
   * and the administrator see nothing.
   */
  "shortterm:read": ["OWNER", "PORTFOLIO_MANAGER", "FINANCE"],
  /** Mark units short-term and upload booking statements. */
  "shortterm:write": ["PORTFOLIO_MANAGER"],
} as const satisfies Record<string, readonly Role[]>;

export type Permission = keyof typeof PERMISSIONS;

export function can(role: Role, permission: Permission): boolean {
  return (PERMISSIONS[permission] as readonly Role[]).includes(role);
}

/** Roles that see every asset in their organization. */
export const ORG_WIDE_ROLES: readonly Role[] = ["PORTFOLIO_MANAGER", "FINANCE"];
