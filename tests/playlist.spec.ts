import { test, expect, Page, APIRequestContext } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { createServer, Server } from "node:http";
import { newParty } from "./helpers";
import { videoId } from "../app/songs";
// A stand-in for YouTube, so tests never use the real one or its daily limit.
let youtube: Server;
let searches: string[] = [];
const id = (n: number) => "song" + String(n).padStart(7, "0");
test.beforeAll(async () => {
  youtube = createServer((request, response) => {
    const url = new URL(request.url!, "http://youtube");
    const send = (status: number, body: unknown) =>
      response
        .writeHead(status, { "Content-Type": "application/json" })
        .end(JSON.stringify(body));
    if (url.pathname === "/oembed") {
      const video = new URL(url.searchParams.get("url")!).searchParams.get(
        "v",
      )!;
      if (video === "blocked0000") return send(401, "Unauthorized");
      return send(200, {
        title: "Song " + Number(video.slice(4)),
        author_name: "Pritam - Topic",
      });
    }
    const q = url.searchParams.get("q")!;
    searches.push(q);
    if (request.headers["x-goog-api-key"] !== "test-key") return send(403, {});
    if (q === "limit")
      return send(403, { error: { errors: [{ reason: "quotaExceeded" }] } });
    if (q === "broken") return send(400, { error: "bad key" });
    send(200, {
      items: [1, 2, 3].map((n) => ({
        id: { videoId: id(n) },
        snippet: {
          title: `Song ${n} &amp; friends &quot;live&quot;`,
          channelTitle: "Pritam - Topic",
        },
      })),
    });
  });
  await new Promise<void>((done) =>
    youtube.listen(Number(new URL(process.env.YOUTUBE_TEST_URL!).port), done),
  );
});
test.afterAll(() => {
  youtube.closeAllConnections();
  youtube.close();
});
const url = (party: string) => "/api/rsvp/songs?event=" + party;
let phone = 9400000000;
const join = (guest: APIRequestContext, party: string, answer = "Going") =>
  guest.post("/api/rsvp?event=" + party, {
    data: { name: "Guest", phone: String(++phone), answer },
  });
const act = (guest: APIRequestContext, party: string, data: object) =>
  guest.post(url(party), { data });
