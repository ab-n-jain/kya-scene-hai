import { defineConfig } from "@playwright/test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
export default defineConfig({
  workers: 1,
  timeout: 60000,
  use: {
    baseURL: "http://127.0.0.1:3199",
    launchOptions: {
      executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium",
    },
  },
  webServer: {
    command: "npm run start -- -p 3199",
    url: "http://127.0.0.1:3199",
    env: {
      SCENE_DATA: (process.env.SCENE_TEST_DIR ??= mkdtempSync(
        tmpdir() + "/scene-test-",
      )),
    },
  },
});
