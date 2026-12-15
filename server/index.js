import "dotenv/config";
import { pathToFileURL } from "node:url";
import { app } from "./app.js";
import { closeDatabase } from "./db.js";
import { migrate } from "./migrate.js";

export async function startServer() {
  const port = Number(process.env.API_PORT || 3001);

  await migrate();
  const server = app.listen(port, () => {
    console.log(`Karobar ERP API listening on port ${port}`);
  });

  const shutdown = () => {
    server.close(async () => {
      await closeDatabase();
      process.exit(0);
    });
  };

  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  startServer().catch((error) => {
    console.error("Unable to start Karobar ERP API:", error);
    process.exitCode = 1;
  });
}
