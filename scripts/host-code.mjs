// Operator only. No HTTP endpoint can issue these codes.
import pg from "pg";
import { createHash, randomBytes } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
if (!process.env.DATABASE_URL)
  throw Error("DATABASE_URL is missing. See Run locally in README.md.");
const dir = process.env.SCENE_DATA || ".data";
const phone = process.argv[2];
const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
try {
  const { rows: hosts } = await db.query(
    "SELECT phone FROM accounts WHERE EXISTS(SELECT 1 FROM parties WHERE owner=accounts.phone) AND ($1::text IS NULL OR phone=$1)",
    [phone ?? null],
  );
  if (hosts.length !== 1)
    throw Error(
      phone
        ? "No event owner has that 10-digit number."
        : "There isn't exactly one event owner. Run npm run host-code -- <10-digit number>.",
    );
  const code = randomBytes(20).toString("hex");
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = join(dir, "host-recovery.txt");
  writeFileSync(file, code + "\n", { mode: 0o600 });
  await db.query(
    "INSERT INTO recovery(phone,digest,expires) VALUES($1,$2,$3) ON CONFLICT(phone) DO UPDATE SET digest=excluded.digest,expires=excluded.expires",
    [
      hosts[0].phone,
      createHash("sha256").update(code).digest("hex"),
      Date.now() + 3600000,
    ],
  );
  console.log("One-time code saved in " + file + ". Expires in one hour.");
} finally {
  await db.end();
}
