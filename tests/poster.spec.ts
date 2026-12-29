import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { blank } from "../app/event";
import { skipToPass } from "./helpers";
const api = "/api/rsvp?host";
for (const width of [390, 1440])
  test(
    "Host adds, changes and removes a poster " + width,
    async ({ page, browser, baseURL }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.request.post(api, {
        data: {
          action: "register",
          name: "Poster host",
          phone: width === 390 ? "9555000001" : "9555000002",
          password: "private-test-only",
        },
      });
      await page.goto("/host");
      // A large transparent PNG checks both shrinking and the white background.
      const png = await page.evaluate(() => {
        const c = document.createElement("canvas");
        c.width = 2400;
        c.height = 3600;
        const d = c.getContext("2d")!;
        d.fillStyle = "#1b3bd1";
        d.fillRect(200, 200, 2000, 3200);
        d.fillStyle = "#ffd23f";
        d.font = "bold 420px sans-serif";
        d.fillText("DISCO", 420, 1900);
        return c.toDataURL("image/png").split(",")[1];
      });
      const file = {
        name: "poster.png",
        mimeType: "image/png",
        buffer: Buffer.from(png, "base64"),
      };
      await page.getByText("Create a scene").click();
      await page.getByLabel("Party name").fill("Disco night");
      const input = page.getByLabel("Poster image");
      await input.setInputFiles({
        name: "notes.txt",
        mimeType: "text/plain",
        buffer: Buffer.from("not an image"),
      });
      await expect(page.locator("form [role=alert]").last()).toContainText(
        "can't be opened",
      );
      const chooser = page.waitForEvent("filechooser");
      await page.getByRole("button", { name: "Upload poster" }).click();
      await (await chooser).setFiles(file);
      await expect(page.locator(".paper img")).toHaveAttribute("src", /^data:/);
      await page.reload();
      await expect(page.locator(".paper img")).toHaveAttribute("src", /^data:/);
      await page.getByLabel("Starts (IST)").fill("2030-08-24T20:00");
      await page.getByLabel("Venue or address").fill("Garden Terrace");
      await page.getByLabel("City", { exact: true }).fill("Mumbai");
      await page.screenshot({
        path: "test-results/poster-editor" + width + ".png",
        fullPage: true,
      });
      expect(
        (
          await new AxeBuilder({ page })
            .withTags(["wcag2a", "wcag2aa"])
            .analyze()
        ).violations,
      ).toEqual([]);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBe(width);
      await page.getByRole("button", { name: "Next" }).click();
      await page.getByRole("button", { name: "Publish invite" }).click();
      await expect(page.getByText("Copy link")).toBeVisible();
      const event = async () =>
        (await (await page.request.get(api)).json()).events[0];
      const first = await event();
      expect(first.poster).toMatch(/^[0-9a-f-]{36}$/);
      const saved = await page.request.get("/api/poster/" + first.poster);
      expect(saved.headers()["content-type"]).toBe("image/jpeg");
      expect((await saved.body()).length).toBeLessThan(1_000_000);

      const guest = await browser.newPage({
        baseURL,
        viewport: { width, height: 900 },
      });
      await guest.goto("/invite/" + first.id);
      const art = guest.locator(".art img");
      await expect(art).toHaveAttribute("src", "/api/poster/" + first.poster);
      await expect
        .poll(() => art.evaluate((i: HTMLImageElement) => i.naturalHeight))
        .toBe(1600);
      await guest.screenshot({
        path: "test-results/poster-invite" + width + ".png",
      });
      await guest.getByText("RSVP now").click();
      await guest.locator("[name=name]").fill("Neha Singh");
      await guest.locator("[name=phone]").fill("9002000003");
      await guest.getByText("Confirm RSVP").click();
      await skipToPass(guest);
      await expect(guest.locator(".strip")).toHaveCSS(
        "background-image",
        new RegExp(first.poster),
      );
      const down = guest.waitForEvent("download");
      await guest.getByText("Download pass").click();
      await (await down).saveAs("test-results/poster-pass" + width + ".png");
      await guest.close();

      // Editing other details keeps the poster.
      await page.getByRole("button", { name: "Edit scene" }).click();
      await page.getByLabel("City", { exact: true }).fill("Pune");
      await page.getByRole("button", { name: "Save changes" }).click();
      await expect(page.locator(".summary")).toContainText("Pune");
      expect((await event()).poster).toBe(first.poster);

      await page.getByRole("button", { name: "Edit scene" }).click();
      await page.getByRole("button", { name: "Remove poster" }).click();
      await expect(page.locator(".paper img")).toHaveAttribute(
        "src",
        "/cheers.png",
      );
      await page.getByRole("button", { name: "Save changes" }).click();
      await expect(page.locator(".summary")).toBeVisible();
      expect((await event()).poster).toBe("");
      expect(
        (await page.request.get("/api/poster/" + first.poster)).status(),
      ).toBe(404);
    },
  );
test("the server rejects posters it can't trust", async ({ request }) => {
  await request.post(api, {
    data: {
      action: "register",
      name: "Poster host",
      phone: "9555000003",
      password: "private-test-only",
    },
  });
  const jpeg = (size: number) =>
    "data:image/jpeg;base64," +
    Buffer.concat([Buffer.from([255, 216, 255]), Buffer.alloc(size)]).toString(
      "base64",
    );
  const save = async (poster: unknown) =>
    (
      await request.post(api, {
        data: { manage: "draft", details: { ...blank, title: "Test", poster } },
      })
    ).status();
  for (const poster of [
    "https://example.org/a.jpg",
    crypto.randomUUID(),
    "data:image/svg+xml;base64,PHN2Zz4=",
    "data:image/jpeg;base64,PHN2Zz4=",
    "data:image/jpeg;base64,/w==",
    jpeg(1_000_001),
    7,
    {},
  ])
    expect(await save(poster)).toBe(400);
  expect(await save(jpeg(1000))).toBe(200);
  const draft = (await (await request.get(api)).json()).events[0];
  expect((await request.get("/api/poster/" + draft.poster)).ok()).toBe(true);
  await request.post(api, { data: { manage: "delete", id: draft.id } });
  expect((await request.get("/api/poster/" + draft.poster)).status()).toBe(404);
});
