import express from "express";

const app = express();
const PORT = Number(process.env.API_PORT || 3001);

app.use(express.json());

app.get("/api/health", (req, res) => {
  res.json({ status: "ok", service: "karobar-erp-api", time: new Date().toISOString() });
});

app.listen(PORT, () => {
  console.log(`Karobar ERP API listening on port ${PORT}`);
});
