import { Pool, PoolClient } from "pg";
export type Row = Record<string, any>;
type Client = Pick<PoolClient, "query">;
// Reuse one pool across hot reloads and warm serverless invocations.
const store = globalThis as unknown as { scenePool?: Pool };
function pool() {
  if (!store.scenePool) {
    if (!process.env.DATABASE_URL)
      throw Error("DATABASE_URL is missing. See Run locally in README.md.");
    store.scenePool = new Pool({
      connectionString: process.env.DATABASE_URL,
      max: 5,
      connectionTimeoutMillis: 10000,
    });
    // Hosted databases close idle connections. The pool replaces them.
    store.scenePool.on("error", () => {});
  }
  return store.scenePool;
}
export class Db {
  constructor(private client: Client) {}
  async all(sql: string, ...values: unknown[]): Promise<Row[]> {
    return (await this.client.query(sql, values)).rows;
  }
  async get(sql: string, ...values: unknown[]): Promise<Row | undefined> {
    return (await this.all(sql, ...values))[0];
  }
  // Serialises work on one party or phone until the transaction ends.
  async lock(key: string) {
    await this.all("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", key);
  }
}
export const database = () => new Db(pool());
// Use only the supplied Db inside the callback. Taking a second connection
// while holding one can exhaust the pool.
export async function transaction<T>(work: (db: Db) => Promise<T>) {
  const client = await pool().connect();
  let broken: Error | undefined;
  try {
    await client.query("BEGIN");
    const result = await work(new Db(client));
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK").catch((e) => (broken = e));
    throw error;
  } finally {
    client.release(broken);
  }
}
