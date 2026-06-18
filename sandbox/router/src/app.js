import express from "express";
import morgan from "morgan";
import { createProxyMiddleware } from "http-proxy-middleware";
import http from "http";
import { createProxyServer } from "httpxy";
import { refreshTTL } from "./config/redis.js"; // Import the Redis TTL refresh function

const app = express();

app.use(morgan("combined")); // Log incoming requests

app.get("/api/status/healthz", (req, res) => {
  res.status(200).json({ status: "ok" }); // Health check endpoint
});

app.get("/api/status/readyz", (req, res) => {
  res.status(200).json({ status: "ready" }); // Readiness check endpoint
});

const proxies = {};
const agentProxies = {};

const wsProxy = createProxyServer({ changeOrigin: true });
wsProxy.on("error", (err, req, socket) => {
  socket?.destroy();
});

function getProxy(sandboxId) {
  if (!proxies[sandboxId]) {
    proxies[sandboxId] = createProxyMiddleware({
      target: `http://sandbox-service-${sandboxId}`,
      changeOrigin: true,
    });
  }
  return proxies[sandboxId];
}

function getAgentProxy(sandboxId) {
  if (!agentProxies[sandboxId]) {
    agentProxies[sandboxId] = createProxyMiddleware({
      target: `http://sandbox-service-${sandboxId}:3000`, // Proxy to the agent port
      changeOrigin: true,
    });
  }
  return agentProxies[sandboxId];
}

app.use(async (req, res, next) => {
  const host = req.headers.host;
  const sandboxId = host.split(".")[0]; // Extract sandbox ID from subdomain
  const target = `http://sandbox-service-${sandboxId}`; // Construct target URL

  await refreshTTL(sandboxId); // Refresh the TTL in Redis on each request

  if (host.split(".")[1] === "agent") {
    return getAgentProxy(sandboxId)(req, res, next);
  } else if (host.split(".")[1] === "preview") {
    return getProxy(sandboxId)(req, res, next);
  }
});

// Create the HTTP server explicitly
const server = http.createServer(app);

server.on("upgrade", (req, socket, head) => {
  const host = req.headers.host;
  const sandboxId = host.split(".")[0]; // Extract sandbox ID from subdomain
  const type = host.split(".")[1]; // Determine if it's agent or preview

  console.log(`WS upgrade request for sandbox: ${sandboxId}, type: ${type}`);

  socket.on("error", () => socket.destroy()); // guard against EPIPE during live pipe

  if (type === "agent") {
    wsProxy
      .ws(
        req,
        socket,
        { target: `http://sandbox-service-${sandboxId}:3000` },
        head,
      )
      .catch(() => socket.destroy());
  } else if (type === "preview") {
    wsProxy
      .ws(req, socket, { target: `http://sandbox-service-${sandboxId}` }, head)
      .catch(() => socket.destroy());
  } else {
    socket.destroy(); // Close the connection if the subdomain is not recognized
  }
});

export default server; // Export the server instance for use in server.js
