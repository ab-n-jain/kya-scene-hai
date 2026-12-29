// Local operator only. No HTTP endpoint can issue these codes.
import { DatabaseSync } from "node:sqlite";
import { createHash, randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
const dir = process.env.SCENE_DATA || ".data";
const db = new DatabaseSync(join(dir, "scene.sqlite"), {
  allowExtension: false,
});
const hosts = db
  .prepare(
    "SELECT phone FROM accounts WHERE EXISTS(SELECT 1 FROM parties WHERE owner=accounts.phone)",
  )
  .all();
if (hosts.length !== 1)
  throw Error("Local recovery requires exactly one event owner.");
const code = randomBytes(20).toString("hex");
const file = join(dir, "host-recovery.txt");
db.exec("BEGIN IMMEDIATE");
try {
  db.prepare(
    "INSERT OR REPLACE INTO recovery(phone,digest,expires) VALUES (?,?,?)",
  ).run(
    hosts[0].phone,
    createHash("sha256").update(code).digest("hex"),
    Date.now() + 3600000,
  );
  writeFileSync(file, code + "\n", { mode: 0o600 });
  db.exec("COMMIT");
  console.log("One-time code saved in " + file + ". Expires in one hour.");
} finally {
  if (db.isTransaction) db.exec("ROLLBACK");
  db.close();
}
