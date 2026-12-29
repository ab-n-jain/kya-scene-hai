import { test, expect } from "@playwright/test";
import { newParty } from "./helpers";
const endpoint = "/api/rsvp?host";
const details = {
  name: "Test host",
  password: "private-test-only",
  action: "register",
};
test("an anonymous RSVP in another browser neither blocks hosting nor grants access to the reply", async ({
  request,
  browser,
  playwright,
  baseURL,
}) => {
  const api = "/api/rsvp?event=" + (await newParty(playwright, baseURL));
  const phone = "9123456100";
  const original = await browser.newContext({ baseURL });
  expect(
    (
      await original.request.post(api, {
        data: { phone, name: "Guest", answer: "Going" },
      })
    ).ok(),
  ).toBe(true);
  const result = await request.post(endpoint, { data: { ...details, phone } });
  expect(result.status()).toBe(200);
  expect((await (await request.get(api)).json()).reply).toBeNull();
  expect((await (await original.request.get(api)).json()).reply.name).toBe(
    "Guest",
  );
  await original.close();
});
test("a different guest phone on this device cannot prevent host signup", async ({
  request,
  playwright,
  baseURL,
}) => {
  const api = "/api/rsvp?event=" + (await newParty(playwright, baseURL));
  await request.post(api, {
    data: { name: "Guest", answer: "Maybe", phone: "9123456200" },
  });
  expect(
    (
      await request.post(endpoint, {
        data: { ...details, phone: "9123456300" },
      })
    ).status(),
  ).toBe(200);
  expect((await (await request.get(api)).json()).reply).toBeNull();
});
test("host can register, reload, log out and log in with a formatted phone number", async ({
  page,
}) => {
  await page.goto("/host");
  await page.getByText("Create an account", { exact: true }).click();
  await page.locator("[name=name]").fill(details.name);
  await page.locator("[name=phone]").fill("+91 91234-56400");
  await page.locator("[name=password]").fill(details.password);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.locator("h1")).toHaveText("My scenes");
  await page.reload();
  await page.getByRole("button", { name: "Account" }).click();
  await page.getByText("Log out").click();
  await page.locator("[name=phone]").fill("91 9123456400");
  await page.locator("[name=password]").fill(details.password);
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page.locator("h1")).toHaveText("My scenes");
});
test("a duplicate account cannot replace the password", async ({
  request,
  playwright,
  baseURL,
}) => {
  const phone = "9551231234";
  const data = { ...details, phone };
  expect((await request.post(endpoint, { data })).ok()).toBeTruthy();
  const fresh = await playwright.request.newContext({ baseURL });
  const duplicate = await fresh.post(endpoint, {
    data: { ...data, password: "different-password" },
  });
  expect(duplicate.status()).toBe(409);
  expect((await duplicate.json()).error).toContain("already exists");
  expect(
    (await fresh.post(endpoint, { data: { ...data, action: "login" } })).ok(),
  ).toBeTruthy();
  await fresh.dispose();
});
