import express from "express";
import { apiRouter } from "./routes/index.js";
import { errorHandler } from "./middleware/error-handler.js";
import { notFoundHandler } from "./middleware/not-found.js";
import { env } from "./config/env.js";
import { PortalRepository } from "./portals/repository.js";
import { PaystackService } from "./portals/paystack.js";
export const app = express();
app.disable("x-powered-by");
const paystackWebhook = new PaystackService(new PortalRepository());
app.post(
  "/api/v1/payments/paystack/webhook",
  express.raw({ type: "application/json", limit: "256kb" }),
  async (request, response) => {
    if (!Buffer.isBuffer(request.body)) {
      response.status(400).json({
        error: {
          code: "INVALID_WEBHOOK_BODY",
          message: "A JSON request body is required.",
        },
      });
      return;
    }
    try {
      response.status(200).json({
        data: await paystackWebhook.webhook(
          request.body,
          request.get("x-paystack-signature"),
          request.get("paystack-signature"),
        ),
      });
    } catch (error) {
      const code = error instanceof Error ? error.message : "";
      const status =
        code === "INVALID_PAYSTACK_SIGNATURE"
          ? 401
          : code === "PAYMENTS_NOT_CONFIGURED"
            ? 503
            : code === "PAYSTACK_REQUEST_FAILED"
              ? 502
              : code === "PAYSTACK_TRANSACTION_MISMATCH"
                ? 400
                : error instanceof SyntaxError
                  ? 400
                  : 500;
      response.status(status).json({
        error: {
          code: status === 401 ? code : "WEBHOOK_PROCESSING_FAILED",
          message:
            status === 401
              ? "Invalid Paystack signature."
              : "Unable to process Paystack webhook.",
        },
      });
    }
  },
);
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
    response.setHeader(
      "Access-Control-Allow-Methods",
      "GET, POST, PUT, OPTIONS",
    );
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
