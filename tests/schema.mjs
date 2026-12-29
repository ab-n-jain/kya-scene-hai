import pg from "pg";
export async function change(action, schema, connectionString) {
  if (!/^scene_test_\w+$/.test(schema || ""))
    throw Error("Expected a test schema");
  const db = new pg.Client({ connectionString });
  await db.connect();
  try {
    await db.query(
      action === "create"
        ? `CREATE SCHEMA ${schema}`
        : `DROP SCHEMA IF EXISTS ${schema} CASCADE`,
    );
  } finally {
    await db.end();
  }
}
if (process.argv[2] === "create")
  await change(
    "create",
    process.env.SCENE_TEST_SCHEMA,
    process.env.DATABASE_URL,
  );