test("reads YouTube links", () => {
  for (const link of [
    "https://www.youtube.com/watch?v=abcdefghi_1&list=x",
    "https://music.youtube.com/watch?v=abcdefghi_1&si=y",
    "https://youtu.be/abcdefghi_1?si=z",
    "https://m.youtube.com/watch?v=abcdefghi_1",
    "https://youtube.com/shorts/abcdefghi_1",
    "Listen to this! https://youtu.be/abcdefghi_1",
    "abcdefghi_1",
  ])
    expect(videoId(link)).toBe("abcdefghi_1");
  for (const link of [
    "https://evil.com/watch?v=abcdefghi_1",
    "https://youtube.com.evil.com/watch?v=abcdefghi_1",
    "https://youtu.be/short",
    "kala chashma",
    "",
    null,
  ])
    expect(videoId(link)).toBe("");
});
test("limits, permissions and shared searches", async ({
  playwright,
  baseURL,
}) => {
  const party = await newParty(playwright, baseURL, { playlist: true });
  const other = await newParty(playwright, baseURL);
  const make = () => playwright.request.newContext({ baseURL });
  const [a, b, stranger] = [await make(), await make(), await make()];
  // Off for a party means nothing is there.
  expect((await a.get(url(other))).status()).toBe(404);
  // Only the host and guests who are going can see it or add to it.
  const song = (n: number) => ({ action: "add", video: id(n) });
  const shut = async () => {
    expect((await stranger.get(url(party))).status()).toBe(401);
    expect((await act(stranger, party, song(1))).status()).toBe(401);
  };
  await shut();
  const reply = (answer: string) =>
    stranger.post("/api/rsvp?event=" + party, {
      data: { name: "Unsure", phone: "9499999999", answer },
    });
  for (const answer of ["Can't make it", "Maybe"]) {
    await reply(answer);
    await shut();
  }
  await reply("Going");
  expect((await stranger.get(url(party))).ok()).toBe(true);
  await reply("Maybe");
  await shut();
  await join(a, party);
  await join(b, party);
  // The same search is only sent to YouTube once.
  searches = [];
  for (const [guest, query] of [
    [a, "Kesariya"],
    [b, " kesariya  "],
  ] as const) {
    const r = await act(guest, party, { action: "search", query });
    expect((await r.json()).results[0]).toEqual({
      video: id(1),
      title: 'Song 1 & friends "live"',
      channel: "Pritam",
    });
  }
  expect(searches).toEqual(["kesariya"]);
  const problem = async (query: string) =>
    (await (await act(a, party, { action: "search", query })).json()).error;
  expect(await problem("limit")).toContain("used up");
  expect(await problem("broken")).toContain("isn't working");
  for (let n = 0; n < 7; n++)
    await act(a, party, { action: "search", query: "query " + n });
  expect(await problem("one more")).toContain("all your searches");
  // Five songs each, even when added at the same moment.
  const added = await Promise.all(
    [1, 2, 3, 4, 5, 6, 7].map((n) => act(a, party, song(n))),
  );
  expect(added.filter((r) => r.ok())).toHaveLength(5);
  const { songs, left } = await (await a.get(url(party))).json();
  expect(left).toBe(0);
  expect(songs).toHaveLength(5);
  expect(songs[0]).toMatchObject({ channel: "Pritam", mine: true });
  // No duplicates, unplayable videos or removing someone else's song.
  expect(
    (await act(b, party, { ...song(0), video: songs[0].video })).ok(),
  ).toBe(false);
  expect(
    (await act(b, party, { action: "add", video: "blocked0000" })).ok(),
  ).toBe(false);
  const seen = await (
    await act(b, party, { action: "remove", video: songs[0].video })
  ).json();
  expect(seen.songs).toHaveLength(5);
  // Guests can't see who added what.
  expect(seen.songs[0]).not.toHaveProperty("by");
  expect(seen.songs[0].mine).toBe(false);
  await act(a, party, { action: "remove", video: songs[0].video });
  expect(
    (await act(b, party, { ...song(0), video: songs[0].video })).ok(),
  ).toBe(true);
  for (const guest of [a, b, stranger]) await guest.dispose();
});
for (const width of [390, 1440])
  test(
    "Guests build a playlist for the host " + width,
    async ({ page, browser, baseURL }) => {
      const quiet = (view: Page) =>
        view.route(/ytimg\.com|youtube-nocookie\.com/, (route) =>
          route.request().resourceType() === "document"
            ? route.fulfill({
                contentType: "text/html",
                body: '<html lang="en"><title>Player</title></html>',
              })
            : route.fulfill({
                contentType: "image/svg+xml",
                body: '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="90"><rect width="120" height="90" fill="#1f2a5c"/></svg>',
              }),
        );
      const audit = async (view: Page, name: string) => {
        await view.waitForTimeout(400);
        await view.screenshot({
          path: `test-results/playlist-${name}${width}.png`,
          fullPage: name === "host",
        });
        expect(
          await view.evaluate(() => document.documentElement.scrollWidth),
        ).toBe(width);
        expect(
          (
            await new AxeBuilder({ page: view })
              .withTags(["wcag2a", "wcag2aa"])
              .analyze()
          ).violations.map((v) => [v.id, v.nodes.map((n) => n.target)]),
        ).toEqual([]);
      };
      await quiet(page);
      await page.setViewportSize({ width, height: 844 });
      await page.request.post("/api/rsvp?host", {
        data: {
          action: "register",
          name: "DJ Asha",
          phone: width === 390 ? "9333000001" : "9333000002",
          password: "private-test-only",
        },
      });
      const click = (name: string) =>
        page.getByRole("button", { name, exact: true }).click();
      await page.goto("/host");
      await click("Create a scene");
      await page.getByLabel("Party name").fill("Dance night");
      await page.getByLabel("Starts (IST)").fill("2030-08-24T20:00");
      await page.getByLabel("Venue or address").fill("Garden Terrace");
      await page.getByLabel("City", { exact: true }).fill("Mumbai");
      await click("Next");
      await page.getByRole("switch", { name: "Party playlist" }).click();
      await click("Publish invite");
      await expect(page.getByText("No songs yet")).toBeVisible();
      const party = (await (await page.request.get("/api/rsvp?host")).json())
        .events[0].id;

      const context = await browser.newContext({
        baseURL,
        viewport: { width, height: 844 },
      });
      const guest = await context.newPage();
      await quiet(guest);
      await guest.goto("/invite/" + party);
      const tap = (name: string) =>
        guest.getByRole("button", { name, exact: true }).click();
      const link = guest.locator("main").getByText("Party playlist");
      await tap("RSVP now");
      await expect(link).toHaveCount(0);
      await guest.locator("[name=name]").fill("Neha Singh");
      await guest
        .locator("[name=phone]")
        .fill(width === 390 ? "9444000001" : "9444000002");
      await guest.getByText("Maybe", { exact: true }).click();
      await tap("Confirm RSVP");
      await expect(guest.getByText("You're a maybe")).toBeVisible();
      await expect(guest.getByText(/playlist/i)).toHaveCount(0);
      await tap("Change RSVP");
      await guest.getByText("Going", { exact: true }).click();
      await tap("Update RSVP");
      await expect(link).toHaveCount(1);
      await tap("Add songs to the playlist");
      const box = guest.getByRole("searchbox");
      await box.fill("Kala Chashma");
      await box.press("Enter");
      await tap('Add Song 2 & friends "live"');
      await expect(guest.getByText("1 song", { exact: true })).toBeVisible();
      await audit(guest, "guest");
      await box.fill("https://music.youtube.com/watch?v=" + id(9));
      await tap("Add song");
      await expect(guest.getByText("2 songs", { exact: true })).toBeVisible();
      await expect(guest.getByText("You can add 3 more songs.")).toBeVisible();

      await page.reload();
      await page.getByRole("button", { name: "Manage party" }).click();
      await expect(page.locator(".song").first()).toContainText(
        "Added by Neha Singh",
      );
      await click("Play playlist");
      await expect(page.locator(".playlist iframe")).toHaveAttribute(
        "src",
        new RegExp(`/embed/${id(2)}\\?.*playlist=${id(9)}$`),
      );
      await audit(page, "host");
      await click("Remove Song 9");
      await expect(page.locator(".song")).toHaveCount(1);
      await expect(
        page.getByText("Restart with the latest songs"),
      ).toBeVisible();
      await context.close();
    },
  );
