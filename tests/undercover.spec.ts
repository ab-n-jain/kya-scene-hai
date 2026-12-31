import {
  test,
  expect,
  APIRequestContext,
  Browser,
  Page,
} from "@playwright/test";
import { Client } from "pg";
import { blank } from "../app/event";
// A whole party of 25 guests, from the RSVP to the final results.
test.describe.configure({ mode: "serial" });
const names =
  "Aarav Mehta,Diya Shah,Kabir Rao,Ananya Iyer,Rohan Das,Isha Nair,Vivaan Joshi,Meera Pillai,Arjun Sethi,Tara Bose,Neel Kapadia,Sara Khan,Dev Malhotra,Priya Raghunathan-Venkatesh,Aditya Kulkarni,Nisha Gill,Karan Batra,Zoya Ali,Rahul Jain,Simran Kaur,Yash Patil,Leela Menon,Om Prakash,Ritu Verma,Farhan Sheikh".split(
    ",",
  );
let phone = 9300000000;
let party = "";
let host: APIRequestContext;
let db: Client;
const guests: APIRequestContext[] = [];
const game = (extra = "") => `/api/rsvp/undercover?event=${party}${extra}`;
const post = (who: APIRequestContext, data: object, extra = "") =>
  who.post(game(extra), { data });
const run = async (data: object) => {
  const r = await post(host, data, "&host");
  expect(r.ok(), await r.text()).toBe(true);
  return r.json();
};
const view = async (who: APIRequestContext, extra = "") =>
  (await who.get(game(extra))).json();
const shot = (page: Page, name: string) =>
  page.screenshot({ path: `test-results/uc-${name}.png` });
// The host's own page, on a phone, a TV or a phone held sideways.
async function hostPage(browser: Browser, width: number, height: number) {
  const page = await browser.newPage({ viewport: { width, height } });
  await page.context().addCookies((await host.storageState()).cookies);
  await page.goto("/host/undercover/" + party);
  await expect(page.getByRole("toolbar", { name: "Host" })).toBeVisible();
  return page;
}
async function openControls(page: Page) {
  await page.getByRole("button", { name: "Host controls" }).click();
  await page.getByRole("button", { name: "Open controls" }).click();
}
// Moves every clock in the game back, as if that much time had passed.
const wait = (ms: number) =>
  Promise.all([
    db.query(
      "UPDATE undercover_games SET started=started-$1,opening_ends=opening_ends-$1,selection_ends=selection_ends-$1,ends=ends-$1",
      [ms],
    ),
    db.query("UPDATE undercover_activity SET publish=publish-$1", [ms]),
  ]);
