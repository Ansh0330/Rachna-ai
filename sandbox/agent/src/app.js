import express from "express";
import morgan from "morgan";
import fs from "fs";
import path from "path";
import { Server } from "socket.io";
import http from "http";
import pty from "node-pty";
import os from "os";
import cors from "cors";

const WORKING_DIR = "/workspace";

const app = express();
const httpServer = http.createServer(app);

app.use(morgan("dev"));
app.use(
  cors({
    methods: ["GET", "POST", "PATCH", "DELETE"],
    origin: "*",
  }),
);

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

const io = new Server(httpServer, {
  cors: {
    origin: "*",
    methods: ["GET", "POST", "PATCH"],
  },
});

app.get("/", (req, res) => {
  res.status(200).json({
    message: "Hello from sandbox agent!",
    status: "success",
  });
});

const shell = process.env.SHELL || "bash";

// Spawn the PTY process
const ptyProcess = pty.spawn(shell, [], {
  name: "xterm-color",
  cols: 80,
  rows: 30,
  cwd: "/workspace",
  env: process.env,
});

ptyProcess.onData((data) => {
  io.emit("terminal-output", data);
});

ptyProcess.onExit(({ exitCode, signal }) => {
  console.log(`PTY process exited with code: ${exitCode}, signal: ${signal}`);
});

io.on("connection", (socket) => {
  console.log("Client connected: " + socket.id);

  socket.on("terminal-input", (data) => {
    ptyProcess.write(data);
  });

  socket.on("disconnect", () => {
    console.log("Client disconnected: " + socket.id);
  });
});



/**
 * @route GET /
 * @description Returns a simple JSON response indicating that the sandbox agent is running.
 * - eg. {
 *    "message": "Hello from sandbox agent!",
 *   "status": "success"
 * }
 */
app.get("/", (req, res) => {
  res
    .status(200)
    .json({ message: "Hello from sandbox agent!", status: "success" });
});

/**
 * @route GET /list-files
 * @description Lists all files in the working directory and its subdirectories. Returns a JSON object with the file paths relative to the working directory. exclude directories like node_modules, .git,dist, etc.
 * - eg. {
 *     "files": [
 *         "file1.txt",
 *         "src/file2.txt",
 *         "src/subdir/file3.txt"
 *     ]
 * }
 */
app.get("/list-files", async (req, res) => {
  const listFiles = async (dir, baseDir) => {
    const entries = await fs.promises.readdir(dir, { withFileTypes: true });
    const files = [];
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      const relativePath = path.relative(baseDir, fullPath);
      if (
        entry.isDirectory() &&
        ["node_modules", ".git", "dist"].includes(entry.name)
      ) {
        continue;
      }
      if (entry.isDirectory()) {
        files.push(...(await listFiles(fullPath, baseDir))); // Recursively list files in subdirectories
      } else {
        files.push(relativePath); // Add relative file path to the list
      }
    }
    return files;
  };

  try {
    const files = await listFiles(WORKING_DIR, WORKING_DIR);
    res.status(200).json({
      message: "Files listed successfully!",
      files,
      status: "success",
    });
  } catch (error) {
    res.status(500).json({
      error: `Error listing files: ${error.message}`,
      status: "error",
    });
  }
});

/**
 * @route GET /read-files
 * @description Reads the content of all files requested in the query parameter 'files' and returns their content as a JSON object.
 * - eg. /read-files?files=file1.txt,/src/file2.txt
 */
app.get("/read-files", async (req, res) => {
  const files = req.query.files;

  if (!files) {
    return res
      .status(400)
      .json({ error: "No files specified", status: "error" });
  }

  const fileList = files.split(",");

  const result = await Promise.all(
    fileList.map(async (file) => {
      const filePath = path.join(WORKING_DIR, file);
      try {
        const content = await fs.promises.readFile(filePath, "utf-8");
        return {
          [filePath.replace(WORKING_DIR, "")]: content,
        };
      } catch (error) {
        return {
          [filePath.replace(WORKING_DIR, "")]:
            `Error reading file: ${error.message}`,
        };
      }
    }),
  );
  res.status(200).json({
    message: "Files read successfully!",
    files: result,
    status: "success",
  });
});

/**
 * @route PATCH /update-files
 * @description Updates the content of files specified in the request body. The request body should container a property 'updates' with a JSON Array of object, each object should have a 'file' property specifying the file path (relative to the working directory) and a 'content' property specifying the new content for the file.
 */
app.patch("/update-files", async (req, res) => {
  const updates = req.body.updates;

  if (!updates || !Array.isArray(updates)) {
    return res.status(400).json({
      error: "No updates specified or invalid format",
      status: "error",
    });
  }

  const results = await Promise.all(
    updates.map(async (update) => {
      const filePath = path.join(WORKING_DIR, update.file);
      try {
        await fs.promises.mkdir(path.dirname(filePath), { recursive: true });
        await fs.promises.writeFile(filePath, update.content, "utf-8");
        return {
          [filePath]: "File updated successfully",
        };
      } catch (error) {
        return {
          [filePath]: `Error updating file: ${error.message}`,
        };
      }
    }),
  );
  res.status(200).json({
    message: "Files updated successfully!",
    files: results,
    status: "success",
  });
});

/**
 * @route POST /create-files
 * @description Creates new files with the content specified in the request body. The request body should contain a property 'files' with a JSON Array of objects, each object should have a 'file' property specifying the file path (relative to the working directory) and a 'content' property specifying the content for the new file.
 */
app.post("/create-files", async (req, res) => {
  const files = req.body.files;
  if (!files || !Array.isArray(files)) {
    return res.status(400).json({
      error: "No files specified or invalid format",
      status: "error",
    });
  }

  const results = await Promise.all(
    files.map(async (fileObj) => {
      const { file, content } = fileObj;
      const filePath = path.join(WORKING_DIR, file);
      try {
        await fs.promises.mkdir(path.dirname(filePath), { recursive: true }); // Ensure the directory exists
        await fs.promises.writeFile(filePath, content, "utf-8");
        return {
          [filePath]: "File created successfully",
        };
      } catch (error) {
        return {
          [filePath]: `Error creating file: ${error.message}`,
        };
      }
    }),
  );
  res.status(200).json({
    message: "Files created successfully!",
    files: results,
    status: "success",
  });
});

export default httpServer;
