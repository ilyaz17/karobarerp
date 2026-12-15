import "dotenv/config";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import mysql from "mysql2/promise";

export async function migrate() {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL must be configured");
  }

  const connection = await mysql.createConnection(process.env.DATABASE_URL);
  try {
    const schemaPath = fileURLToPath(new URL("./schema.sql", import.meta.url));
    const schema = await readFile(schemaPath, "utf8");
    for (const statement of schema.split(";").map((part) => part.trim()).filter(Boolean)) {
      await connection.query(statement);
    }
  } finally {
    await connection.end();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  migrate().then(
    () => console.log("Database schema is up to date"),
    (error) => {
      console.error("Database migration failed:", error);
      process.exitCode = 1;
    },
  );
}
