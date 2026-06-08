import express from "express";
import morgan from "morgan";
import { createProxyMiddleware } from "http-proxy-middleware";

const app = express();

app.use(morgan("combined")); // Log incoming requests

app.get("/api/status/healthz", (req, res) => {
  res.status(200).json({ status: "ok" }); // Health check endpoint
});

app.get("/api/status/readyz", (req, res) => {
  res.status(200).json({ status: "ready" }); // Readiness check endpoint
});

const proxies = {};

function getProxy(sandboxId) {
  if (!proxies[sandboxId]) {
    proxies[sandboxId] = createProxyMiddleware({
      target: `http://sandbox-service-${sandboxId}`,
      changeOrigin: true,
      ws: true, // Enable WebSocket proxying
    });
  }
  return proxies[sandboxId];
}

app.use((req, res, next) => {
  const host = req.headers.host;
  const sandboxId = host.split(".")[0]; // Extract sandbox ID from subdomain
  const target = `http://sandbox-service-${sandboxId}`; // Construct target URL

  return getProxy(sandboxId)(req, res, next);
});

export default app;
