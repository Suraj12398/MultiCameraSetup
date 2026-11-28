import { createReadStream } from "node:fs";
import { existsSync, readFileSync } from "node:fs";
import { mkdir, statfs } from "node:fs/promises";
import { join } from "node:path";
import Fastify from "fastify";
import fastifyStatic from "@fastify/static";
import { Server as SocketServer } from "socket.io";
import type { CameraUpdate, Health, ReviewUpdate } from "@local-review/shared-types";
import { CameraStore } from "./storage/camera-store.js";
import { config } from "./config.js";
import { MediaMTXClient } from "./media/mediamtx-client.js";
import { ReviewStore } from "./review/review-store.js";
import { ReviewService } from "./review/review-service.js";
import { RetentionManager } from "./recording/retention.js";
import { SegmentLocks } from "./recording/segment-window.js";

const app = Fastify({
  logger: true,
  https: {
    key: readFileSync(config.keyPath),
    cert: readFileSync(config.certPath),
  },
  bodyLimit: 1_048_576,
});

const io = new SocketServer(app.server, { cors: { origin: true } });
const cameras = new CameraStore();
const reviews = new ReviewStore();
const media = new MediaMTXClient();
const locks = new SegmentLocks();
const reviewService = new ReviewService(media, reviews, () => cameras.list().map((camera) => ({
  ...camera,
  status: "offline" as const,
  connectUrl: "",
  streamUrl: "",
})), locks, {
  emit: (event: string, payload: ReviewUpdate) => io.emit(event, payload),
});
const retention = new RetentionManager(locks, () => cameras.list().map((camera) => ({
  ...camera,
  status: "offline" as const,
  connectUrl: "",
  streamUrl: "",
})));

function requestOrigin(request: { headers: Record<string, string | string[] | undefined> }): string {
  const origin = request.headers.origin;
  if (typeof origin === "string") return origin;
  const referer = request.headers.referer;
  if (typeof referer === "string") {
    try { return new URL(referer).origin; } catch { /* use configured default */ }
  }
  return config.publicBaseUrl;
}

async function cameraView(origin: string) {
  return media.getCameras(cameras.list(), origin);
}

app.get("/api/health", async (): Promise<Health> => {
  let mediamtx: Health["mediamtx"] = "unavailable";
  let diskFreeBytes = 0;
  try {
    await media.getPaths();
    mediamtx = "connected";
  } catch { /* report degraded health */ }
  try {
    const disk = await statfs(config.storageDir);
    diskFreeBytes = Number(disk.bavail) * Number(disk.bsize);
  } catch { /* storage may not be mounted */ }
  return {
    status: mediamtx === "connected" && diskFreeBytes > 0 ? "ok" : "degraded",
    mediamtx,
    diskFreeBytes,
    checkedAt: new Date().toISOString(),
  };
});

app.get("/api/cameras", async (request) => cameraView(requestOrigin(request)));

app.post<{ Body: { name?: string } }>("/api/cameras", async (request, reply) => {
  try {
    if (request.body?.name !== undefined && (typeof request.body.name !== "string" || request.body.name.trim().length > 48)) {
      return reply.code(400).send({ error: "Camera name must be 1–48 characters." });
    }
    await cameras.add(request.body?.name);
    return reply.code(201).send(await cameraView(requestOrigin(request)));
  } catch (error) {
    return reply.code(409).send({ error: error instanceof Error ? error.message : "Could not add camera." });
  }
});

app.patch<{ Params: { id: string }; Body: { name?: string } }>("/api/cameras/:id", async (request, reply) => {
  const name = request.body?.name;
  if (typeof name !== "string" || !name.trim() || name.trim().length > 48) {
    return reply.code(400).send({ error: "Camera name must be 1–48 characters." });
  }
  try {
    await cameras.rename(request.params.id, name);
    const snapshot = await cameraView(requestOrigin(request));
    io.emit("camera:snapshot", snapshot);
    return snapshot;
  } catch {
    return reply.code(404).send({ error: "Camera not found." });
  }
});

app.get<{ Params: { id: string } }>("/api/cameras/:id", async (request, reply) => {
  const camera = (await cameraView(requestOrigin(request))).find((item) => item.id === request.params.id);
  return camera ? camera : reply.code(404).send({ error: "Camera not found." });
});

