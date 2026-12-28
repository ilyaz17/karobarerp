import { HttpError } from "./errors.js";

const requests = new Map();
const cleanupTimer = setInterval(() => {
  const now = Date.now();
  for (const [key, timestamps] of requests) {
    const active = timestamps.filter((timestamp) => timestamp > now - 60 * 60 * 1000);
    if (active.length) {
      requests.set(key, active);
    } else {
      requests.delete(key);
    }
  }
}, 60 * 1000);
cleanupTimer.unref();

export function rateLimit({ max, windowMs }) {
  return (req, res, next) => {
    const now = Date.now();
    const key = `${req.baseUrl}${req.path}:${req.ip || "unknown"}`;
    const active = (requests.get(key) || []).filter((timestamp) => timestamp > now - windowMs);
    if (active.length >= max) {
      res.setHeader("Retry-After", String(Math.ceil((active[0] + windowMs - now) / 1000)));
      return next(new HttpError(429, "Too many requests. Please try again later."));
    }
    active.push(now);
    requests.set(key, active);
    return next();
  };
}
