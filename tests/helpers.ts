import { APIRequest, Locator, Page, expect } from "@playwright/test";
import { blank } from "../app/event";
let count = 0;
// Publishes a party from its own host account and returns its ID.
export async function newParty(
  playwright: { request: APIRequest },
  baseURL: string | undefined,
  details = {},
) {
  const host = await playwright.request.newContext({ baseURL });
  const phone = "8" + String(Date.now()).slice(-7) + String(10 + count++);
  await host.post("/api/rsvp?host", {
    data: {
      action: "register",
      name: "Riya Kapoor",
      phone,
      password: "private-test-only",
    },
  });
  const result = await host.post("/api/rsvp?host", {
    data: {
      manage: "publish",
      details: {
        ...blank,
        title: "Saturday Night Social",
        host: "Riya Kapoor",
        venue: "The Loft",
        city: "Mumbai",
        when: "2030-08-24T20:00",
        teams: true,
        ...details,
      },
    },
  });
  expect(result.ok()).toBe(true);
  const id = (await result.json()).events[0].id as string;
  await host.dispose();
  return id;
}
// After a first "Going", skips the cards and opens the going card.
export async function skipToCard(page: Page): Promise<Locator> {
  await page.getByRole("button", { name: "Skip for now" }).click();
  await page.getByRole("button", { name: "Back to my RSVP" }).click();
  const card = page.locator(".ticket");
  await expect(card).toBeVisible();
  return card;
}