app.post<{ Params: { id: string }; Body: { width?: number; height?: number; frameRate?: number; codec?: string } }>("/api/cameras/:id/stream-info", async (request, reply) => {
  const { width, height, frameRate, codec } = request.body ?? {};
  if (!Number.isInteger(width) || !Number.isInteger(height) || width! < 1 || height! < 1 || width! > 7680 || height! > 4320 || (frameRate !== undefined && (!Number.isFinite(frameRate) || frameRate <= 0 || frameRate > 120)) || (codec !== undefined && !["H264", "VP8"].includes(codec))) {
    return reply.code(400).send({ error: "Invalid camera track settings." });
  }
  try {
    await cameras.updateStreamInfo(request.params.id, { width: width!, height: height!, frameRate, codec });
    return reply.code(204).send();
  } catch {
    return reply.code(404).send({ error: "Camera not found." });
  }
});

app.get("/api/reviews", async () => reviews.list());
app.get<{ Params: { id: string } }>("/api/reviews/:id", async (request, reply) => {
  const review = reviews.get(request.params.id);
  return review ? review : reply.code(404).send({ error: "Review not found." });
});

app.post<{ Body: { durationSeconds?: number } }>("/api/reviews", async (request, reply) => {
  if (request.body?.durationSeconds !== 300 && request.body?.durationSeconds !== 600) {
    return reply.code(400).send({ error: "Choose a 5-minute or 10-minute review." });
  }
  try {
    return reply.code(202).send(await reviewService.create(request.body.durationSeconds));
  } catch (error) {
    request.log.error(error);
    return reply.code(503).send({ error: "Could not start the review export." });
  }
});

app.get<{ Params: { id: string; cameraId: string } }>("/api/reviews/:id/files/:cameraId", async (request, reply) => {
  const review = reviews.get(request.params.id);
  const result = review?.results.find((item) => item.cameraId === request.params.cameraId && item.fileName);
  if (!review || !result?.fileName) return reply.code(404).send({ error: "Review file not found." });
  const folderName = `${review.requestedAt.replace(/[:.]/g, "-")}_${review.id.slice(0, 8)}`;
  const filePath = join(config.recordingsDir, folderName, result.fileName);
  if (!existsSync(filePath)) return reply.code(404).send({ error: "Review file is missing." });
  reply.type("video/mp4").header("Content-Disposition", `inline; filename="${result.fileName}"`);
  return reply.send(createReadStream(filePath));
});

const webDist = join(config.projectRoot, "apps/web/dist");
if (existsSync(webDist)) {
  await app.register(fastifyStatic, { root: webDist, prefix: "/" });
}
app.setNotFoundHandler(async (request, reply) => {
  if (request.method === "GET" && !request.url.startsWith("/api/") && existsSync(join(webDist, "index.html"))) {
    return reply.type("text/html").send(createReadStream(join(webDist, "index.html")));
  }
  return reply.code(404).send({ error: "Not found." });
});

await mkdir(config.storageDir, { recursive: true });
await mkdir(config.bufferDir, { recursive: true });
await mkdir(config.recordingsDir, { recursive: true });
await cameras.initialize();
for (const camera of cameras.list()) await mkdir(join(config.bufferDir, camera.path), { recursive: true });
await reviews.initialize();
retention.start();

const poller = setInterval(async () => {
  for (const socket of io.sockets.sockets.values()) {
    try {
      socket.emit("camera:snapshot", await cameraView(requestOrigin({ headers: socket.handshake.headers })));
    } catch (error) {
      app.log.warn({ err: error }, "Could not refresh camera status");
    }
  }
}, 2_000);
poller.unref();

io.on("connection", async (socket) => {
  try {
    socket.emit("camera:snapshot", await cameraView(requestOrigin({ headers: socket.handshake.headers })));
    socket.emit("review:snapshot", { reviews: reviews.list() });
  } catch (error) {
    socket.emit("server:error", { message: error instanceof Error ? error.message : "Status unavailable." });
  }
});

app.addHook("onClose", async () => {
  clearInterval(poller);
  retention.stop();
  io.close();
});

await app.listen({ host: config.host, port: config.port });
app.log.info(`Dashboard available at ${config.publicBaseUrl}`);
