import express from "express";
import morgan from "morgan";

const app = express();

// Middleware
app.use(morgan("dev"));
app.use(express.json());

app.get("/api/status/healthz", (req, res) => {
  res.status(200).json({ message: "AI Orchestration API is healthy!" , status: "ok" });
});


export default app;
