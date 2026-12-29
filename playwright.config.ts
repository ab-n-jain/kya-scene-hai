import { defineConfig } from "@playwright/test";
import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
// Each run gets its own schema, dropped afterwards. DATABASE_URL is never used.
const schema = (process.env.SCENE_TEST_SCHEMA ??=
  "scene_test_" + Date.now() + "_" + process.pid);
const url = new URL(
  process.env.TEST_DATABASE_URL ||
    "postgres://scene:scene@127.0.0.1:5432/scene",
);
url.searchParams.set("options", "-c search_path=" + schema);
const port = process.env.TEST_PORT || "3199";
const chromium = process.env.CHROMIUM_PATH || "/usr/bin/chromium";
export default defineConfig({
  workers: 1,
  timeout: 60000,
  globalTeardown: "./tests/teardown.ts",
  use: {
    baseURL: "http://127.0.0.1:" + port,
    launchOptions: {
      executablePath: existsSync(chromium) ? chromium : undefined,
    },
  },
  webServer: {
    command:
      "node tests/schema.mjs create && node scripts/db-setup.mjs && npm run start -- -p " +
      port,
    url: "http://127.0.0.1:" + port,
    env: {
      DATABASE_URL: (process.env.SCENE_TEST_URL = url.href),
      SCENE_TEST_SCHEMA: schema,
      YOUTUBE_API_KEY: "test-key",
      // tests/playlist.spec.ts runs a stand-in for YouTube here.
      YOUTUBE_TEST_URL: (process.env.YOUTUBE_TEST_URL =
        "http://127.0.0.1:" + (Number(port) + 1000)),
      SCENE_DATA: (process.env.SCENE_TEST_DIR ??= mkdtempSync(
        tmpdir() + "/scene-test-",
      )),
    },
  },
});
