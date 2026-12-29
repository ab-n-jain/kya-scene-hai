import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { skipToCard } from "./helpers";
for (const width of [390, 1440])
  test("Host and guest " + width, async ({ page, browser, baseURL }) => {
    test.setTimeout(110000);
    const viewport = { width, height: width === 390 ? 844 : 900 };
    await page.setViewportSize(viewport);
    const snap = async (label: string) => {
      await page.evaluate(() => document.fonts.ready);
      await page.mouse.move(0, 0);
      await page.screenshot({
        path: "test-results/" + label + width + ".png",
        fullPage: true,
      });
      expect
        .soft(await page.evaluate(() => document.documentElement.scrollWidth))
        .toBe(width);
      const audit = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
        .analyze();
      expect
        .soft(audit.violations.map((v) => [v.id, v.nodes.map((n) => n.target)]))
        .toEqual([]);
    };
    const click = (name: string) =>
      page.getByRole("button", { name, exact: true }).click({ timeout: 5000 });
    await page.goto("/host");
    await page.locator("form").waitFor();
    await snap("host");
    await click("Create an account");
    await page.locator("[name=name]").fill("Asha Jain");
    await page
      .locator("[name=phone]")
      .fill(width === 390 ? "9870000001" : "9870000002");
    await page.locator("[name=password]").fill("my-test-password");
    await click("Create account");
    await page.locator(".empty").waitFor({ timeout: 5000 });
    await snap("empty");
    await click("Create a scene");
    await page.getByLabel("Party name").fill("Dinner at Asha's");
    await page.reload();
    await expect(page.getByLabel("Party name")).toHaveValue("Dinner at Asha's");
    await click("Save draft");
    await expect(page.locator(".summary")).toContainText("Draft");
    const api = "/api/rsvp?host";
    const id = (await (await page.request.get(api)).json()).events[0].id;
    const guest = await browser.newPage({ baseURL, viewport });
    const url = "/invite/" + id;
    expect((await guest.request.get(url)).status()).toEqual(404);
    expect(
      (
        await guest.request.post(api, { data: { manage: "delete", id } })
      ).status(),
    ).toBe(401);
    await click("Edit scene");
    await page.getByLabel("Starts (IST)").fill("2030-08-24T20:00");
    const endSwitch = page.getByRole("switch", { name: "Add end time" });
    const end = page.getByLabel("Ends (IST)");
    await expect(end).toHaveCount(0);
    await endSwitch.click();
    await end.fill("2030-08-24T23:00");
    await endSwitch.click();
    await expect(end).toHaveCount(0);
    await endSwitch.click();
    await expect(end).toHaveValue("");
    if (width === 1440) await end.fill("2030-08-24T23:00");
    else await endSwitch.click();
    const pin = "https://maps.app.goo.gl/ExamplePin";
    await page.getByLabel("Google Maps link").fill(pin);
    await page.getByLabel("Venue or address").fill("Garden Terrace");
    await page.getByLabel("City", { exact: true }).fill("Mumbai");
    await page
      .getByLabel("Note to guests")
      .fill("Come hungry. I'm making my mum's biryani.");
    await page.getByLabel("Capacity").fill("2");
    await snap("editor");
    await click("Next");
    await page.getByRole("switch", { name: "Card teams" }).click();
    await page.screenshot({
      path: `test-results/teams-switch${width}.png`,
      fullPage: true,
    });
    await click("Publish invite");
    await expect(page.getByText("Copy link")).toBeVisible();
    await guest.goto(url);
    await expect(guest.locator("h1")).toHaveText("Dinner at Asha's");
    await guest.getByText("RSVP now").click();
    await guest.locator("[name=name]").fill("Neha Singh");
    await guest.locator("[name=phone]").fill("9002000001");
    await expect(guest.getByLabel("Get directions")).toHaveAttribute(
      "href",
      pin,
    );
    await guest.getByText("Confirm RSVP").click();
    await skipToCard(guest);
    await expect(guest.locator(".ticket")).toContainText("Dinner at Asha's");
    await guest.getByText("Invite a friend").click();
    const link = await guest.getByLabel("Invitation link").inputValue();
    expect(link).toBe(baseURL + url);
    const friend = await browser.newPage({ baseURL, viewport });
    await friend.goto(link);
    await friend.getByText("RSVP now").click();
    await friend.locator("[name=name]").fill("Dev Kapoor");
    await friend.locator("[name=phone]").fill("9002000002");
    await friend.getByLabel("Invited by").fill("Neha Singh");
    await friend.getByText("Confirm RSVP").click();
    await skipToCard(friend);
    await expect(friend.locator(".ticket")).toContainText("I'M GOING");
    await friend.close();
    await click("Refresh");
    await expect(page.locator(".guest")).toHaveCount(2);
    await expect(
      page.locator(".guest").filter({ hasText: "Dev Kapoor" }),
    ).toContainText("Invited by Neha Singh");
    // Each guest's suit is saved with their RSVP and shown to the host.
    expect(
      (
        await guest.request.post("/api/rsvp?event=" + id, {
          data: { action: "suit", suit: "clubs" },
        })
      ).ok(),
    ).toBe(true);
    await click("Refresh");
    await expect(
      page.locator(".guest").filter({ hasText: /^Neha Singh/ }),
    ).toContainText("Clubs");
    await expect(page.getByRole("group", { name: "Teams" })).toContainText(
      "Clubs 1",
    );
    await snap("manage");
    await click("My scenes");
    await snap("dashboard");
    expect(
      (
        await page.request.post("/api/rsvp?event=" + id, {
          data: {
            name: "Test",
            phone: width === 390 ? "9870000001" : "9870000002",
            answer: "Going",
          },
        })
      ).status(),
    ).toBe(409);
    const other = await browser.newContext({ baseURL });
    await other.request.post(api, {
      data: {
        action: "register",
        phone: width === 390 ? "9100200000" : "9100200001",
        name: "Another host",
        password: "other-test-123",
      },
    });
    expect((await (await other.request.get(api)).json()).events).toEqual([]);
    expect(
      (
        await other.request.post(api, { data: { manage: "cancel", id } })
      ).status(),
    ).toBe(400);
    await other.close();
    await page.locator(".entry").click();
    page.on("dialog", (dialog) => dialog.accept());
    await click("Cancel party");
    await expect(page.locator(".entry")).toContainText("Cancelled");
    await guest.reload();
    await expect(guest.locator("h1")).toContainText("cancelled");
    await guest.close();
    await page.locator(".entry").click();
    await click("Delete scene");
    await expect(page.locator(".empty")).toBeVisible();
  });
