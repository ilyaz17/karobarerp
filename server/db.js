import mysql from "mysql2/promise";
import { drizzle } from "drizzle-orm/mysql2";
import * as schema from "./schema.js";

let pool;
let database;

export function getDatabase() {
  if (!database) {
    if (!process.env.DATABASE_URL) {
      throw new Error("DATABASE_URL must be configured");
    }
    pool = mysql.createPool(process.env.DATABASE_URL);
    database = drizzle(pool, { schema, mode: "default" });
  }
  return database;
}

export async function closeDatabase() {
  if (pool) {
    await pool.end();
    pool = undefined;
    database = undefined;
  }
}
