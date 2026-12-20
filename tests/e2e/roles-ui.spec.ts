import {
  clickNav,
  email,
  expect,
  freshIp,
  ROLE_KEYS,
  signIn,
  test,
  type RoleKey,
} from "../support/e2e";

/**
 * Phase 1 acceptance: a test user for each role signs in and sees only what
 * the role allows, in the menu and when typing a page address directly.
 */

const PAGES = {
  overview: "/overview",
  dashboard: "/dashboard",
  intake: "/intake",
  assets: "/assets",
  owners: "/owners",
  leases: "/leases",
  cases: "/cases",
  maintenance: "/maintenance",
  compliance: "/compliance",
  import: "/import",
  census: "/census",
  scorecards: "/scorecards",
  agents: "/agents",
  review: "/review",
  trends: "/trends",
  compare: "/compare",
  scenarios: "/scenarios",
  statements: "/short-term/statements",
  shortTerm: "/short-term",
  calendar: "/short-term/calendar",
  netIncome: "/net-income",
  fees: "/fees",
  classification: "/classification",
  reports: "/reports",
  aiReading: "/ai-reading",
  users: "/admin/users",
  settings: "/settings",
  setup: "/settings/setup",
} as const;
type PageKey = keyof typeof PAGES;
/** Page test ids mostly follow the address, so "aiReading" is "page-ai-reading". */
const TEST_IDS: Partial<Record<PageKey, string>> = {
  aiReading: "ai-reading",
  netIncome: "net-income",
  scenarios: "scenario-list",
};
const testId = (key: PageKey) => TEST_IDS[key] ?? key;

const ALLOWED: Record<RoleKey, PageKey[]> = {
  owner: [
    "overview",
    "dashboard",
    "assets",
    "leases",
    "cases",
    "maintenance",
    "compliance",
    "census",
    "review",
    "trends",
    "compare",
    "scenarios",
    "netIncome",
    "shortTerm",
    "calendar",
    "fees",
    "classification",
    "reports",
    "settings",
  ],
  manager: [
    "overview",
    "dashboard",
    "intake",
    "assets",
    "owners",
    "leases",
    "cases",
    "maintenance",
    "compliance",
    "statements",
    "import",
    "census",
    "scorecards",
    "agents",
    "review",
    "trends",
    "compare",
    "scenarios",
    "netIncome",
    "shortTerm",
    "calendar",
    "fees",
    "classification",
    "reports",
    "aiReading",
    "settings",
  ],
  agent: ["intake", "assets", "leases", "cases", "maintenance", "compliance", "import"],
  reviewer: ["assets", "review"],
  finance: [
    "assets",
    "leases",
    "cases",
    "maintenance",
    "compliance",
    "trends",
    "compare",
    "scenarios",
    "netIncome",
    "shortTerm",
    "calendar",
    "fees",
    "classification",
    "reports",
  ],
  admin: ["users", "settings", "setup"],
};

const VISIBLE_ASSETS: Partial<Record<RoleKey, string[]>> = {
  owner: ["A-BLD-001", "A-LND-001", "A-WHS-001"],
  manager: ["A-BLD-001", "A-LND-001", "A-WHS-001"],
  agent: ["A-BLD-001", "A-LND-001"],
  reviewer: ["A-BLD-001", "A-LND-001"],
  finance: ["A-BLD-001", "A-LND-001", "A-WHS-001"],
};

for (const role of ROLE_KEYS) {
  test(`${role}: menu, pages and assets match the role`, async ({ page }) => {
    await signIn(page, email(role));

    const links = await page
      .getByTestId("main-nav")
      .locator("a")
      .evaluateAll((els) => els.map((el) => el.getAttribute("data-testid")!.replace("nav-", "")));
    expect(links.sort()).toEqual([...ALLOWED[role]].sort());

    for (const [key, path] of Object.entries(PAGES) as [PageKey, string][]) {
      await page.goto(path);
      if (ALLOWED[role].includes(key)) {
        await expect(
          page.getByTestId(`page-${testId(key)}`),
          `${role} should open ${path}`,
        ).toBeVisible();
      } else {
        await expect(
          page.getByTestId("access-denied"),
          `${role} must be blocked from ${path}`,
        ).toBeVisible();
        await expect(page.getByTestId(`page-${testId(key)}`)).toHaveCount(0);
      }
    }

    const expected = VISIBLE_ASSETS[role];
    if (expected) {
      await page.goto("/assets");
      // Other tests add assets with their own prefixes; compare the seeded ones
      // (organization A starts with "A-", organization B with "B-").
      const codes = await page.getByTestId("asset-row").allInnerTexts();
      expect(codes.filter((c) => /^[AB]-/.test(c)).sort()).toEqual(expected);
    }
  });
}

test("signed-out visitors are sent to the login page", async ({ page }) => {
  for (const path of Object.values(PAGES)) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/login$/);
  }
});

test("Arabic right-to-left by default, English on request", async ({ page }) => {
  await page.goto("/login");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.locator("html")).toHaveAttribute("lang", "ar");
  await page.getByTestId("language-switch").click();
  await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
});

test("signing out ends the session", async ({ page }) => {
  await signIn(page, email("manager"));
  await page.getByRole("button", { name: "تسجيل الخروج" }).click();
  await page.waitForURL(/\/login$/);
  expect((await page.request.get("/api/assets")).status()).toBe(401);
});

test("on a phone the menu folds behind a button and marks the current page", async ({
  browser,
  baseURL,
}) => {
  const context = await browser.newContext({
    baseURL,
    viewport: { width: 390, height: 844 },
    extraHTTPHeaders: { "x-forwarded-for": freshIp() },
  });
  const page = await context.newPage();
  await signIn(page, email("manager"));
  await page.goto("/assets");
  await expect(page.getByTestId("nav-leases")).not.toBeInViewport();
  await page.getByTestId("menu-open").click();
  await expect(page.getByTestId("nav-assets")).toHaveAttribute("aria-current", "page");
  await clickNav(page, "leases");
  await expect(page).toHaveURL(/\/leases$/);
  await expect(page.getByTestId("nav-leases")).not.toBeInViewport();
  await context.close();
});

test("menu groups fold under their headings, and the choice is kept", async ({ page }) => {
  await signIn(page, email("manager"));
  await page.goto("/assets");
  const group = (key: string) =>
    page.getByTestId(`nav-group-${key}`).getByTestId("nav-group-toggle");
  // The current page's group is open; the others start folded.
  await expect(group("assets")).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByTestId("nav-assets")).toBeVisible();
  await expect(group("finance")).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByTestId("nav-fees")).toBeHidden();

  await group("finance").click();
  await expect(page.getByTestId("nav-fees")).toBeVisible();
  await group("assets").click();
  await expect(page.getByTestId("nav-assets")).toBeHidden();

  // Kept after a reload, and the group of the page being shown opens again.
  await page.reload();
  await expect(page.getByTestId("nav-fees")).toBeVisible();
  await expect(group("assets")).toHaveAttribute("aria-expanded", "true");

  // Going to a page in a folded group opens that group.
  await group("finance").click();
  await page.goto("/fees");
  await expect(group("finance")).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByTestId("nav-fees")).toHaveAttribute("aria-current", "page");
});
