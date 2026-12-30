import { test, expect, Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { blank, over } from "../app/event";
import { newParty } from "./helpers";
const audit = async (page: Page, name: string) => {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
  await page.screenshot({ path: `test-results/on-${name}.png` });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    page.viewportSize()!.width,
  );
  expect(
    (
      await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze()
    ).violations.map((v) => [v.id, v.nodes.map((n) => n.target)]),
  ).toEqual([]);
};
const joystick = (page: Page) =>
  page.getByRole("link", { name: "Party games" }).first();
test("A party stays on through the night", () => {
  const ago = (hours: number) =>
    new Date(Date.now() - hours * 3600000 + 19800000)
      .toISOString()
      .slice(0, 16);
  expect(over({ when: ago(11), until: "" })).toBe(false);
  expect(over({ when: ago(13), until: "" })).toBe(true);
  expect(over({ when: ago(9), until: ago(2) })).toBe(false);
  expect(over({ when: ago(9), until: ago(4) })).toBe(true);
});
for (const width of [390, 1440])
  test(
    "Guests find their party " + width,
    async ({ page, playwright, baseURL }) => {
      await page.setViewportSize({ width, height: 844 });
      // Nobody's party shows before an RSVP.
      await page.goto("/");
      await joystick(page).click();
      await expect(page).toHaveURL(/\/games$/);
      await expect(page.getByText("Games show up here once")).toBeVisible();
      await audit(page, "none" + width);
      const rsvp = async (id: string, answer: string) =>
        expect(
          (
            await page.request.post("/api/rsvp?event=" + id, {
              data: {
                name: "Neha",
                phone: "90020010" + (width === 390 ? "10" : "11"),
                answer,
              },
            })
          ).ok(),
        ).toBe(true);
      const id = await newParty(playwright, baseURL);
      await rsvp(id, "Going");
      await page.goto("/host");
      const card = page.locator(".now");
      await expect(card).toContainText("Coming up");
      await expect(card).toContainText("You're going");
      await expect(page.getByLabel("Phone number")).toBeVisible();
      await audit(page, "guest" + width);
      await page.goto("/");
      await expect(page.getByRole("link", { name: "My scenes" })).toHaveCount(
        0,
      );
      await joystick(page).click();
      await expect(page).toHaveURL(new RegExp(`/invite/${id}/games$`));
      // Back skips the page that only passes you along.
      await page.goBack();
      await expect(page.locator("h1")).toHaveText("Kya scene hai?");

      const second = await newParty(playwright, baseURL, {
        title: "Sunday brunch",
        when: "2029-08-24T11:00",
      });
      await rsvp(second, "Maybe");
      await page.goto("/games");
      await expect(page.locator(".pick")).toHaveCount(2);
      await audit(page, "choose" + width);
      await page.goto("/host");
      await expect(card).toHaveCount(2);
      await expect(card.first()).toContainText("You're a maybe");
      await rsvp(second, "Can't make it");
      await page.reload();
      await expect(card).toHaveCount(1);
      await page.getByRole("link", { name: "Open invite" }).click();
      await expect(page).toHaveURL(new RegExp(`/invite/${id}$`));
    },
  );
for (const width of [390, 1440])
  test("Hosts land on their party " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const api = "/api/rsvp?host";
    const post = async (data: object) =>
      (await page.request.post(api, { data })).json();
    await post({
      action: "register",
      name: "Asha Jain",
      phone: "98700010" + (width === 390 ? "10" : "11"),
      password: "private-test-only",
    });
    const details = {
      ...blank,
      title: "One Last Party",
      host: "Asha",
      venue: "The Loft",
      city: "Bengaluru",
      when: "2029-12-31T19:30",
      undercover: true,
    };
    const { events } = await post({ manage: "publish", details });
    const id = events[0].id;
    await page.goto("/host");
    const card = page.locator(".now");
    await expect(card).toContainText("You're hosting · 0 of 40 going");
    await expect(page.locator(".entry, .tabs")).toHaveCount(0);
    await audit(page, "host" + width);
    await post({ manage: "draft", details: { ...details, title: "Later" } });
    await page.reload();
    await expect(page.locator(".entry")).toHaveCount(1);
    await expect(page.locator(".entry")).toContainText("Later");
    await page.getByRole("button", { name: "Manage party" }).click();
    await expect(page.locator(".summary h1")).toHaveText("One Last Party");
    await page.goto("/");
    await joystick(page).click();
    await expect(page).toHaveURL(new RegExp(`/host/undercover/${id}$`));
    // Once it has started, the card says so.
    await page.route("**/api/rsvp?host", async (route) => {
      const body = await (await route.fetch()).json();
      body.parties[0].when = "2026-01-01T19:30";
      await route.fulfill({ json: body });
    });
    await page.goto("/host");
    await expect(card).toContainText("Happening now");
    await page.unroute("**/api/rsvp?host");
    // A session that has ended shows nothing.
    await post({ action: "logout" });
    expect((await (await page.request.get(api)).json()).parties).toEqual([]);
  });
