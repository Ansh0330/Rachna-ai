import express from "express";
import morgan from "morgan";
import agentRouter from "./routes/agent.routes.js";

const app = express();

// Middleware
app.use(morgan("dev"));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.get("/api/status/healthz", (req, res) => {
  res
    .status(200)
    .json({ message: "AI Orchestration API is healthy!", status: "ok" });
});

// Routes
app.use("/api/ai", agentRouter);

export default app;
