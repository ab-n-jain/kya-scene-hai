import { test, expect, APIRequestContext } from "@playwright/test";
import { Client } from "pg";
import { blank } from "../app/event";
// People who arrive after the game has started.
test("latecomers are dealt in until gameplay ends", async ({
  browser,
  playwright,
  baseURL,
}) => {
  test.setTimeout(90000);
  const db = new Client(process.env.SCENE_TEST_URL);
  await db.connect();
  let phone = 9500000000;
  const make = () => playwright.request.newContext({ baseURL });
  const host = await make();
  await host.post("/api/rsvp?host", {
    data: {
      action: "register",
      name: "Riya Kapoor",
      phone: String(++phone),
      password: "private-test-only",
    },
  });
  const made = await host.post("/api/rsvp?host", {
    data: {
      manage: "publish",
      details: {
        ...blank,
        title: "Late Party",
        host: "Riya Kapoor",
        venue: "The Loft",
        city: "Bengaluru",
        when: "2030-12-31T19:30",
        undercover: true,
      },
    },
  });
  const party = (await made.json()).events[0].id;
  const url = "/api/rsvp/undercover?event=" + party;
  const post = (who: APIRequestContext, data: object) =>
    who.post(url, { data });
  const run = async (data: object) => {
    const r = await host.post(url + "&host", { data });
    expect(r.ok(), await r.text()).toBe(true);
    return r.json();
  };
  const view = async (who: APIRequestContext) => (await who.get(url)).json();
  const arrive = async (name: string) => {
    const who = await make();
    await who.post("/api/rsvp?event=" + party, {
      data: { name, phone: String(++phone), answer: "Going" },
    });
    return who;
  };
  const wait = (ms: number) =>
    Promise.all([
      db.query(
        "UPDATE undercover_games SET started=started-$1,opening_ends=opening_ends-$1,selection_ends=selection_ends-$1",
        [ms],
      ),
      db.query("UPDATE undercover_players SET late=late-$1", [ms]),
      db.query("UPDATE undercover_activity SET publish=publish-$1", [ms]),
    ]);
  const guests = [];
  for (let i = 0; i < 5; i++) {
    guests.push(await arrive("Early " + i));
    await post(guests[i], { action: "join" });
  }
  const out = guests.pop()!;
  const people = (await run({ action: "unannounce", id: 0 })).people;
  const find = (name: string) => people.find((p) => p.name === name).guest;
  await run({ action: "include", guest: find("Early 4"), on: false });
  await run({ action: "start" });
  // Being left out still holds after the start.
  expect((await post(out, { action: "join" })).status()).toBe(409);

  // Joining during the opening doesn't change the animation.
  const first = await arrive("During Opening");
  const opening = await (await post(first, { action: "join" })).json();
  expect([opening.phase, opening.playing, opening.players]).toEqual([
    "OPENING",
    true,
    4,
  ]);
  expect(opening.me).toBeNull();
  const tv = async () => (await host.get(url + "&host")).json();
  expect((await tv()).names).toHaveLength(4);
  await wait(12 * 60000);
  expect((await tv()).players).toBe(5);
  // Their own 10 minutes ran out too, so their mission is final.
  expect((await view(first)).me.accepted).toBe(true);

  // Someone who arrives mid-game, on a phone.
  const page = await browser.newPage({ viewport: { width: 390, height: 780 } });
  const late = page.request;
  await page.goto("/invite/" + party);
  await late.post("/api/rsvp?event=" + party, {
    data: { name: "Fashionably Late", phone: String(++phone), answer: "Going" },
  });
  await page.goto(`/invite/${party}/games`);
  await expect(page.getByText("The game is on.")).toBeVisible();
  await page.screenshot({ path: "test-results/uc-late-1.png" });
  await page.getByRole("button", { name: /Watch how to play/ }).click();
  await page.getByRole("button", { name: "Close video" }).click();
  await page.getByRole("button", { name: "Join game" }).click();
  await expect(page.getByText("Time to choose")).toBeVisible();
  const before = (await view(late)).me;
  expect(before.accepted).toBe(false);
  expect(before.chooseBy).toBeGreaterThan(Date.now() + 9 * 60000);
  // Joining twice changes nothing.
  await post(late, { action: "join" });
  expect((await view(late)).me.mission.id).toBe(before.mission.id);
  // Until they choose, they can't guess and nobody can accuse them.
  expect((await view(late)).directory).toBeNull();
  expect((await late.get(url + "&suspects")).status()).toBe(409);
  const suspects = async () =>
    (await (await guests[0].get(url + "&suspects")).json()).suspects.map(
      (s) => s.name,
    );
  expect(await suspects()).not.toContain("Fashionably Late");
  const target = { action: "guess", target: before.id, mission: 1 };
  const other = { ...target, mission: 2 };
  const own = (await view(guests[0])).me.mission.id;
  const accuse = own === 1 ? other : target;
  expect((await post(guests[0], accuse)).status()).toBe(400);
  expect((await post(late, { action: "claim" })).status()).toBe(409);
  await page.getByRole("button", { name: "Reveal your card" }).click();
  await page.getByRole("button", { name: /Change mission/ }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Show me another" })
    .click();
  await page.getByRole("radio").last().check();
  await page.waitForTimeout(900);
  await page.screenshot({ path: "test-results/uc-late-2.png" });
  await page.getByRole("button", { name: "Accept this mission" }).click();
  await expect(page.getByRole("button", { name: "Guesses" })).toBeVisible();
  expect((await view(late)).me.mission.id).not.toBe(before.mission.id);
  expect((await post(late, { action: "swap" })).status()).toBe(409);
  expect(await suspects()).toContain("Fashionably Late");
  expect((await post(guests[0], accuse)).ok()).toBe(true);
  await page.close();

  // The host adds someone, and hears about a shared name.
  const twin = await arrive("Early 1");
  const desk = await browser.newPage({ viewport: { width: 390, height: 780 } });
  await desk.context().addCookies((await host.storageState()).cookies);
  await desk.goto("/host/undercover/" + party);
  await desk.getByRole("button", { name: "Host controls" }).click();
  await desk.getByRole("button", { name: "Open controls" }).click();
  await desk.getByRole("button", { name: "Add Early 1 to the game" }).click();
  await expect(desk.getByText(/More than one player is called/)).toBeVisible();
  await desk
    .getByRole("button", { name: "Add Early 4 to the game" })
    .scrollIntoViewIfNeeded();
  await expect(
    desk.getByRole("link", { name: "WhatsApp Fashionably Late" }),
  ).toHaveAttribute("href", /^https:\/\/wa\.me\/9195\d{8}$/);
  await desk.screenshot({ path: "test-results/uc-late-3.png" });
  await desk.close();
  expect((await view(twin)).me.rank).toBeTruthy();

  // The ticker mentions arrivals without giving away their card.
  await wait(120000);
  const { rows: news } = await db.query(
    "SELECT kind,suit FROM undercover_activity WHERE kind IN ('joined','accepted','changed')",
  );
  expect(news).toEqual(Array(3).fill({ kind: "joined", suit: null }));

  // Two people can't be dealt the same card or mission, even at once.
  const crowd = [];
  for (let i = 0; i < 31; i++) crowd.push(await arrive("Crowd " + i));
  const joined = await Promise.all(
    crowd.map((g) => post(g, { action: "join" })),
  );
  // 7 were in, and there are 37 missions.
  expect(joined.filter((r) => r.ok())).toHaveLength(30);
  expect(await joined.find((r) => !r.ok())!.text()).toContain(
    "Every mission is taken",
  );
  const { rows } = await db.query(
    "SELECT suit,rank,mission FROM undercover_players WHERE rank IS NOT NULL",
  );
  expect(new Set(rows.map((r) => r.mission)).size).toBe(37);
  expect(new Set(rows.map((r) => r.suit + r.rank)).size).toBe(37);
  // Nobody picked a suit, so the teams stay even.
  const sizes = ["hearts", "spades", "diamonds", "clubs"].map(
    (s) => rows.filter((r) => r.suit === s).length,
  );
  expect(Math.max(...sizes) - Math.min(...sizes)).toBeLessThanOrEqual(1);

  await run({ action: "close" });
  const missed = await post(await arrive("Too Late"), { action: "join" });
  expect(await missed.text()).toContain("Gameplay has ended");
  const end = await run({ action: "finalise" });
  expect(end.reveal.of).toBeGreaterThan(10);
  await db.end();
});

// The host decides when to begin, even with a single guest in the lobby.
test("the lobby shows a count, and the host starts at any time", async ({
  browser,
  playwright,
  baseURL,
}) => {
  test.setTimeout(90000);
  const db = new Client(process.env.SCENE_TEST_URL);
  await db.connect();
  const desk = await browser.newPage({ viewport: { width: 390, height: 780 } });
  await desk.goto("/");
  await desk.request.post("/api/rsvp?host", {
    data: {
      action: "register",
      name: "Lobby Host",
      phone: "9550000001",
      password: "private-test-only",
    },
  });
  const made = await desk.request.post("/api/rsvp?host", {
    data: {
      manage: "publish",
      details: {
        ...blank,
        title: "Early Start",
        host: "Lobby Host",
        venue: "The Loft",
        city: "Bengaluru",
        when: "2030-12-31T19:30",
        undercover: true,
      },
    },
  });
  const party = (await made.json()).events[0].id;
  const url = "/api/rsvp/undercover?event=" + party;
  const host = async (data: object) => {
    const r = await desk.request.post(url + "&host", { data });
    expect(r.ok(), await r.text()).toBe(true);
    return r.json();
  };
  await desk.goto("/host/undercover/" + party);
  await expect(desk.locator(".figures")).toHaveText("0agents ready");
  await expect(desk.getByRole("button", { name: "Start game" })).toHaveCount(0);

  // One guest joins on a phone and waits in the lobby.
  const phone = await browser.newPage({
    viewport: { width: 390, height: 780 },
  });
  await phone.goto("/invite/" + party);
  await phone.request.post("/api/rsvp?event=" + party, {
    data: { name: "Asha Lobby", phone: "9550000002", answer: "Going" },
  });
  await phone.goto(`/invite/${party}/games`);
  await phone.getByRole("button", { name: "Join game" }).click();
  await expect(phone.getByText("1 agent ready")).toBeVisible();
  await expect(desk.locator(".figures")).toHaveText("1agent ready");
  // Two people with one name are pointed out, but don't hold up the start.
  const twins = [];
  for (const n of [3, 4]) {
    const who = await playwright.request.newContext({ baseURL });
    twins.push(who);
    await who.post("/api/rsvp?event=" + party, {
      data: { name: "Dev Lobby", phone: "955000000" + n, answer: "Going" },
    });
    await who.post(url, { data: { action: "join" } });
  }
  await expect(phone.getByText("3 agents ready")).toBeVisible();
  await expect(desk.locator(".figures")).toHaveText("3agents ready");
  // Neither the page nor its data names anyone.
  const seen = await (await phone.request.get(url)).text();
  for (const name of ["Asha Lobby", "Dev Lobby", "Lobby Host"]) {
    expect(seen).not.toContain(name);
    await expect(phone.getByText(name)).toHaveCount(0);
    await expect(desk.getByText(name)).toHaveCount(0);
  }
  const state = await (await desk.request.get(url + "&host")).json();
  expect([state.problems.length, state.sharedNames.length]).toEqual([0, 1]);
  await phone.screenshot({ path: "test-results/uc-lobby-guest.png" });
  // The how-to-play video: small for phones, large for the TV.
  await phone.getByRole("button", { name: /Watch how to play/ }).click();
  await phone.getByRole("button", { name: "Close video" }).click();
  await phone.getByRole("button", { name: "Rules" }).click();
  await phone.screenshot({ path: "test-results/uc-rules.png" });
  await phone
    .getByRole("dialog")
    .getByRole("button", { name: /Watch how to play/ })
    .click();
  await desk.getByRole("button", { name: "How to play" }).click();
  for (const [p, size] of [
    [phone, 720],
    [desk, 1080],
  ] as const) {
    const film = p.getByRole("dialog", { name: "How to play video" });
    await expect(film.locator("video")).toHaveAttribute("src", /how-to-play/);
    const src = await film.locator("video").getAttribute("src");
    expect(src).toContain(`-${size}.mp4`);
    // Phones only play videos they can ask for in parts.
    const part = await p.request.get(src!, {
      headers: { Range: "bytes=0-99" },
    });
    expect(part.status()).toBe(206);
    expect(part.headers()["content-type"]).toBe("video/mp4");
    expect(part.headers()["cache-control"]).toContain("immutable");
    await film.getByRole("button", { name: "Close video" }).click();
    await expect(film).toHaveCount(0);
  }
  // Closing it goes back to the rules.
  await expect(phone.getByText("Trust no one.")).toBeVisible();
  await desk.screenshot({ path: "test-results/uc-lobby-host.png" });
  await desk.getByRole("button", { name: "Host controls" }).click();
  await desk.getByRole("button", { name: "Open controls" }).click();
  await expect(desk.getByText("3agents ready")).toBeVisible();
  await desk.screenshot({ path: "test-results/uc-lobby-controls.png" });
  await desk.getByRole("button", { name: "Start game" }).click();
  await desk
    .getByRole("dialog")
    .getByRole("button", { name: "Start game" })
    .click();
  // The guest's phone moves on by itself, from the opening to the mission.
  await expect(phone.locator(".opening")).toBeVisible();
  await host({ action: "skip-opening" });
  await expect(phone.getByText("Your identity awaits.")).toBeVisible();
  await expect(phone.getByText("Time to choose")).toBeVisible();

  // A game with an empty team still reaches the end.
  await host({ action: "close" });
  await host({ action: "finalise" });
  const { rows } = await db.query(
    "SELECT results FROM undercover_games WHERE party=$1",
    [party],
  );
  const { steps } = rows[0].results;
  for (let i = 0; i < steps.length; i++) {
    const { reveal } = await (await desk.request.get(url + "&host")).json();
    // The phone asks for news every 5 seconds until the reveal starts.
    await expect(phone.locator(`[data-step="${reveal.version}"]`)).toBeVisible({
      timeout: 12000,
    });
    if (steps[i].kind === "finalists") {
      await expect(phone.getByText("Three teams.")).toBeVisible();
      await expect(phone.locator(".finalists .pip")).toHaveCount(3);
    }
    await host({ action: "reveal", move: "next", version: reveal.version });
  }
  await expect(phone.getByText("Your night as an agent")).toBeVisible();
  await Promise.all(twins.map((t) => t.dispose()));
  await desk.close();
  await phone.close();
  await db.end();
});
