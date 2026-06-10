import express from "express";
import morgan from "morgan";
import fs from "fs";
import path from "path";

const app = express();

const WORKING_DIR = "/workspace";

app.use(morgan("dev"));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.get("/", (req, res) => {
  res
    .status(200)
    .json({ message: "Hello from sandbox agent!", status: "success" });
});

app.get("/list-files", async (req, res) => {
  const listFiles = async (dir, baseDir) => {
    const entries = await fs.promises.readdir(dir, { withFileTypes: true });
    const files = [];
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      const relativePath = path.relative(baseDir, fullPath);
      if (
        entry.isDirectory() &&
        entry.name.startsWith(".") &&
        ["node_modules", "dist"].includes(entry.name)
      ) {
        continue; // Skip hidden directories and specific folders like node_modules and dist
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
        await fs.promises.writeFile(filePath, update.content);
        return {
          [filePath.replace(WORKING_DIR, "")]: "File updated successfully",
        };
      } catch (error) {
        return {
          [filePath.replace(WORKING_DIR, "")]:
            `Error updating file: ${error.message}`,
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

export default app;
