import express from "express";
import multer from "multer";
import { spawn } from "node:child_process";
import { createServer as createViteServer } from "vite";
import { existsSync } from "node:fs";
import { readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";

const app = express();
const port = Number(process.env.PORT) || 5173;
const workerPort = Number(process.env.LOCAL_TTS_PORT) || port + 1;
const isProduction = process.env.NODE_ENV === "production";
const projectRoot = path.dirname(fileURLToPath(import.meta.url));
const defaultAudioPath = path.join(
  projectRoot,
  "ElevenLabs_2026-12-22T19_17_09_André - Natural excitement_pvc_s50_sim75_v4.mp3",
);
const workerUrl = `http://127.0.0.1:${workerPort}`;
const pythonPath =
  process.env.LOCAL_TTS_PYTHON || path.join(projectRoot, ".venv", "bin", "python");
const workerScript = path.join(projectRoot, "src", "local_tts_worker.py");
const allowedAudioExtensions = new Set([".mp3", ".wav", ".flac"]);
let localWorker;
let workerStart;
let vite;

function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

const upload = multer({
  storage: multer.diskStorage({
    destination: tmpdir(),
    filename: (_req, file, callback) => {
      callback(null, `${randomUUID()}${path.extname(file.originalname).toLowerCase()}`);
    },
  }),
  limits: { fileSize: 25 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, callback) => {
    const extension = path.extname(file.originalname).toLowerCase();
    if (!allowedAudioExtensions.has(extension)) {
      callback(httpError(415, "Use um arquivo de áudio MP3, WAV ou FLAC."));
      return;
    }
    callback(null, true);
  },
});

async function startLocalWorker() {
  if (!existsSync(pythonPath)) {
    throw httpError(
      503,
      "O motor local ainda não foi instalado. No terminal, execute: npm run setup:tts",
    );
  }

  const child = spawn(pythonPath, [workerScript], {
    cwd: projectRoot,
    env: { ...process.env, LOCAL_TTS_PORT: String(workerPort) },
    stdio: ["ignore", "ignore", "pipe"],
  });
  localWorker = child;
  child.stderr.on("data", (chunk) => process.stderr.write(`[local-tts] ${chunk}`));
  child.on("error", (error) => {
    console.error("Não foi possível iniciar o motor de voz local.", error);
  });
  child.on("exit", (code, signal) => {
    if (localWorker === child) {
      localWorker = null;
      workerStart = null;
    }
    if (code && code !== 0) {
      console.error(`Motor de voz local encerrou (código ${code}, sinal ${signal}).`);
    }
  });

  const deadline = Date.now() + 30000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw httpError(
        503,
        "O motor local não iniciou. Confira a instalação com: npm run setup:tts",
      );
    }
    try {
      const response = await fetch(`${workerUrl}/health`);
      if (response.ok) return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 250));
      continue;
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }

  child.kill();
  throw httpError(503, "O motor local demorou para iniciar. Tente novamente.");
}

function ensureLocalWorker() {
  if (!workerStart) {
    workerStart = startLocalWorker().catch((error) => {
      workerStart = null;
      throw error;
    });
  }
  return workerStart;
}

app.post("/api/speech", upload.single("reference_audio"), async (req, res, next) => {
  try {
    const text = req.body?.text;
    if (typeof text !== "string" || !text.trim()) {
      throw httpError(400, "Digite um texto antes de gerar o áudio.");
    }
    if (text.length > 10000) {
      throw httpError(400, "O texto não pode ultrapassar 10.000 caracteres.");
    }

    await ensureLocalWorker();
    const response = await fetch(`${workerUrl}/synthesize`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        text,
        speed: Number(req.body.speed) || 1,
        reference_audio: req.file?.path || defaultAudioPath,
      }),
      signal: AbortSignal.timeout(30 * 60 * 1000),
    });

    if (!response.ok) {
      const errorBody = await response.json();
      res.status(response.status).json(errorBody);
      return;
    }

    res
      .status(200)
      .type("wav")
      .set("cache-control", "no-store")
      .set("content-disposition", 'attachment; filename="voz-studio-narracao.wav"')
      .send(Buffer.from(await response.arrayBuffer()));
  } catch (error) {
    next(error);
  } finally {
    if (req.file?.path) {
      try {
        await rm(req.file.path, { force: true });
      } catch (error) {
        console.error("Não foi possível remover o áudio temporário.", error);
      }
    }
  }
});

if (isProduction) {
  const distPath = path.join(projectRoot, "dist");
  app.use(express.static(distPath));
  app.get("/{*splat}", async (_req, res, next) => {
    try {
      res.type("html").send(await readFile(path.join(distPath, "index.html")));
    } catch (error) {
      next(error);
    }
  });
} else {
  vite = await createViteServer({
    configFile: path.join(projectRoot, "vite.config.js"),
    server: { middlewareMode: true },
    appType: "custom",
  });
  app.use(vite.middlewares);
  app.get("/{*splat}", async (req, res, next) => {
    if (!req.accepts("html")) return next();
    try {
      const html = await readFile(path.join(projectRoot, "index.html"), "utf8");
      res.type("html").send(await vite.transformIndexHtml(req.originalUrl, html));
    } catch (error) {
      next(error);
    }
  });
}

app.use((error, _req, res, _next) => {
  console.error(error);
  let status = Number(error.status) || 500;
  let detail = status < 500 ? error.message : "Não foi possível gerar o áudio local.";
  if (error instanceof multer.MulterError && error.code === "LIMIT_FILE_SIZE") {
    status = 413;
    detail = "O áudio de referência excede o limite de 25 MB.";
  }
  res.status(status).json({ detail });
});

const server = app.listen(port, "127.0.0.1", () => {
  console.log(`Voz Studio disponível em http://localhost:${port}`);
});

function stopServer() {
  localWorker?.kill("SIGTERM");
  if (vite) void vite.close();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 5000).unref();
}

process.once("SIGINT", stopServer);
process.once("SIGTERM", stopServer);
