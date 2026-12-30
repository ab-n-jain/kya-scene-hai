import { test, expect, Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { newParty } from "./helpers";
const audit = async (page: Page) => {
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    page.viewportSize()!.width,
  );
  expect(
    (
      await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze()
    ).violations.map((v) => [v.id, v.nodes.map((n) => n.target)]),
  ).toEqual([]);
};
for (const width of [390, 1440])
  test(
    "Going guests pick a suit " + width,
    async ({ page, playwright, baseURL }) => {
      const height = width === 390 ? 760 : 900;
      await page.setViewportSize({ width, height });
      const snap = (name: string) =>
        page.screenshot({ path: `test-results/suit-${name}${width}.png` });
      const click = (name: string) =>
        page.getByRole("button", { name, exact: true }).click();
      const id = await newParty(playwright, baseURL);
      await page.goto("/invite/" + id);
      await click("RSVP now");
      await page.locator("[name=name]").fill("Neha Singh");
      await page
        .locator("[name=phone]")
        .fill(width === 390 ? "9002000021" : "9002000022");
      await page.getByText("Maybe", { exact: true }).click();
      await click("Confirm RSVP");
      await expect(page.getByText("You're a maybe")).toBeVisible();
      await expect(page.locator(".deal")).toHaveCount(0);

      await click("Change RSVP");
      await page.getByText("Going", { exact: true }).click();
      await click("Update RSVP");
      await expect(page.getByText("Pick your suit")).toBeVisible();
      const spade = page.getByRole("button", { name: "Ace of spades" });
      await expect(spade).toBeEnabled();
      await page.waitForTimeout(1300);
      // Every ace is on screen and can be tapped.
      for (const suit of ["hearts", "spades", "diamonds", "clubs"]) {
        const box = (await page
          .getByRole("button", { name: "Ace of " + suit })
          .boundingBox())!;
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(width);
      }
      await snap("fan");
      await audit(page);
      const before = (await spade.boundingBox())!;
      await spade.click();
      await page.waitForTimeout(250);
      await snap("moving");
      await page.waitForTimeout(1100);
      const card = page.locator(".chosen");
      const box = (await card.boundingBox())!;
      expect(box.width).toBeGreaterThan(before.width * 1.4);
      expect(Math.abs(box.x + box.width / 2 - width / 2)).toBeLessThan(2);
      for (const other of await page.locator(".card:not(.chosen)").all()) {
        const gone = (await other.boundingBox())!;
        expect(gone.x + gone.width < 0 || gone.x > width).toBe(true);
      }
      await expect(page.locator(".tap")).toBeVisible();
      await snap("ace");
      await card.click();
      await page.waitForTimeout(330);
      await snap("flip");
      await expect(page.getByText("Joker of spades!")).toBeVisible();
      await page.waitForTimeout(900);
      await snap("joker");
      await audit(page);
      await click("Invite your friends");
      await expect(page.getByLabel("Invitation link")).toBeVisible();
      await page.keyboard.press("Escape");
      await click("View my RSVP");
      const going = page.locator(".ticket");
      await expect(going).toContainText("Team Spades");
      await expect(going.locator(".side img")).toBeVisible();
      await expect(going).not.toContainText(/admit|pass/i);
      await page.waitForTimeout(400);
      await snap("card");
      await page.getByText("Hide personal details").click();
      await expect(going).not.toContainText("Neha");
      const down = page.waitForEvent("download");
      await click("Download to share");
      await (await down).saveAs(`test-results/suit-download${width}.png`);
      await page.keyboard.press("Escape");
      const logo = page.getByRole("button", { name: "Account, spades" });
      await logo.click();
      await expect(page.locator(".menu")).toContainText("Neha Singh");
      await snap("menu");
      await audit(page);
      await page.keyboard.press("Escape");
      await expect(page.locator(".menu")).toHaveCount(0);

      // The joystick opens this party's games, and hosting lives in the menu.
      const games = page.getByRole("link", { name: "Party games" });
      await expect(games).toHaveCount(1);
      await expect(page.getByRole("link", { name: "My scenes" })).toHaveCount(
        0,
      );
      await logo.click();
      await expect(
        page.locator(".menu").getByRole("link", { name: "My scenes" }),
      ).toHaveAttribute("href", "/host");
      await page.waitForTimeout(300);
      await snap("joystick");
      await games.click();
      await expect(page).toHaveURL(new RegExp(`/invite/${id}/games$`));
      await expect(page.getByText("You're on Team Spades")).toBeVisible();
      await page.waitForTimeout(300);
      await snap("games");
      await audit(page);
      await page.getByText("Back to the invite").click();
      await expect(page.getByText("View my RSVP")).toBeVisible();

      // Changing an RSVP doesn't deal again, and signing up keeps the suit.
      await page.reload();
      await click("View my RSVP");
      await click("Change RSVP");
      await click("Update RSVP");
      await expect(page.locator(".ticket")).toBeVisible();
      await click("Save details for next time");
      await page.locator("[name=password]").fill("test-only-123456");
      await click("Create account");
      await expect(page.locator(".ticket")).toBeVisible();
      await page.goto("/host");
      await logo.click();
      await click("Log out");
      await page.locator("[name=phone]").waitFor();
      await expect(logo).toHaveCount(0);
    },
  );
