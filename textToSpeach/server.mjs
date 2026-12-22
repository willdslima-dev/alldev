import express from "express";
import { createServer as createViteServer } from "vite";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const app = express();
const port = Number(process.env.PORT) || 5173;
const isProduction = process.env.NODE_ENV === "production";
const projectRoot = path.dirname(fileURLToPath(import.meta.url));
const apiBase = "https://api.elevenlabs.io";

function getApiKey(req, res) {
  const apiKey = req.get("xi-api-key")?.trim();
  if (!apiKey) {
    res.status(401).json({ detail: "Informe sua chave de API da ElevenLabs." });
    return null;
  }
  return apiKey;
}

async function forwardError(upstream, res) {
  const body = await upstream.text();
  res.status(upstream.status);
  res.type(upstream.headers.get("content-type") || "application/json");
  res.send(body || JSON.stringify({ detail: "A solicitação à ElevenLabs falhou." }));
}

app.get("/api/voices", async (req, res) => {
  const apiKey = getApiKey(req, res);
  if (!apiKey) return;

  const upstream = await fetch(`${apiBase}/v2/voices?page_size=100`, {
    headers: { "xi-api-key": apiKey },
  });
  if (!upstream.ok) return forwardError(upstream, res);
  res.json(await upstream.json());
});

app.post(
  "/api/voices/clone",
  express.raw({ type: "multipart/form-data", limit: "25mb" }),
  async (req, res) => {
    const apiKey = getApiKey(req, res);
    if (!apiKey) return;

    const upstream = await fetch(`${apiBase}/v1/voices/add`, {
      method: "POST",
      headers: {
        "xi-api-key": apiKey,
        "content-type": req.get("content-type"),
      },
      body: req.body,
    });
    if (!upstream.ok) return forwardError(upstream, res);
    res.status(upstream.status).json(await upstream.json());
  },
);

app.post("/api/speech/:voiceId", express.json({ limit: "1mb" }), async (req, res) => {
  const apiKey = getApiKey(req, res);
  if (!apiKey) return;

  const { text, model_id, voice_settings } = req.body ?? {};
  if (typeof text !== "string" || !text.trim()) {
    return res.status(400).json({ detail: "Digite um texto antes de gerar o áudio." });
  }

  const voiceId = encodeURIComponent(req.params.voiceId);
  const upstream = await fetch(
    `${apiBase}/v1/text-to-speech/${voiceId}?output_format=mp3_44100_128`,
    {
      method: "POST",
      headers: {
        "xi-api-key": apiKey,
        "content-type": "application/json",
        accept: "audio/mpeg",
      },
      body: JSON.stringify({ text, model_id, voice_settings }),
    },
  );
  if (!upstream.ok) return forwardError(upstream, res);

  res.set("content-type", upstream.headers.get("content-type") || "audio/mpeg");
  res.set("cache-control", "no-store");
  res.send(Buffer.from(await upstream.arrayBuffer()));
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
  const vite = await createViteServer({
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
  const status = error.status === 413 ? 413 : 500;
  res.status(status).json({
    detail:
      status === 413
        ? "O arquivo de referência excede o limite de 25 MB."
        : "Não foi possível concluir a solicitação.",
  });
});

app.listen(port, "127.0.0.1", () => {
  console.log(`Voz Studio disponível em http://localhost:${port}`);
});
