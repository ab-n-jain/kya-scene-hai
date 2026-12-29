import { execFileSync } from "node:child_process";
export default function teardown() {
  execFileSync(
    process.execPath,
    [
      "--input-type=module",
      "-e",
      'import { change } from "./tests/schema.mjs"; await change("drop", process.env.SCENE_TEST_SCHEMA, process.env.SCENE_TEST_URL);',
    ],
    { stdio: "inherit" },
  );
}