test.beforeAll(async ({ playwright, baseURL }) => {
  db = new Client(process.env.SCENE_TEST_URL);
  await db.connect();
  const make = () => playwright.request.newContext({ baseURL });
  host = await make();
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
        title: "NYE '27 | One Last Party",
        host: "Riya Kapoor",
        venue: "The Loft",
        city: "Bengaluru",
        when: "2030-12-31T19:30",
        undercover: true,
      },
    },
  });
  const event = (await made.json()).events[0];
  party = event.id;
  // The game needs card teams, so it brings them along.
  expect(event.teams).toBe(true);
  for (let i = 0; i < 25; i++) guests.push(await make());
});
test.afterAll(async () => {
  await db.end();
  await Promise.all([host, ...guests].map((g) => g.dispose()));
});
test("guests RSVP, are told to keep quiet, and join", async ({ browser }) => {
  // The first guest does it on a phone.
  const page = await browser.newPage({ viewport: { width: 390, height: 780 } });
  await page.goto("/invite/" + party);
  await page.getByText("RSVP now").click();
  await page.locator("[name=name]").fill("Batman");
  await page.locator("[name=phone]").fill(String(++phone));
  await page.getByText("Confirm RSVP").click();
  await expect(
    page.getByRole("heading", { name: "Keep this secret" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: /Ace of/ }).first(),
  ).toBeDisabled();
  await page.waitForTimeout(900);
  await shot(page, "01-secret");
  await page.getByRole("button", { name: "My lips are sealed" }).click();
  await page.waitForTimeout(1300);
  await page.getByRole("button", { name: "Ace of hearts" }).click();
  await page.waitForTimeout(1200);
  await page.locator(".chosen").click();
  await expect(page.getByText("Keep it to yourself.")).toBeVisible();
  await page.getByText("Invite your friends").click();
  await page.getByRole("button", { name: "Back to my RSVP" }).click();
  await expect(page.locator(".ticket")).not.toContainText("Team");
  await expect(
    page.getByRole("button", { name: "Account", exact: true }),
  ).toBeAttached();
  await page.getByRole("button", { name: "Close" }).click();
  await page.getByRole("link", { name: "Party games" }).click();
  await page.getByRole("button", { name: "Join game" }).click();
  await expect(page.getByText("You're in.")).toBeVisible();
  await shot(page, "02-lobby");
  await page.getByRole("link", { name: "Set a password" }).click();
  await expect(
    page.getByRole("heading", { name: "Create an account" }),
  ).toBeVisible();
  guests[0] = page.request;
  // Everyone else. The last three never picked a suit.
  for (let i = 1; i < 25; i++) {
    const made = await guests[i].post("/api/rsvp?event=" + party, {
      data: { name: names[i], phone: String(++phone), answer: "Going" },
    });
    const { teams } = await made.json();
    if (i < 22)
      await guests[i].post("/api/rsvp?event=" + party, {
        data: { action: "suit", suit: teams[i % teams.length] },
      });
    expect((await post(guests[i], { action: "join" })).ok()).toBe(true);
  }
  const state = await view(guests[3]);
  expect(state.players).toBe(25);
  const strangers = await page.context().browser()!.newContext();
  expect(
    (await strangers.request.get(new URL(game(), page.url()).href)).status(),
  ).toBe(401);
  await strangers.close();
});
test("the host fixes a name, starts, and everyone gets a secret", async ({
  browser,
}) => {
  const page = await hostPage(browser, 390, 780);
  // Party view comes first and has no names or suits.
  await expect(page.getByText("Agents are checking in")).toBeVisible();
  for (const name of names)
    await expect(page.getByText(name, { exact: true })).toHaveCount(0);
  await shot(page, "03-party");
  // The host's buttons stay on one row.
  expect((await page.locator(".remote").boundingBox())!.height).toBeLessThan(
    70,
  );
  await openControls(page);
  await expect(page.getByText("Lobby is open")).toBeVisible();
  await page.getByRole("button", { name: "Change name of Batman" }).click();
  await page.locator("[name=name]").fill(names[0]);
  await page.getByRole("button", { name: "Save name" }).click();
  await expect(page.getByText(names[0])).toBeVisible();
  await page.waitForTimeout(400);
  await page.evaluate(() => scrollTo(0, 0));
  await page.waitForTimeout(200);
  await shot(page, "03-host");
  await page.getByText(names[4]).scrollIntoViewIfNeeded();
  await page.waitForTimeout(200);
  await shot(page, "03-players");
  // Hosts can't slip into their own game.
  await host.post("/api/rsvp?event=" + party, {
    data: { name: "Riya Kapoor", phone: "9300000001", answer: "Going" },
  });
  expect((await post(host, { action: "join" })).status()).toBe(409);
  // Someone the host leaves out isn't counted, and can be let back in.
  const row = (await view(host, "&host")).people.find(
    (p) => p.name === names[5],
  );
  const out = await run({ action: "include", guest: row.guest, on: false });
  expect(out.people.filter((p) => p.playing)).toHaveLength(24);
  await run({ action: "include", guest: row.guest, on: true });

  // The phone remembers its view.
  await page.reload();
  await expect(page.getByText("Lobby is open")).toBeVisible();
  // Logging in on a TV leaves the phone logged in.
  const tv = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  const login = await tv.request.post("/api/rsvp?host", {
    data: {
      action: "login",
      phone: "9300000001",
      password: "private-test-only",
    },
  });
  expect(login.ok()).toBe(true);
  expect((await host.get(game("&host"))).ok()).toBe(true);
  await tv.goto("/host/undercover/" + party);
  await expect(tv.getByText("Agents are checking in")).toBeVisible();
  await shot(tv, "04-tv-lobby");
  await page.getByRole("button", { name: "Start game" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Start game" })
    .click();
  await expect(tv.locator(".flyer")).toHaveCount(25);
  const { started } = await view(host, "&host");
  const until = (ms: number) =>
    tv.waitForTimeout(Math.max(0, started + ms - Date.now()));
  await until(3400);
  // Names only: no suit or rank on any card.
  expect(
    await tv.evaluate(() => [
      ...new Set(
        [...document.querySelectorAll<HTMLElement>(".pc-front")].map(
          (card) => card.style.backgroundImage,
        ),
      ),
    ]),
  ).toEqual(['url("/undercover/name.webp")']);
  await expect(tv.locator(".pc-name").first()).toHaveText(names[0]);
  await shot(tv, "05-open-names");
  // The whole deck is there.
  for (const suit of ["hearts", "spades", "diamonds", "clubs"])
    for (const rank of "A K Q J 10 9 8 7 6 5 4 3 2".split(" ")) {
      const card = await host.get(`/undercover/${suit}-${rank}.webp`);
      expect(card.ok()).toBe(true);
    }
  // No name is cut off or split inside a word.
  expect(
    await tv.evaluate(() =>
      [...document.querySelectorAll(".pc-name")]
        .filter((n) => {
          // Without breaks inside words, a word that is too long sticks out.
          (n as HTMLElement).style.overflowWrap = "normal";
          const out = n.scrollWidth > n.clientWidth + 1;
          (n as HTMLElement).style.overflowWrap = "";
          return out;
        })
        .map((n) => n.textContent),
    ),
  ).toEqual([]);
  // Phones get no names and no assignment yet.
  const early = JSON.stringify(await view(guests[4]));
  for (const name of names) expect(early).not.toContain(name);
  expect(JSON.parse(early).me).toBeNull();
  for (const [ms, name] of [
    [5000, "06-open-flip"],
    [8900, "07-open-split"],
    [13500, "08-open-scatter"],
    [16700, "09-open-line"],
    [20200, "10-open-title"],
  ] as const) {
    await until(ms);
    await shot(tv, name);
  }
  // Every card has gone by the time the words appear.
  await expect(tv.locator(".flyer")).toHaveCount(0);
  await tv.close();
  await page.close();

  const { rows } = await db.query(
    "SELECT u.suit,u.rank,u.mission,r.suit rsvp FROM undercover_players u JOIN responses r ON r.id=u.guest",
  );
  expect(rows).toHaveLength(25);
  expect(new Set(rows.map((r) => r.mission)).size).toBe(25);
  expect(new Set(rows.map((r) => r.suit + r.rank)).size).toBe(25);
  expect(rows.every((r) => r.suit === r.rsvp)).toBe(true);
  for (const suit of ["hearts", "spades", "diamonds", "clubs"]) {
    const team = rows.filter((r) => r.suit === suit).map((r) => r.rank);
    // Nobody without a suit was left behind, and teams stayed even.
    expect(team.length).toBeGreaterThanOrEqual(5);
    expect(team).toEqual(expect.arrayContaining(["A", "K", "Q", "J"]));
  }
  await wait(3000);
});
test("missions can be accepted or swapped once, and nothing leaks", async ({
  browser,
}) => {
  const page = await browser.newPage({ viewport: { width: 390, height: 780 } });
  await page.context().addCookies((await guests[0].storageState()).cookies);
  await page.goto(`/invite/${party}/games`);
  await expect(page.getByText("Your identity awaits.")).toBeVisible();
  const before = (await view(guests[0])).me;
  await expect(page.getByText(before.mission.title)).toHaveCount(0);
  await page.getByRole("button", { name: "Reveal your card" }).click();
  await expect(page.getByText(before.mission.title)).toBeVisible();
  await page.waitForTimeout(1200);
  await shot(page, "11-assignment");
  await page.getByRole("button", { name: /Change mission/ }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Show me another" })
    .click();
  // Both missions stay on screen until one is taken.
  const options = page.getByRole("radiogroup").locator("label");
  await expect(options).toHaveCount(2);
  const { offer } = (await view(guests[0])).me;
  expect(offer.id).not.toBe(before.mission.id);
  await expect(options.first()).toContainText(before.mission.title);
  await expect(options.last()).toContainText(offer.title);
  await expect(
    page.getByRole("button", { name: /Tap a mission/ }),
  ).toBeDisabled();
  await expect(page.locator(".identity")).not.toContainText(/#\d|Mission \d/);
  await options.last().click();
  await page.waitForTimeout(300);
  await shot(page, "11-choice");
  // Asking again, or picking something else, changes nothing.
  await post(guests[0], { action: "swap" });
  expect((await view(guests[0])).me.offer.id).toBe(offer.id);
  const other = [1, 2, 3].find(
    (n) => ![offer.id, before.mission.id].includes(n),
  );
  expect(
    (await post(guests[0], { action: "accept", mission: other })).status(),
  ).toBe(400);
  await page.getByRole("button", { name: "Accept this mission" }).click();
  await expect(page.getByText("Assignment accepted")).toBeVisible();
  const after = (await view(guests[0])).me;
  expect(after.mission.id).toBe(offer.id);
  expect(after.offer).toBeUndefined();
  expect([after.rank, after.suit]).toEqual([before.rank, before.suit]);
  expect((await post(guests[0], { action: "swap" })).status()).toBe(409);
  await page.close();
  // Everyone else asks at the same moment. The twelve spare missions go on hold,
  // and the rest are told to wait without losing their change.
  const rest = guests.slice(1, 20);
  const swaps = await Promise.all(rest.map((g) => post(g, { action: "swap" })));
  const lucky = rest.filter((_, i) => swaps[i].ok());
  const unlucky = rest.filter((_, i) => !swaps[i].ok());
  expect(lucky).toHaveLength(12);
  expect(await swaps.find((r) => !r.ok())!.text()).toContain("on hold");
  const held = async () =>
    (
      await db.query("SELECT mission,offer FROM undercover_players")
    ).rows.flatMap((r) => [r.mission, ...(r.offer ? [r.offer] : [])]);
  expect(new Set(await held()).size).toBe(37);
  expect(await held()).toHaveLength(37);
  // Whichever mission is left behind is free for the next guest.
  const pair = (await view(lucky[0])).me;
  const kept = await post(lucky[0], {
    action: "accept",
    mission: pair.mission.id,
  });
  expect((await kept.json()).me.mission.id).toBe(pair.mission.id);
  await post(unlucky[0], { action: "swap" });
  expect((await view(unlucky[0])).me.offer.id).toBe(pair.offer.id);
  const second = (await view(lucky[1])).me;
  await post(lucky[1], { action: "accept", mission: second.offer.id });
  await post(unlucky[1], { action: "swap" });
  expect((await view(unlucky[1])).me.offer.id).toBe(second.mission.id);
  expect(new Set(await held()).size).toBe(37);
  undecided = lucky[2];
  // Accepting early doesn't open the list or guessing early.
  const mine = await view(guests[0]);
  expect(mine.directory).toBeNull();
  expect((await guests[0].get(game("&suspects"))).status()).toBe(409);
  expect(
    (
      await post(guests[0], { action: "guess", target: 1, mission: 1 })
    ).status(),
  ).toBe(409);
  // Activity waits, so the ticker and totals say nothing yet.
  expect(mine.ticker).toEqual([]);
  // Host messages don't wait.
  const said = await run({ action: "announce", text: "Cake at midnight" });
  expect(said.ticker[0].text).toBe("Cake at midnight");
  expect((await view(guests[7])).ticker).toHaveLength(1);
});
type Truth = {
  id: number;
  name: string;
  mission: number;
  suit: string;
};
const truth: Truth[] = [];
let undecided: APIRequestContext;
test("guests investigate, claim and stay in the dark", async ({ browser }) => {
  const torn = (await view(undecided)).me;
  await wait(11 * 60000);
  // Out of time, so the first mission stays.
  const settled = (await view(undecided)).me;
  expect(settled.mission.id).toBe(torn.mission.id);
  expect(settled.offer).toBeUndefined();
  expect(
    (
      await post(undecided, { action: "accept", mission: torn.offer.id })
    ).status(),
  ).toBe(409);
  const state = await view(guests[24]);
  // Never accepted, so it was accepted for them.
  expect(state.phase).toBe("ACTIVE");
  expect(state.me.accepted).toBe(true);
  expect(state.directory).toHaveLength(37);
  expect((await post(guests[24], { action: "swap" })).status()).toBe(409);
  for (const [i, g] of guests.entries()) {
    const { me } = await view(g);
    truth.push({
      id: me.id,
      name: names[i],
      mission: me.mission.id,
      suit: me.suit,
    });
  }
  const page = await browser.newPage({ viewport: { width: 390, height: 780 } });
  await page.context().addCookies((await guests[0].storageState()).cookies);
  await page.goto(`/invite/${party}/games`);
  await page.getByRole("button", { name: "Reveal your card" }).click();
  await page.waitForTimeout(1200);
  await shot(page, "12-home");
  await expect(page.locator(".dots img:not(.spent)")).toHaveCount(3);
  await page.getByRole("button", { name: "Missions" }).click();
  // The list only opens from the search box.
  const options37 = page.getByRole("listbox").getByRole("option");
  await expect(options37).toHaveCount(0);
  await page.getByLabel("Search missions").click();
  await expect(options37).toHaveCount(37);
  await page.waitForTimeout(300);
  await shot(page, "13-missions");
  await page.getByRole("heading", { name: "Missions" }).click();
  await expect(options37).toHaveCount(0);
  await page.getByRole("button", { name: "Guesses" }).click();
  const suspect = page.getByLabel("Suspect");
  await expect(suspect.locator("option")).toHaveCount(25);
  await expect(suspect).not.toContainText(names[0]);
  await suspect.selectOption({ label: names[1] });
  const wanted = state.directory.find((m) => m.id === truth[1].mission);
  await page.getByLabel("Search missions").fill(wanted.title);
  await options37.filter({ hasText: wanted.title }).first().click();
  await expect(page.locator(".chosen-mission")).toContainText(
    `${wanted.title} #${wanted.id}`,
  );
  await page.getByRole("button", { name: "Review accusation" }).click();
  await expect(page.getByRole("dialog")).toContainText(names[1]);
  await shot(page, "14-accuse");
  await page.getByRole("button", { name: "Confirm guess" }).click();
  await expect(page.getByText("Classified")).toBeVisible();
  // The next accusation is ready above the history.
  await expect(page.getByLabel("Suspect")).toHaveValue("0");
  await expect(page.locator(".guesses")).toContainText(`#${wanted.id}`);
  await shot(page, "15-history");
  // 25 guests make every guess they have. Every third one is right.
  const answers = await Promise.all(
    guests.map(async (g, i) => {
      const made = [];
      for (let n = i ? 0 : 1; n < 3; n++) {
        const target = truth[(i + 1 + n * 4) % 25];
        const mission =
          (i + n) % 3 === 0
            ? target.mission
            : ((target.mission + 6 + (i % 5)) % 37) + 1;
        if (mission === truth[i].mission) {
          made.push([target.id, target.mission]);
        } else made.push([target.id, mission]);
        const [t, m] = made.at(-1)!;
        const body = { action: "guess", target: t, mission: m };
        // A double tap counts once.
        const [a, b] = await Promise.all([post(g, body), post(g, body)]);
        expect(a.ok() && b.ok(), await a.text()).toBe(true);
      }
      return made;
    }),
  );
  const { rows } = await db.query(
    "SELECT count(*)::int n FROM undercover_guesses",
  );
  expect(rows[0].n).toBe(75);
  const [first] = answers[3];
  const refuse = async (target: number, mission: number, who = guests[3]) =>
    expect(
      (await post(who, { action: "guess", target, mission })).status(),
    ).toBeGreaterThanOrEqual(400);
  await refuse(truth[20].id, 5); // A fourth guess
  await refuse(first[0], (first[1] % 37) + 1); // The same person again
  await refuse(truth[3].id, 5); // Themselves

  // 16 claims, some made twice.
  for (const g of guests.slice(0, 16)) {
    await Promise.all([
      post(g, { action: "claim" }),
      post(g, { action: "claim" }),
    ]);
  }
  await wait(120000);
  // What a guest's phone holds never includes anyone else's secrets.
  const seen = await view(guests[2]);
  const text = JSON.stringify({ ...seen, directory: null });
  expect(text).not.toMatch(/right|correct|outcome|score|total/i);
  for (const t of truth)
    if (!seen.me.guesses.some((g) => g.target === t.id))
      expect(text).not.toContain(t.name);
  expect(seen.ticker.length).toBe(8);
  const list = await (await guests[2].get(game("&suspects"))).json();
  expect(list.error).toContain("out of guesses");
  expect((await post(guests[2], { action: "close" }, "&host")).status()).toBe(
    401,
  );
  await page.reload();
  await expect(page.locator(".ticker .live")).toHaveText("Live");
  await page.close();
  const tv = await hostPage(browser, 1920, 1080);
  await expect(tv.locator(".ticker li")).toHaveCount(3);
  await expect(tv.locator(".figures")).toContainText("16claims");
  await expect(tv.locator(".figures")).toContainText("75accusations");
  // Party view has no names or missions.
  const board = await tv.locator("body").innerText();
  for (const t of truth) expect(board).not.toContain(t.name);
  expect(board).not.toContain(wanted.title);
  // Only the first part of the scene's name.
  expect(board).toContain("NYE '27");
  expect(board).not.toContain("One Last Party");
  await tv.waitForTimeout(600);
  await shot(tv, "16-tv-live");
  // The whole board fits, also on a smaller TV.
  for (const [width, height] of [
    [1920, 1080],
    [1280, 720],
    [844, 390],
    [390, 844],
  ]) {
    await tv.setViewportSize({ width, height });
    await tv.waitForTimeout(300);
    const box = await tv.locator(".ticker").boundingBox();
    const bar = await tv.locator(".remote").boundingBox();
    expect(box!.y + box!.height).toBeLessThanOrEqual(bar!.y + 1);
    await shot(tv, "16-party-" + width);
  }
  await tv.close();
});
test("the host checks claims, then runs the whole reveal", async ({
  browser,
}) => {
  test.setTimeout(170000);
  const remote = await hostPage(browser, 390, 780);
  await openControls(remote);
  await expect(remote.getByText("To check (16)")).toBeAttached();
  await remote.getByLabel("Show", { exact: true }).scrollIntoViewIfNeeded();
  await remote.mouse.wheel(0, 500);
  await remote.waitForTimeout(300);
  await shot(remote, "17-claims");
  await remote.getByRole("button", { name: "End gameplay" }).click();
  await remote
    .getByRole("dialog")
    .getByRole("button", { name: "End gameplay" })
    .click();
  await expect(remote.getByText("Checking claims")).toBeVisible();
  expect((await post(guests[20], { action: "claim" })).status()).toBe(409);
  await expect(
    remote.getByRole("button", { name: "Begin grand reveal" }),
  ).toBeDisabled();
  expect((await post(host, { action: "finalise" }, "&host")).status()).toBe(
    409,
  );
  for (let i = 0; i < 16; i++)
    await run({
      action: "verify",
      player: truth[i].id,
      outcome: i < 12 ? "approved" : i < 14 ? "false" : "incomplete",
    });
  // Decisions can be undone, and leave a trail.
  await run({ action: "verify", player: truth[0].id, outcome: "" });
  await run({ action: "verify", player: truth[0].id, outcome: "approved" });
  const audit = await db.query("SELECT count(*)::int n FROM undercover_audit");
  expect(audit.rows[0].n).toBe(18);

  const tv = await hostPage(browser, 1920, 1080);
  const cast = await hostPage(browser, 844, 390);
  const mobile = await browser.newPage({
    viewport: { width: 390, height: 780 },
  });
  await mobile.context().addCookies((await guests[0].storageState()).cookies);
  await mobile.goto(`/invite/${party}/games`);
  await expect(mobile.getByText("The investigation is over.")).toBeVisible();
  await remote.getByRole("button", { name: "Begin grand reveal" }).click();
  await remote.getByRole("button", { name: "Begin reveal" }).click();
  await expect(remote.getByRole("button", { name: "Next" })).toBeVisible();
  await expect(tv.getByText("The game is over.")).toBeVisible();
  // The rest of the reveal isn't sent ahead of time.
  expect(JSON.stringify(await view(guests[2]))).not.toMatch(/GOAT|Royal|award/);
  const { rows } = await db.query("SELECT results FROM undercover_games");
  const { steps, teams } = rows[0].results;
  // Every traitor is listed with who they caught.
  const traitors = steps.find((s) => s.shots);
  expect(traitors.shots.map((s) => s.by)).toEqual(
    traitors.agents.map((a) => a.name),
  );
  expect(traitors.shots.every((s) => s.hit.length)).toBe(true);
  const kinds = new Set<string>();
  let awards = 0;
  for (let i = 0; i < steps.length; i++) {
    const step = steps[i];
    const { version } = (await view(host, "&host")).reveal;
    for (const p of [tv, cast])
      await expect(p.locator(`[data-step="${version}"]`)).toBeVisible();
    // Every step fits a TV, a smaller one, and a phone held sideways.
    if (step.kind !== "gather") {
      const over = () => {
        const box = document.querySelector<HTMLElement>(".moment")!;
        return box.offsetHeight - box.parentElement!.clientHeight;
      };
      expect.soft(await tv.evaluate(over), step.label).toBeLessThanOrEqual(0);
      expect
        .soft(await cast.evaluate(over), step.label + " sideways")
        .toBeLessThanOrEqual(0);
      await tv.setViewportSize({ width: 1280, height: 720 });
      expect
        .soft(await tv.evaluate(over), step.label + " at 720p")
        .toBeLessThanOrEqual(0);
      await tv.setViewportSize({ width: 1920, height: 1080 });
    }
    const fresh = !kinds.has(step.kind);
    const lastTeams = step.kind === "teams" && steps[i + 1].kind !== "teams";
    // A team's cards start face down and turn over.
    if (step.kind === "teams" && step.shown.length)
      await expect(tv.locator(".squads .now .pc.turn")).toHaveCount(
        step.shown.at(-1).agents.length,
      );
    if (fresh || lastTeams || step.kind === "award") {
      await expect(tv.locator(".stage-full." + step.kind)).toBeVisible();
      if (step.kind === "award") {
        await expect(tv.locator(".award h2.title")).toHaveText(
          step.award.title,
        );
        // Confetti for every award.
        await expect(tv.locator(".confetti")).toHaveAttribute(
          "data-fired",
          "yes",
        );
        awards++;
        if (step.award.winners.length > 6) {
          await shot(tv, "2x-crowd-tv");
        }
      }
      if (fresh || lastTeams) {
        await tv.waitForTimeout(
          step.kind === "gather" ? 5600 : step.kind === "stat" ? 1400 : 3600,
        );
        const name = `2${kinds.size}-${step.kind}${lastTeams ? "-all" : ""}`;
        await shot(tv, name + "-tv");
        await expect(mobile.locator(".stage-full." + step.kind)).toBeVisible();
        await shot(mobile, name + "-phone");
        await shot(cast, name + "-cast");
        await shot(remote, name + "-host");
        // Nothing spills over the sides.
        for (const p of [tv, mobile, cast, remote])
          expect(
            await p.evaluate(() => {
              const s = document.querySelector(".stage-full")!;
              return s.scrollWidth - s.clientWidth;
            }),
          ).toBeLessThanOrEqual(0);
      }
      kinds.add(step.kind);
    }
    if (i === 2) {
      // Refreshing the TV keeps its place, and a double tap moves one step.
      await tv.reload();
      await expect(tv.locator(".stage-full." + step.kind)).toBeVisible();
      await Promise.all([
        post(host, { action: "reveal", move: "next", version }, "&host"),
        post(host, { action: "reveal", move: "next", version }, "&host"),
      ]);
      expect((await view(host, "&host")).reveal.at).toBe(4);
    } else if (i === 4) {
      // Any of the host's screens can move it along, and so can arrow keys.
      await cast.getByRole("button", { name: "Next" }).click();
      await expect
        .poll(async () => (await view(host, "&host")).reveal?.at)
        .toBe(i + 2);
    } else if (i === 5) {
      await tv.keyboard.press("ArrowRight");
      await expect
        .poll(async () => (await view(host, "&host")).reveal?.at)
        .toBe(i + 2);
    } else await run({ action: "reveal", move: "next", version });
  }
  expect(awards).toBeGreaterThanOrEqual(5);
  await expect(tv.locator(".podium li")).toHaveCount(4);
  await expect(tv.locator(".podium li").first()).toContainText(teams[0].suit, {
    ignoreCase: true,
  });
  await shot(tv, "30-tv-final");
  await mobile.reload();
  await expect(mobile.getByText("Your night as an agent")).toBeVisible();
  await mobile.waitForTimeout(600);
  await mobile.screenshot({
    path: "test-results/uc-31-results.png",
    fullPage: true,
  });
  // The points add up from the raw records.
  const { results } = await view(guests[9]);
  for (const p of results.players) {
    const t = truth.find((x) => x.id === p.id)!;
    const i = truth.indexOf(t);
    const made = results.guesses.filter((g) => g.accuser === p.id);
    const right = made.filter(
      (g) => truth.find((x) => x.id === g.target)!.mission === g.mission,
    ).length;
    const caught = results.guesses.some(
      (g) => g.target === p.id && g.mission === t.mission,
    );
    const mission = i < 12 ? 3 : i < 14 ? -1 : 0;
    expect(p.total).toBe(
      mission + right * 2 - (made.length - right) * 2 - (caught ? 2 : 0),
    );
  }
  for (const w of [360, 412, 820, 1280]) {
    await mobile.setViewportSize({ width: w, height: 800 });
    expect(
      await mobile.evaluate(
        () => document.documentElement.scrollWidth - innerWidth,
      ),
    ).toBeLessThanOrEqual(0);
  }
  // Reset opens a fresh lobby and keeps the results.
  const before = (await view(guests[0])).results;
  await run({ action: "reset" });
  const lobby = await view(guests[0]);
  expect(lobby.phase).toBe("LOBBY");
  expect(lobby.results).toBe(null);
  expect(lobby.past).toHaveLength(1);
  expect(lobby.past[0].players).toBe(before.players.length);
  const old = lobby.past[0].id;
  await mobile.goto(`/invite/${party}/games`);
  await expect(mobile.getByText("Previous games")).toBeVisible();
  await expect(mobile.locator(".past li b")).toHaveText("NYE '27");
  await mobile.locator(".past").scrollIntoViewIfNeeded();
  await shot(mobile, "32-previous-games");
  await mobile.getByRole("link", { name: /See results/ }).click();
  await expect(mobile.getByText("Your night as an agent")).toBeVisible();
  await expect(mobile.locator(".script")).toHaveText("NYE '27");
  await shot(mobile, "33-old-results");
  const file = await view(guests[0], "&past=" + old);
  expect(file.results).toEqual(before);
  expect(file.me).toBe(truth[0].id);
  // Strangers, and other parties, can't read them.
  const stranger = await browser.newContext();
  const link = "/api/rsvp/undercover?event=";
  expect(
    (await stranger.request.get(link + party + "&past=" + old)).status(),
  ).toBe(401);
  expect((await stranger.request.get(link + "nope&past=" + old)).status()).toBe(
    404,
  );
  await stranger.close();
  // Guests can't delete them. The host can.
  const erase = { action: "forget", game: old };
  expect((await post(guests[0], erase)).ok()).toBe(false);
  expect((await view(guests[0])).past).toHaveLength(1);
  await remote.reload();
  await expect(remote.getByText("Previous games")).toBeVisible();
  await shot(remote, "34-host-previous");
  await remote.getByRole("button", { name: /Delete results/ }).click();
  await remote
    .getByRole("dialog")
    .getByRole("button", { name: "Delete results" })
    .click();
  await expect(remote.getByText("Previous games")).toHaveCount(0);
  expect((await view(guests[0])).past).toEqual([]);
  for (const p of [remote, tv, cast, mobile]) await p.close();
});
