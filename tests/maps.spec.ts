import { test, expect } from "@playwright/test";
import { isMapsLink } from "../app/event";
test("Directions accept only secure Maps destinations", () => {
  for (const url of [
    "https://maps.app.goo.gl/Pin123",
    "https://www.google.com/maps/place/Test",
    "https://maps.google.co.in/?q=Mumbai",
    "https://goo.gl/maps/test",
  ])
    expect(isMapsLink(url)).toBe(true);
  for (const url of [
    "https://example.org",
    "https://maps.google.com.example.org/maps/test",
    "javascript:alert(1)",
    "http://google.com/maps",
    "https://google.com/other",
  ])
    expect(isMapsLink(url)).toBe(false);
});
