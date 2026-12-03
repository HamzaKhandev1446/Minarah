import { expect, test } from "@playwright/test";

const now = "2026-11-05T12:00:00Z";
const mosque = {
  id: "00000000-0000-4000-8000-000000000001",
  slug: "synthetic-favourites-test",
  name: "Synthetic favourites test mosque",
  addressLine: "Fictional test street",
  locality: "Test area",
  city: "Karachi",
  countryCode: "PK",
  latitude: 24.8615,
  longitude: 67.011,
  timezone: "Asia/Karachi",
  verificationStatus: "unverified",
  isSynthetic: true,
};
const response = {
  fetchedAt: now,
  radiusMeters: 800,
  results: [
    {
      mosque,
      distanceMeters: null,
      schedules: [],
    },
  ],
};

test.beforeEach(async ({ page }) => {
  await page.route("https://tiles.openfreemap.org/**", (route) =>
    route.fulfill({ json: { version: 8, sources: {}, layers: [] } }),
  );
  await page.clock.setFixedTime(new Date(now));
});

test("add, reload and remove favourites through the actual demo API", async ({
  page,
}) => {
  await page.goto("/?mode=demo");
  await page
    .getByRole("searchbox", { name: "Search mosque or area" })
    .fill("Cedar");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  const add = page
    .getByRole("button", { name: /Add .* to favourites/ })
    .first();
  await add.click();
  await page.getByRole("button", { name: "Favourites", exact: true }).click();
  await expect(page.locator(".favourites-list article")).toHaveCount(1);
  await page.reload();
  await page.getByRole("button", { name: "Favourites", exact: true }).click();
  await expect(page.locator(".favourites-list article")).toHaveCount(1);
  await page.getByRole("button", { name: /Remove .* from favourites/ }).click();
  await expect(page.locator(".favourites-list article")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Explore Nearby" }),
  ).toBeVisible();
  expect(
    await page.evaluate(() => localStorage.getItem("minarah:follows:v1:demo")),
  ).toBe("[]");
});

test("a failed favourite lookup keeps saved IDs and recovers on retry", async ({
  page,
}) => {
  await page.addInitScript(
    (id) =>
      localStorage.setItem("minarah:follows:v1:live", JSON.stringify([id])),
    mosque.id,
  );
  let unavailable = true;
  await page.route("**/api/discovery", (route) =>
    unavailable
      ? route.fulfill({
          status: 503,
          json: { error: "Mosque information is unavailable." },
        })
      : route.fulfill({ json: response }),
  );
  await page.goto("/?view=following");
  await expect(page.getByText(/still saved on this device/)).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Explore Nearby" }),
  ).toHaveCount(0);
  expect(
    await page.evaluate(() =>
      JSON.parse(localStorage.getItem("minarah:follows:v1:live")!),
    ),
  ).toEqual([mosque.id]);
  unavailable = false;
  await page.getByRole("button", { name: "Try again", exact: true }).click();
  await expect(page.locator(".favourites-list article")).toHaveCount(1);
  await expect(page.getByText(/still saved on this device/)).toHaveCount(0);
});

test("returning from browser history refreshes favourites without replacing them with nearby results", async ({
  page,
}) => {
  await page.addInitScript((id) => {
    localStorage.setItem("minarah:follows:v1:live", JSON.stringify([id]));
  }, mosque.id);
  const kinds: string[] = [];
  await page.route("**/api/discovery", (route) => {
    const kind = route.request().postDataJSON().query.kind;
    kinds.push(kind);
    return route.fulfill({
      json: kind === "followed" ? response : { ...response, results: [] },
    });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Favourites", exact: true }).click();
  await expect(page.locator(".favourites-list article")).toHaveCount(1);
  const before = kinds.length;
  await page.evaluate(() =>
    window.dispatchEvent(
      new PageTransitionEvent("pageshow", { persisted: true }),
    ),
  );
  await expect.poll(() => kinds.length).toBeGreaterThan(before);
  expect(kinds.at(-1)).toBe("followed");
  await expect(page.locator(".favourites-list article")).toHaveCount(1);
});
