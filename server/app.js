import express from "express";
import { HttpError } from "./errors.js";
import { authRouter } from "./routes/auth.js";
import { usersRouter } from "./routes/users.js";
import { organizationRouter } from "./routes/organization.js";
import { crmRouter } from "./routes/crm.js";

const app = express();
const allowedOrigin = process.env.FRONTEND_ORIGIN || "http://localhost:5173";

app.disable("x-powered-by");
app.use((req, res, next) => {
  const origin = req.get("origin");
  if (origin === allowedOrigin) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Access-Control-Allow-Credentials", "true");
    res.setHeader("Vary", "Origin");
  }
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,PATCH,DELETE,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Authorization,Content-Type");
  if (req.method === "OPTIONS") return res.sendStatus(204);
  return next();
});
app.use(express.json({ limit: "16kb" }));
app.get("/api/health", (req, res) => {
  res.json({ status: "ok", service: "karobar-erp-api", time: new Date().toISOString() });
});
app.use("/api/auth", authRouter);
app.use("/api", organizationRouter);
app.use("/api", usersRouter);
app.use("/api", crmRouter);
app.use((req, res) => res.status(404).json({ error: "Not found" }));
app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  if (error?.type === "entity.parse.failed") return res.status(400).json({ error: "Invalid JSON request body" });
  if (error instanceof HttpError) return res.status(error.status).json({ error: error.message });
  console.error("API request failed:", error);
  return res.status(500).json({ error: "Internal server error" });
});
export { app };
