import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { newParty } from "./helpers";
const long =
  "Come hungry. I'm making my mum's biryani and there will be plenty.\n\n" +
  "Bring a song you love and shoes you can dance in. ".repeat(8) +
  "The gate code is on the last line.";
for (const width of [390, 1440])
  test(
    "Long descriptions collapse " + width,
    async ({ page, playwright, baseURL }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(
        "/invite/" + (await newParty(playwright, baseURL, { message: long })),
      );
      const text = page.locator(".description > div");
      const height = async () => (await text.boundingBox())!.height;
      const more = page.getByRole("button", { name: "Read more" });
      await expect(more).toHaveAttribute("aria-expanded", "false");
      const short = await height();
      // Three full lines, not a blank one.
      expect(short).toBeGreaterThan(60);
      await expect(text).toHaveCSS("white-space-collapse", "collapse");
      await page.screenshot({
        path: `test-results/description-short${width}.png`,
        fullPage: true,
      });
      await more.click();
      const less = page.getByRole("button", { name: "Show less" });
      await expect(less).toHaveAttribute("aria-expanded", "true");
      expect(await height()).toBeGreaterThan(short * 1.5);
      await expect(text).toHaveCSS("white-space-collapse", "preserve-breaks");
      await page.screenshot({
        path: `test-results/description-long${width}.png`,
        fullPage: true,
      });
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBe(width);
      expect(
        (
          await new AxeBuilder({ page })
            .withTags(["wcag2a", "wcag2aa"])
            .analyze()
        ).violations.map((v) => [v.id, v.nodes.map((n) => n.target)]),
      ).toEqual([]);
      await less.click();
      expect(await height()).toBe(short);

      // Short descriptions have nothing to open.
      await page.goto(
        "/invite/" + (await newParty(playwright, baseURL, { message: "Hi!" })),
      );
      await expect(page.locator(".description")).toHaveText("Hi!");
      await page.waitForTimeout(300);
      await expect(more).toHaveCount(0);

      // Many short lines still open to their original layout.
      await page.goto(
        "/invite/" +
          (await newParty(playwright, baseURL, { message: "a\nb\nc\nd\ne" })),
      );
      await more.click();
      expect(await height()).toBeGreaterThan(100);
      await page.getByRole("button", { name: "Show less" }).click();
      await expect(more).toBeVisible();
    },
  );
test("The host's preview collapses too", async ({ page }) => {
  await page.request.post("/api/rsvp?host", {
    data: {
      action: "register",
      name: "Wordy host",
      phone: "9666000001",
      password: "private-test-only",
    },
  });
  await page.goto("/host");
  await page.getByText("Create a scene").click();
  const note = page.getByLabel("Note to guests");
  const more = page.getByRole("button", { name: "Read more" });
  await note.fill("Short");
  await expect(page.locator(".description")).toHaveText("Short");
  await expect(more).toHaveCount(0);
  await note.fill(long);
  await more.click();
  await expect(page.getByRole("button", { name: "Show less" })).toBeVisible();
});
