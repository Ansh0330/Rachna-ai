import express from "express";
import morgan from "morgan";
import { createProxyMiddleware } from "http-proxy-middleware";

const app = express();

app.use(morgan("combined")); // Log incoming requests

app.use((req, res, next) => {
  const host = req.headers.host;
  const sandboxId = host.split(".")[0]; // Extract sandbox ID from subdomain
  const target = `http://sandbox-service-${sandboxId}`; // Construct target URL

  return createProxyMiddleware({
    target,
    changeOrigin: true,
    ws: true, // Enable WebSocket proxying
  })(req, res, next);
});

export default app;
