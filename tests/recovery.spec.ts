import { test, expect } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { blank } from "../app/event";
import AxeBuilder from "@axe-core/playwright";

test("one-time workspace recovery preserves the owner's event and revokes the prior session", async ({
  request,
  page,
}, info) => {
  const api = "/api/rsvp?host";
  const phone = "9991000234";
  const password = "new-test-only-password";
  const env = info.config.webServer?.env;
  if (!env?.SCENE_DATA?.includes("/scene-test-"))
    throw Error("Expected an isolated test database");
  const post = async (data: Record<string, string>) =>
    request.post(api, { data });
  expect(
    (
      await post({
        action: "register",
        name: "Test",
        phone,
        password: "original-test-password",
      })
    ).ok(),
  ).toBe(true);
  const created = await request.post(api, {
    data: { manage: "draft", details: { ...blank, title: "Garden lunch" } },
  });
  expect(created.ok()).toBe(true);
  execFileSync(process.execPath, ["scripts/host-code.mjs"], {
    env: { ...process.env, ...env },
  });
  const code = readFileSync(
    env.SCENE_DATA + "/host-recovery.txt",
    "utf8",
  ).trim();
  await page.goto("/host");
  await page.getByText("Forgot password?").click();
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({
      path: "test-results/recovery" + width + ".png",
      fullPage: true,
    });
    expect(
      (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze())
        .violations,
    ).toEqual([]);
  }
  await page.locator("[name=code]").fill(code);
  await page.locator("[name=password]").fill(password);
  await page.locator("[name=confirm]").fill(password);
  await page.getByText("Reset and log in").click();
  await expect(page.locator(".entry")).toContainText("Garden lunch");
  expect((await (await request.get(api)).json()).account).toBeNull();
  expect(
    (
      await post({ action: "recover", code, password, confirm: password })
    ).status(),
  ).toBe(400);
  expect(
    (
      await post({ action: "login", phone, password: "original-test-password" })
    ).status(),
  ).toBe(401);
  expect((await post({ action: "login", phone, password })).ok()).toBe(true);
});
