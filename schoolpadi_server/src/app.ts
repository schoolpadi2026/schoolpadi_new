import express from "express";
import { apiRouter } from "./routes/index.js";
import { errorHandler } from "./middleware/error-handler.js";
import { notFoundHandler } from "./middleware/not-found.js";
import { env } from "./config/env.js";
export const app = express();
app.disable("x-powered-by");
app.use(express.json({ limit: "1mb" }));
app.use("/api/v1", (request, response, next) => {
  const origin = request.get("origin");
  const allowed = env.AUTH_ALLOWED_ORIGINS.split(",").map((value) =>
    value.trim(),
  );
  if (origin && allowed.includes(origin)) {
    response.setHeader("Access-Control-Allow-Origin", origin);
    response.setHeader("Access-Control-Allow-Credentials", "true");
    response.setHeader("Vary", "Origin");
  }
  if (request.method === "OPTIONS") {
    if (!origin || !allowed.includes(origin)) {
      response.sendStatus(403);
      return;
    }
    response.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, OPTIONS");
    response.setHeader(
      "Access-Control-Allow-Headers",
      "Authorization, Content-Type",
    );
    response.sendStatus(204);
    return;
  }
  next();
});
app.use("/api/v1", apiRouter);
app.use("/health", (_request, response) =>
  response.status(200).json({ status: "ok", service: "schoolpadi-server" }),
);
app.use(notFoundHandler);
app.use(errorHandler);
