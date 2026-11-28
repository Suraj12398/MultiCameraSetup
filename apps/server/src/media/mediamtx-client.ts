import { createWriteStream } from "node:fs";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { Camera } from "@local-review/shared-types";
import { config } from "../config.js";

export interface RecordingSegment {
  start: string;
  duration: number;
  url?: string;
}

export interface MediaPath {
  name: string;
  ready: boolean;
  tracks?: string[];
  readers?: unknown[];
}

interface Page<T> { items?: T[] }

export class MediaMTXClient {
  async getPaths(): Promise<MediaPath[]> {
    const page = await this.getJson<Page<MediaPath>>(`${config.mediaApiUrl}/v3/paths/list`);
    return page.items ?? [];
  }

  async getCameras(cameras: ReturnType<CameraStoreLike["list"]>, origin = config.publicBaseUrl): Promise<Camera[]> {
    let livePaths = new Set<string>();
    try {
      livePaths = new Set((await this.getPaths()).filter((path) => path.ready).map((path) => path.name));
    } catch {
      // A disconnected MediaMTX instance should show cameras offline, not hide the dashboard.
    }
    const requestHost = new URL(origin).hostname;
    const webRtcBaseUrl = config.webRtcBaseUrl || `https://${requestHost}:8889`;
    return cameras.map((camera) => ({
      ...camera,
      status: livePaths.has(camera.path) ? "live" : "offline",
      connectUrl: `${origin.replace(/\/$/, "")}/camera/${encodeURIComponent(camera.id)}`,
      streamUrl: `${webRtcBaseUrl.replace(/\/$/, "")}/${encodeURIComponent(camera.path)}`,
    }));
  }

  async listSegments(path: string, start?: Date, end?: Date): Promise<RecordingSegment[]> {
    const url = new URL("/list", config.playbackUrl);
    url.searchParams.set("path", path);
    if (start) url.searchParams.set("start", start.toISOString());
    if (end) url.searchParams.set("end", end.toISOString());
    return this.getJson<RecordingSegment[]>(url.toString());
  }

  async exportMp4(path: string, start: Date, durationSeconds: number, destination: string): Promise<void> {
    const url = new URL("/get", config.playbackUrl);
    url.searchParams.set("path", path);
    url.searchParams.set("start", start.toISOString());
    url.searchParams.set("duration", durationSeconds.toFixed(3));
    url.searchParams.set("format", "mp4");
    const response = await fetch(url, { signal: AbortSignal.timeout(10 * 60_000) });
    if (!response.ok || !response.body) throw new Error(`MediaMTX export failed (${response.status})`);
    const body = response.body as unknown as import("node:stream/web").ReadableStream;
    await pipeline(Readable.fromWeb(body), createWriteStream(destination, { flags: "wx" }));
  }

  private async getJson<T>(url: string): Promise<T> {
    const response = await fetch(url, { signal: AbortSignal.timeout(5_000) });
    if (!response.ok) throw new Error(`MediaMTX request failed (${response.status})`);
    return (await response.json()) as T;
  }
}

type CameraStoreLike = { list(): Array<{ id: string; name: string; path: string; updatedAt: string }> };
