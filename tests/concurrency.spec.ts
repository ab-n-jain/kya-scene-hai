import { test, expect } from "@playwright/test";
import { blank } from "../app/event";
const host = "/api/rsvp?host";
test("simultaneous RSVPs can't exceed capacity", async ({
  request,
  playwright,
  baseURL,
}) => {
  await request.post(host, {
    data: {
      action: "register",
      name: "Busy host",
      phone: "9333000000",
      password: "private-test-only",
    },
  });
  const created = await request.post(host, {
    data: {
      manage: "publish",
      details: {
        ...blank,
        title: "Tiny flat",
        host: "Busy host",
        venue: "Home",
        city: "Mumbai",
        when: "2030-08-24T20:00",
        capacity: 3,
      },
    },
  });
  const id = (await created.json()).events[0].id;
  const guests = await Promise.all(
    Array.from({ length: 12 }, () =>
      playwright.request.newContext({ baseURL }),
    ),
  );
  const statuses = await Promise.all(
    guests.map(async (guest, i) =>
      (
        await guest.post("/api/rsvp?event=" + id, {
          data: {
            name: "Guest " + i,
            phone: String(9333000001 + i),
            answer: "Going",
          },
        })
      ).status(),
    ),
  );
  expect(statuses.filter((s) => s === 200)).toHaveLength(3);
  expect(statuses.filter((s) => s === 409)).toHaveLength(9);
  const saved = (await (await request.get(host)).json()).events[0].guests;
  expect(saved).toHaveLength(3);
  await Promise.all(guests.map((guest) => guest.dispose()));
});
test("repeated logins are limited", async ({ request }) => {
  const attempt = async () =>
    (
      await request.post(host, {
        data: {
          action: "login",
          phone: "9444000000",
          password: "wrong-password",
        },
      })
    ).status();
  const statuses = await Promise.all(Array.from({ length: 8 }, attempt));
  expect(statuses.filter((s) => s === 401)).toHaveLength(6);
  expect(statuses.filter((s) => s === 429)).toHaveLength(2);
});
