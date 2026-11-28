import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
const sourceDir = dirname(fileURLToPath(import.meta.url));
export const projectRoot = resolve(sourceDir, "../../..");
const env = process.env;
export const config = {
    projectRoot,
    host: env.HOST || "0.0.0.0",
    port: Number(env.PORT || 8443),
    publicBaseUrl: env.PUBLIC_BASE_URL || "https://192.168.1.41:8443",
    webRtcBaseUrl: env.WEBRTC_BASE_URL || "",
    mediaApiUrl: env.MEDIAMTX_API_URL || "http://127.0.0.1:9997",
    playbackUrl: env.MEDIAMTX_PLAYBACK_URL || "http://127.0.0.1:9996",
    storageDir: resolve(projectRoot, env.STORAGE_DIR || "storage"),
    bufferDir: resolve(projectRoot, env.BUFFER_DIR || "storage/buffer"),
    recordingsDir: resolve(projectRoot, env.RECORDINGS_DIR || "storage/recordings"),
    certPath: resolve(projectRoot, env.TLS_CERT || "certs/server.crt"),
    keyPath: resolve(projectRoot, env.TLS_KEY || "certs/server.key"),
    retentionMs: Number(env.RETENTION_MINUTES || 10) * 60_000,
    retentionSweepMs: Number(env.RETENTION_SWEEP_SECONDS || 15) * 1_000,
    exportCoverageWaitMs: Number(env.EXPORT_COVERAGE_WAIT_SECONDS || 30) * 1_000,
    ffmpegPath: env.FFMPEG_PATH || "ffmpeg",
    maxCameras: 4,
};
//# sourceMappingURL=config.js.map