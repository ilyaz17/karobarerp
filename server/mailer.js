import nodemailer from "nodemailer";
import { HttpError } from "./errors.js";

function smtpConfiguration() {
  const host = process.env.SMTP_HOST;
  const from = process.env.SMTP_FROM;
  const port = Number(process.env.SMTP_PORT || 587);
  const secure = process.env.SMTP_SECURE === "true" || port === 465;
  const username = process.env.SMTP_USER;
  const password = process.env.SMTP_PASSWORD;

  if (!host || !from || !Number.isInteger(port) || port < 1 || port > 65535) {
    throw new HttpError(503, "Email delivery is not configured");
  }
  if ((username && !password) || (!username && password)) {
    throw new HttpError(503, "Email delivery credentials are incomplete");
  }
  return { host, from, port, secure, username, password };
}

export function assertSmtpConfiguration() {
  smtpConfiguration();
}

export async function sendEmail({ to, subject, text }) {
  const config = smtpConfiguration();
  const transporter = nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.secure,
    ...(config.username ? { auth: { user: config.username, pass: config.password } } : {}),
  });
  await transporter.sendMail({ from: config.from, to, subject, text });
}

export function frontendUrl(path, token) {
  const origin = process.env.FRONTEND_ORIGIN || "http://localhost:5173";
  return `${origin.replace(/\/$/, "")}${path}?token=${encodeURIComponent(token)}`;
}
