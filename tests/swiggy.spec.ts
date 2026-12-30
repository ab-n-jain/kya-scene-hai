import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { blank, isSwiggyLink } from "../app/event";
const api = "/api/rsvp?host";
test("only secure Swiggy links are accepted", () => {
  for (const url of [
    "https://www.swiggy.com/share/address/abc",
    "https://swiggy.com/a",
    "https://swiggy.onelink.me/abc/def",
  ])
    expect(isSwiggyLink(url)).toBe(true);
  for (const url of [
    "http://swiggy.com/a",
    "https://swiggy.com.example.org/a",
    "https://notswiggy.com/a",
    "https://other.onelink.me/a",
    "https://swiggy.com@example.org/a",
    "javascript:alert(1)",
  ])
    expect(isSwiggyLink(url)).toBe(false);
});
for (const width of [390, 1440])
  test(
    "Host shares a Swiggy address with guests " + width,
    async ({ page, browser, baseURL }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.request.post(api, {
        data: {
          action: "register",
          name: "Food host",
          phone: width === 390 ? "9666000001" : "9666000002",
          password: "private-test-only",
        },
      });
      const details = {
        ...blank,
        title: "Potluck",
        host: "Food host",
        venue: "Garden Terrace",
        city: "Mumbai",
        when: "2030-08-24T20:00",
        message: "Order something to share.",
      };
      const save = (extra: object) =>
        page.request.post(api, {
          data: { manage: "publish", details: { ...details, ...extra } },
        });
      expect((await save({ swiggyUrl: "https://example.org" })).status()).toBe(
        400,
      );
      const id = (await (await save({})).json()).events[0].id;
      const context = await browser.newContext({
        baseURL,
        viewport: { width, height: 900 },
      });
      const guest = await context.newPage();
      await guest.goto("/invite/" + id);
      const button = guest.getByRole("link", {
        name: "Open address in Swiggy",
      });
      await expect(guest.locator("h1")).toHaveText("Potluck");
      await expect(button).toHaveCount(0);

      await page.goto("/host");
      await page.getByRole("button", { name: "Manage party" }).click();
      await page.getByRole("button", { name: "Edit scene" }).click();
      const field = page.getByLabel("Swiggy address link");
      const link = "https://www.swiggy.com/share/address/abc123";
      // Paste a whole share message, as a phone would copy it.
      await field.evaluate(
        (input, text) => {
          const clipboardData = new DataTransfer();
          clipboardData.setData("text", text);
          input.dispatchEvent(
            new ClipboardEvent("paste", {
              clipboardData,
              bubbles: true,
              cancelable: true,
            }),
          );
        },
        "Here's my address on Swiggy:\n" + link + "\nSee you soon!",
      );
      await expect(field).toHaveValue(link);
      await page.screenshot({
        path: "test-results/swiggy-editor" + width + ".png",
        fullPage: true,
      });
      await page.getByRole("button", { name: "Save changes" }).click();
      await expect(page.locator(".summary")).toBeVisible();
      await guest.reload();
      await expect(button).toHaveAttribute("href", link);
      await expect(guest.getByText("RSVP now")).toBeVisible();
      await guest.screenshot({
        path: "test-results/swiggy-invite" + width + ".png",
        fullPage: true,
      });
      for (const view of [page, guest]) {
        expect(
          await view.evaluate(() => document.documentElement.scrollWidth),
        ).toBe(width);
        expect(
          (
            await new AxeBuilder({ page: view })
              .withTags(["wcag2a", "wcag2aa"])
              .analyze()
          ).violations,
        ).toEqual([]);
      }
      await context.close();
    },
  );
