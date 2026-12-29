import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { blank, noQuestions } from "../app/event";
const api = "/api/rsvp?host";
for (const width of [390, 1440])
  test(
    "Host asks guests questions " + width,
    async ({ page, browser, baseURL }) => {
      await page.setViewportSize({ width, height: 900 });
      const audit = async (view: typeof page, name: string) => {
        await view.waitForTimeout(400);
        await view.screenshot({
          path: "test-results/questions-" + name + width + ".png",
          fullPage: true,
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
      await page.request.post(api, {
        data: {
          action: "register",
          name: "Curious host",
          phone: width === 390 ? "9777000001" : "9777000002",
          password: "private-test-only",
        },
      });
      const click = (name: string) =>
        page.getByRole("button", { name, exact: true }).click();
      const toggle = (name: string) => page.getByRole("switch", { name });
      await page.goto("/host");
      await click("Create a scene");
      await page.getByLabel("Party name").fill("Supper club");
      await click("Next");
      await expect(page.locator("form [role=alert]").last()).toContainText(
        "first",
      );
      await page.getByLabel("Starts (IST)").fill("2030-08-24T20:00");
      await page.getByLabel("Venue or address").fill("Garden Terrace");
      await page.getByLabel("City", { exact: true }).fill("Mumbai");
      await click("Next");
      await expect(page.locator("h1")).toHaveText("Guest questions");
      await toggle("Food preference").click();
      await click("Publish invite");
      await expect(page.locator("form [role=alert]")).toContainText(
        "Add an option",
      );
      const option = (question: string, n: number) =>
        page.getByLabel(question + " option " + n);
      await expect(option("Food preference", 2)).toHaveCount(0);
      await option("Food preference", 1).fill("Vegetarian");
      await click("Add an option to Food preference");
      await expect(option("Food preference", 2)).toBeFocused();
      await option("Food preference", 2).fill("Eggs are fine");
      await click("Add an option to Food preference");
      await option("Food preference", 3).fill("Mistake");
      await click("Remove option 3");
      await toggle("What are you drinking?").click();
      for (const [i, drink] of ["Beer", "Mocktails", "Wine"].entries()) {
        if (i) await click("Add an option to What are you drinking?");
        await option("What are you drinking?", i + 1).fill(drink);
      }
      for (const name of [
        "Any dietary restrictions?",
        "Suggest a song",
        "Message for the host",
      ])
        await toggle(name).click();
      await page.reload();
      await expect(option("What are you drinking?", 3)).toHaveValue("Wine");
      await audit(page, "editor");
      await click("Publish invite");
      await expect(page.getByText("Copy link")).toBeVisible();
      const event = async () =>
        (await (await page.request.get(api)).json()).events[0];
      const id = (await event()).id;

      const context = await browser.newContext({
        baseURL,
        viewport: { width, height: 900 },
      });
      const guest = await context.newPage();
      await guest.goto("/invite/" + id);
      const tap = (name: string) =>
        guest.getByRole("button", { name, exact: true }).click();
      await guest.getByText("RSVP now").click();
      await guest.locator("[name=name]").fill("Neha Singh");
      await guest.locator("[name=phone]").fill("9002000009");
      await tap("Vegetarian");
      await tap("Eggs are fine");
      await tap("Beer");
      await tap("Wine");
      await guest.getByLabel("Any dietary restrictions?").fill("No peanuts");
      await guest.getByLabel("Suggest a song").fill("Kala Chashma");
      await guest.getByLabel("Message for the host").fill("Can't wait!");
      await audit(guest, "rsvp");
      await guest.getByText("Can't make it", { exact: true }).click();
      await expect(guest.getByLabel("Suggest a song")).toHaveCount(0);
      await expect(guest.getByLabel("Message for the host")).toBeVisible();
      await guest.getByText("Going", { exact: true }).click();
      await tap("Confirm RSVP");
      await expect(guest.locator(".ticket")).toBeVisible();
      await expect(guest.locator(".ticket")).toBeVisible();
      expect((await event()).guests[0].answers).toEqual({
        food: ["Eggs are fine"],
        drink: ["Beer", "Wine"],
        diet: "No peanuts",
        song: "Kala Chashma",
        note: "Can't wait!",
      });
      await click("Refresh");
      await expect(page.locator(".guest")).toContainText("Beer, Wine");
      await audit(page, "guests");

      // Answers come back when changing an RSVP, minus options since removed.
      await click("Edit scene");
      await click("Next");
      await page.getByLabel("Remove option 1").last().click();
      await toggle("Suggest a song").click();
      await click("Save changes");
      await expect(page.locator(".summary")).toBeVisible();
      await guest.reload();
      await tap("View my pass");
      await tap("Change RSVP");
      await expect(
        guest.getByRole("button", { name: "Wine", exact: true }),
      ).toHaveAttribute("aria-pressed", "true");
      await expect(guest.getByLabel("Suggest a song")).toHaveCount(0);
      await tap("Update RSVP");
      await expect(guest.locator(".ticket")).toBeVisible();
      await expect(guest.locator(".ticket")).toBeVisible();
      expect((await event()).guests[0].answers).toEqual({
        food: ["Eggs are fine"],
        drink: ["Wine"],
        diet: "No peanuts",
        note: "Can't wait!",
      });
      await context.close();
    },
  );
test("the server checks questions and answers", async ({
  request,
  playwright,
  baseURL,
}) => {
  await request.post(api, {
    data: {
      action: "register",
      name: "Strict host",
      phone: "9777000003",
      password: "private-test-only",
    },
  });
  const save = (questions: unknown) =>
    request.post(api, {
      data: {
        manage: "publish",
        details: {
          ...blank,
          title: "Test",
          host: "Host",
          venue: "Home",
          city: "Mumbai",
          when: "2030-08-24T20:00",
          questions,
        },
      },
    });
  for (const food of [
    { on: "yes", options: ["Veg"] },
    { on: true, options: "Veg" },
    { on: true, options: [1] },
    { on: true, options: ["x".repeat(41)] },
    { on: true, options: Array(13).fill("Veg") },
    { on: true, options: [" "] },
  ])
    expect((await save({ ...noQuestions, food })).status()).toBe(400);
  const saved = await save({
    ...noQuestions,
    food: { on: true, options: [" Veg ", "Veg", ""] },
  });
  const event = (await saved.json()).events[0];
  expect(event.questions.food.options).toEqual(["Veg"]);
  const guest = await playwright.request.newContext({ baseURL });
  const reply = (answers: unknown) =>
    guest.post("/api/rsvp?event=" + event.id, {
      data: { name: "Guest", phone: "9002000010", answer: "Going", answers },
    });
  for (const answers of [
    { food: ["Steak"] },
    { food: "Veg" },
    { food: ["Veg", "Veg"] },
  ])
    expect((await reply(answers)).status()).toBe(400);
  // Answers to questions that are switched off are ignored.
  const ok = await reply({ food: ["Veg"], song: "Unasked" });
  expect((await ok.json()).reply.answers).toEqual({ food: ["Veg"] });
  await guest.dispose();
});
