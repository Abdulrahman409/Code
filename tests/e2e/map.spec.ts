import { FAKE_MAP_BYTES } from "../support/playwright-global-setup";
import { assetId, deniedCount, email, expect, signIn, test, userId } from "../support/e2e";

/**
 * The self-hosted map: files come only from our server, only for signed-in
 * users who may read assets, and only from the map folder.
 */

test("map files are served in slices to users who may read assets", async ({ page }) => {
  await signIn(page, email("agent"));
  let res = await page.request.get("/api/map/kingdom.pmtiles", {
    headers: { Range: "bytes=10-19" },
  });
  expect(res.status()).toBe(206);
  expect(res.headers()["content-range"]).toBe(`bytes 10-19/${FAKE_MAP_BYTES.length}`);
  expect(Buffer.from(await res.body()).equals(FAKE_MAP_BYTES.subarray(10, 20))).toBe(true);

  res = await page.request.get("/api/map/kingdom.pmtiles", { headers: { Range: "bytes=-5" } });
  expect(Buffer.from(await res.body()).equals(FAKE_MAP_BYTES.subarray(-5))).toBe(true);

  res = await page.request.get("/api/map/kingdom.pmtiles", { headers: { Range: "bytes=5000-" } });
  expect(res.status()).toBe(416);

  res = await page.request.get("/api/map/kingdom.pmtiles");
  expect(res.status()).toBe(200);
  expect(res.headers()["accept-ranges"]).toBe("bytes");
  expect((await page.request.get("/api/map/cities.pmtiles")).status()).toBe(200);
  // The older Riyadh-only file name is allowed but not installed here.
  expect((await page.request.get("/api/map/riyadh.pmtiles")).status()).toBe(404);

  res = await page.request.get(
    "/api/map/fonts/Noto%20Sans%20Regular,Noto%20Sans%20Medium/0-255.pbf",
  );
  expect(Buffer.from(await res.body())).toEqual(Buffer.from([1, 2, 3]));
  // A range the font does not cover is an empty glyph set, not an error.
  res = await page.request.get("/api/map/fonts/Noto%20Sans%20Regular/65024-65279.pbf");
  expect(res.status()).toBe(200);
  expect((await res.body()).length).toBe(0);
});

test("only known map files can be requested", async ({ page }) => {
  await signIn(page, email("manager"));
  for (const p of [
    "..%2F..%2Fpackage.json",
    "fonts/..%2F..%2F..%2F.env",
    "fonts/Noto%20Sans%20Regular/..%2F..%2Friyadh.pmtiles",
    "sprites/other.json",
    "anything.pmtiles",
  ]) {
    expect((await page.request.get(`/api/map/${p}`)).status(), p).toBe(404);
  }
});

test("the map route is closed to signed-out visitors and to roles without asset access", async ({
  page,
  playwright,
  baseURL,
}) => {
  const anon = await playwright.request.newContext({ baseURL });
  expect((await anon.get("/api/map/kingdom.pmtiles")).status()).toBe(401);
  await anon.dispose();

  await signIn(page, email("admin"));
  const uid = await userId(email("admin"));
  const before = await deniedCount(uid, "route:map.get");
  expect((await page.request.get("/api/map/kingdom.pmtiles")).status()).toBe(403);
  expect(await deniedCount(uid, "route:map.get")).toBe(before + 1);
});

test("FR-03: the asset page shows the location with a map, or says none is recorded", async ({
  page,
}) => {
  await signIn(page, email("manager"));
  await page.goto(`/assets/${await assetId("A-LND-001")}`);
  await expect(page.getByTestId("coordinates")).toHaveText("24.8567, 46.6601");
  await expect(page.getByTestId("asset-map")).toBeVisible();
  // The Kingdom map is drawn first, the city street map on top.
  await expect(page.getByTestId("asset-map")).toHaveAttribute(
    "data-files",
    "kingdom.pmtiles cities.pmtiles",
  );

  await page.goto(`/assets/${await assetId("A-WHS-001")}`);
  await expect(page.getByTestId("no-location")).toBeVisible();
  await expect(page.getByTestId("asset-map")).toHaveCount(0);
});
