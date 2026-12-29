import { test, expect } from "@playwright/test";
import { newParty } from "./helpers";
test("Account first, prefill and protect replies", async ({
  request,
  playwright,
  baseURL,
}) => {
  const api = "/api/rsvp?event=" + (await newParty(playwright, baseURL));
  const data = {
    name: "Test host",
    phone: "9111111111",
    password: "sample-password",
  };
  const post = async (action: string) =>
    request.post(api, { data: { ...data, action } });
  const registration = await post("register");
  expect(registration.ok()).toBeTruthy();
  expect((await registration.json()).account.name).toBe(data.name);
  const attempt = await request.post(api, {
    data: { ...data, answer: "Going", extra: true },
  });
  expect(attempt.status()).toBe(400);
  const r = await request.post(api, {
    data: { ...data, answer: "Going", invitedBy: "Tara" },
  });
  expect((await r.json()).reply.invitedBy).toBe("Tara");
  const other = await playwright.request.newContext({ baseURL });
  expect(
    (await other.post(api, { data: { ...data, answer: "Going" } })).status(),
  ).toBe(409);
  await post("logout");
  expect((await (await request.get(api)).json()).reply).toBeNull();
  expect(
    (
      await request.post(api, {
        data: { ...data, action: "login", password: "incorrect-password" },
      })
    ).status(),
  ).toBe(401);
  expect((await (await post("login")).json()).reply.extra).toBe(false);
  await other.dispose();
});
