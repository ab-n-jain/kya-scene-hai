import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { newParty, skipToPass } from "./helpers";
for (const width of [390, 1440]) {
  test("Guest journey " + width, async ({ page, playwright, baseURL }) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await page.goto("/invite/" + (await newParty(playwright, baseURL)));
    const click = (name: string) =>
      page.getByRole("button", { name, exact: true }).click();
    const capture = async (name: string) => {
      await page.waitForTimeout(400);
      await page.screenshot({
        path: "test-results/" + name + width + ".png",
        fullPage: false,
      });
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBe(width);
      const audit = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
        .analyze();
      expect
        .soft(audit.violations.map((v) => [v.id, v.nodes.map((n) => n.target)]))
        .toEqual([]);
    };
    await page.getByText("RSVP now").waitFor();
    await capture("invite");
    await click("RSVP now");
    await capture("form");
    await page.locator("[name=name]").fill("Aditi Shah");
    const phone = page.locator("[name=phone]");
    await phone.fill("12");
    await click("Confirm RSVP");
    await expect(page.locator("dialog [role=alert]")).toContainText("10-digit");
    await phone.fill(width === 390 ? "9000000001" : "9000000002");
    await expect(page.getByText("Copy invite link")).toBeVisible();
    await click("Confirm RSVP");
    await skipToPass(page);
    await page.getByText("Admit 1", { exact: false }).waitFor();
    await capture("pass");
    const down = page.waitForEvent("download");
    await click("Download pass");
    await (await down).saveAs("test-results/download" + width + ".png");
    await page.reload();
    await click("View my pass");
    await click("Save details for next time");
    await capture("register");
    await page.locator("[name=password]").fill("test-only-123456");
    await click("Create account");
    await page.locator(".ticket").waitFor();
    await click("Close");
    await click("Account");
    await click("Log out");
    await click("Account");
    await click("Log in");
    await capture("login");
    await phone.fill(width === 390 ? "9000000001" : "9000000002");
    await page.locator("[name=password]").fill("test-only-123456");
    await page.locator("dialog .primary").click();
    await expect(page.locator(".ticket")).toContainText("Aditi Shah");
    await click("Change RSVP");
    await page.getByText("Can't make it", { exact: true }).click();
    await click("Update RSVP");
    await expect(page.getByRole("dialog")).toContainText("We'll miss you!");
  });
}