test("Hosts can pick a suit, and a failed save can be retried", async ({
  page,
}) => {
  await page.request.post("/api/rsvp?host", {
    data: {
      action: "register",
      name: "Card host",
      phone: "9888000001",
      password: "private-test-only",
    },
  });
  await page.goto("/host");
  await page.getByRole("button", { name: "Account" }).click();
  await page.getByRole("button", { name: "Pick your suit" }).click();
  await page.route("**/api/rsvp?host", (route) => route.abort());
  await page.getByRole("button", { name: "Ace of clubs" }).click();
  await page.waitForTimeout(1200);
  // The keyboard works too.
  await page.locator(".chosen").press("Enter");
  await page.getByRole("button", { name: "Back to my scenes" }).click();
  await expect(page.locator(".deal [role=alert]")).toContainText(
    "Couldn't save",
  );
  await page.unroute("**/api/rsvp?host");
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(
    page.getByRole("button", { name: "Account, clubs" }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Account, clubs" }),
  ).toBeVisible();
});
test("Only guests and hosts can save a real suit", async ({ request }) => {
  const save = async (suit: string) =>
    (
      await request.post("/api/rsvp?host", { data: { action: "suit", suit } })
    ).status();
  expect(await save("hearts")).toBe(401);
  expect(await save("stars")).toBe(400);
  expect(await save("constructor")).toBe(400);
});
for (const width of [390, 1440])
  test("Welcome page " + width, async ({ page, request }) => {
    await page.setViewportSize({ width, height: width === 390 ? 760 : 900 });
    await page.goto("/");
    await expect(page.locator("h1")).toHaveText("Kya scene hai?");
    await page.waitForTimeout(2200);
    await page.screenshot({ path: `test-results/welcome${width}.png` });
    // The page fits the screen, and on phones the last line sits at the bottom.
    expect(
      await page.evaluate(
        () => document.documentElement.scrollHeight - innerHeight,
      ),
    ).toBe(0);
    if (width === 390) {
      const logo = (await page.locator(".logo").boundingBox())!;
      const badge = (await page.locator(".badge").boundingBox())!;
      expect(logo.x).toBeLessThan(30);
      expect(badge.x + badge.width).toBeGreaterThan(width - 30);
      const note = (await page.locator(".welcome small").boundingBox())!;
      expect(760 - note.y - note.height).toBeLessThanOrEqual(24);
    }
    await audit(page);
    await page.getByRole("link", { name: "Host a scene" }).click();
    await expect(page.locator("h1")).toHaveText("Welcome back");
    // The old sample party is gone.
    expect((await request.get("/invite/sample")).status()).toBe(404);
    expect(
      (
        await request.post("/api/rsvp", {
          data: { name: "A", phone: "9002000030", answer: "Going" },
        })
      ).status(),
    ).toBe(404);
  });
