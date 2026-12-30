import { test, expect, APIRequestContext } from "@playwright/test";
import { newParty } from "./helpers";
import { openSuits } from "../app/suits";
import { blank } from "../app/event";
const all = ["hearts", "spades", "diamonds", "clubs"];
let phone = 9700000000;
const url = (party: string) => "/api/rsvp?event=" + party;
const reply = async (
  guest: APIRequestContext,
  party: string,
  number: number,
  answer = "Going",
) => {
  const result = await guest.post(url(party), {
    data: { name: "Guest", phone: String(number), answer },
  });
  expect(result.ok()).toBe(true);
  return result.json();
};
const pick = (guest: APIRequestContext, party: string, suit: string) =>
  guest.post(url(party), { data: { action: "suit", suit } });
test("a suit closes when it is 2 ahead of the smallest team", () => {
  expect(openSuits({})).toEqual(all);
  expect(openSuits({ hearts: 1 })).toEqual(all);
  expect(openSuits({ hearts: 3, clubs: 1 })).toEqual([
    "spades",
    "diamonds",
    "clubs",
  ]);
  expect(openSuits({ hearts: 2, spades: 2, diamonds: 2 })).toEqual(["clubs"]);
  expect(openSuits({ hearts: 3, spades: 2, diamonds: 1, clubs: 1 })).toEqual([
    "spades",
    "diamonds",
    "clubs",
  ]);
});
test("simultaneous picks keep teams balanced", async ({
  playwright,
  baseURL,
}) => {
  const party = await newParty(playwright, baseURL);
  const guests = await Promise.all(
    Array.from({ length: 10 }, () =>
      playwright.request.newContext({ baseURL }),
    ),
  );
  for (const guest of guests)
    expect((await reply(guest, party, ++phone)).teams).toEqual(all);
  const results = await Promise.all(
    guests.map((guest) => pick(guest, party, "hearts")),
  );
  expect(results.filter((r) => r.ok())).toHaveLength(2);
  const refused = results.filter((r) => r.status() === 409);
  expect(refused).toHaveLength(8);
  expect((await refused[0].json()).teams).toEqual([
    "spades",
    "diamonds",
    "clubs",
  ]);
  // Everyone else picks the first suit offered, and teams end up even.
  const counts: Record<string, number> = { hearts: 2 };
  for (const [i, guest] of guests.entries()) {
    if (results[i].ok()) continue;
    const { teams } = await (await guest.get(url(party))).json();
    expect((await pick(guest, party, teams[0])).ok()).toBe(true);
    counts[teams[0]] = (counts[teams[0]] || 0) + 1;
  }
  const sizes = all.map((suit) => counts[suit] || 0);
  expect(Math.max(...sizes) - Math.min(...sizes)).toBeLessThanOrEqual(2);
  await Promise.all(guests.map((guest) => guest.dispose()));
});
test("teams belong to one party and follow who is going", async ({
  playwright,
  baseURL,
}) => {
  const [first, second] = [
    await newParty(playwright, baseURL),
    await newParty(playwright, baseURL),
  ];
  const guest = () => playwright.request.newContext({ baseURL });
  const [asha, dev, neha, ravi] = await Promise.all([
    guest(),
    guest(),
    guest(),
    guest(),
  ]);
  const ashaPhone = ++phone;
  // Maybe guests can't join a team.
  expect((await reply(asha, first, ashaPhone, "Maybe")).teams).toBeNull();
  expect((await pick(asha, first, "hearts")).status()).toBe(401);
  await reply(asha, first, ashaPhone);
  expect((await pick(asha, first, "hearts")).ok()).toBe(true);
  // Repeating the same pick is fine, but nobody can switch teams.
  expect((await pick(asha, first, "hearts")).ok()).toBe(true);
  expect((await pick(asha, first, "clubs")).status()).toBe(409);
  // Her suit carries over to another party while that team is open there.
  const carried = await reply(asha, second, ashaPhone);
  expect(carried.reply.suit).toBe("hearts");
  expect(carried.teams).toBeNull();
  const devPhone = ++phone;
  await reply(dev, first, devPhone);
  expect((await pick(dev, first, "hearts")).ok()).toBe(true);
  // Leaving frees the spot, and someone else can take it.
  await reply(asha, first, ashaPhone, "Can't make it");
  await reply(neha, first, ++phone);
  expect((await pick(neha, first, "hearts")).ok()).toBe(true);
  // Hearts is now full, so coming back means picking again.
  const back = await reply(asha, first, ashaPhone);
  expect(back.reply.suit).toBe("");
  expect(back.teams).not.toContain("hearts");
  expect((await pick(asha, first, "spades")).ok()).toBe(true);
  // The other party is unchanged.
  expect((await (await asha.get(url(second))).json()).reply.suit).toBe(
    "hearts",
  );
  // A suit that is full at the next party isn't carried over.
  await reply(ravi, second, ++phone);
  expect((await pick(ravi, second, "hearts")).ok()).toBe(true);
  const late = await reply(dev, second, devPhone);
  expect(late.reply.suit).toBe("");
  expect(late.teams).toEqual(["spades", "diamonds", "clubs"]);
  for (const g of [asha, dev, neha, ravi]) await g.dispose();
});
test("closed suits leave the deck, even mid-pick", async ({
  page,
  playwright,
  baseURL,
}) => {
  await page.setViewportSize({ width: 390, height: 760 });
  const party = await newParty(playwright, baseURL);
  const join = async (suit: string) => {
    const guest = await playwright.request.newContext({ baseURL });
    await reply(guest, party, ++phone);
    expect((await pick(guest, party, suit)).ok()).toBe(true);
    await guest.dispose();
  };
  await join("hearts");
  await join("hearts");
  await join("clubs");
  await page.goto("/invite/" + party);
  await page.getByText("RSVP now").click();
  await page.locator("[name=name]").fill("Late guest");
  await page.locator("[name=phone]").fill(String(++phone));
  await page.getByText("Confirm RSVP").click();
  const ace = (suit: string) =>
    page.getByRole("button", { name: "Ace of " + suit });
  await expect(ace("clubs")).toBeEnabled();
  await expect(ace("hearts")).toHaveCount(0);
  await page.waitForTimeout(1300);
  await page.screenshot({ path: "test-results/teams-three390.png" });
  // Clubs fills up while this guest is still choosing.
  await join("clubs");
  await ace("clubs").click();
  await expect(page.locator(".deal [role=alert]")).toContainText("filled up");
  await expect(ace("clubs")).toHaveCount(0);
  await expect(ace("diamonds")).toBeEnabled();
  await page.waitForTimeout(1200);
  await ace("diamonds").click();
  await page.waitForTimeout(1200);
  await page.locator(".chosen").click();
  await expect(page.getByText("You're on team diamonds.")).toBeVisible();
  await page.getByText("Invite your friends").click();
  await expect(
    page.getByRole("button", { name: "Account, diamonds" }),
  ).toBeAttached();
});
test("cards only play when the host switches teams on", async ({
  page,
  playwright,
  baseURL,
}) => {
  const host = "/api/rsvp?host";
  await page.request.post(host, {
    data: {
      action: "register",
      name: "Asha",
      phone: String(++phone),
      password: "private-test-only",
    },
  });
  const save = async (details: object, id = "") => {
    const result = await page.request.post(host, {
      data: { manage: "publish", id, details },
    });
    expect(result.ok()).toBe(true);
    return (await result.json()).events[0];
  };
  // Parties saved without the switch, like older ones, have it off.
  const { teams: _, ...old } = blank;
  const scene = await save({
    ...old,
    title: "Quiet dinner",
    host: "Asha",
    venue: "Home",
    city: "Pune",
    when: "2030-08-24T20:00",
  });
  expect(scene.teams).toBe(false);
  const context = await playwright.request.newContext({ baseURL });
  const number = ++phone;
  const first = await reply(context, scene.id, number);
  expect(first.teams).toBeNull();
  expect((await pick(context, scene.id, "hearts")).status()).toBe(409);

  // In the browser, a guest goes straight to their card.
  const guest = await page.context().browser()!.newPage({ baseURL });
  await guest.goto("/invite/" + scene.id);
  await guest.getByText("RSVP now").click();
  await guest.locator("[name=name]").fill("Neha");
  await guest.locator("[name=phone]").fill(String(++phone));
  await guest.getByText("Confirm RSVP").click();
  await expect(guest.locator(".ticket")).toBeVisible();
  await expect(guest.locator(".ticket")).not.toContainText("Team");
  await expect(guest.locator(".deal")).toHaveCount(0);

  // The host switches it on in the editor.
  await page.goto("/host");
  await page.getByRole("button", { name: "Manage party" }).click();
  await expect(page.getByRole("group", { name: "Teams" })).toHaveCount(0);
  const flip = async () => {
    await page.getByRole("button", { name: "Edit scene" }).click();
    await page.getByRole("button", { name: "Next" }).click();
    await page.getByRole("switch", { name: "Card teams" }).click();
    await page.getByRole("button", { name: "Save changes" }).click();
    await expect(page.locator(".summary")).toBeVisible();
  };
  await flip();
  await expect(page.getByRole("group", { name: "Teams" })).toBeVisible();
  expect((await pick(context, scene.id, "hearts")).ok()).toBe(true);
  // Guests who had already said they're going can pick from the menu.
  await guest.reload();
  await guest.getByRole("button", { name: "Account" }).click();
  await guest.getByRole("button", { name: "Pick your suit" }).click();
  await expect(
    guest.getByRole("button", { name: "Ace of hearts" }),
  ).toBeEnabled();

  // Switched off mid-pick, the guest can still leave the cards.
  await flip();
  await expect(page.getByRole("group", { name: "Teams" })).toHaveCount(0);
  await guest.waitForTimeout(1300);
  await guest.getByRole("button", { name: "Ace of clubs" }).click();
  await guest.waitForTimeout(1200);
  await guest.locator(".chosen").click();
  await guest.getByRole("button", { name: "Invite your friends" }).click();
  await expect(guest.locator(".deal [role=alert]")).toContainText(
    "isn't using card teams",
  );
  await guest.getByRole("button", { name: "Skip for now" }).click();
  await expect(guest.getByLabel("Invitation link")).toBeVisible();

  // Picks survive being switched off, including through an RSVP update.
  await reply(context, scene.id, number);
  await flip();
  await expect(page.getByRole("group", { name: "Teams" })).toContainText(
    "Hearts 1",
  );
  await guest.close();
  await context.dispose();
});
