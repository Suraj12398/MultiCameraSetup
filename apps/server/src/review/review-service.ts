import { randomUUID } from "node:crypto";
import { mkdir, mkdtemp, rm, statfs, unlink } from "node:fs/promises";
import { join } from "node:path";
import type { Camera, Review, ReviewCameraResult, ReviewUpdate } from "@local-review/shared-types";
import { config } from "../config.js";
import type { MediaPath, RecordingSegment } from "../media/mediamtx-client.js";
import { writeJsonAtomic } from "../storage/json-file.js";
import { SegmentLocks, selectAvailableWindow } from "../recording/segment-window.js";
import { FfmpegJoiner, type Mp4Joiner } from "./ffmpeg-joiner.js";

export interface ReviewEvents {
  emit(event: "review:update", payload: ReviewUpdate): void;
}

export interface ReviewMediaClient {
  listSegments(path: string): Promise<RecordingSegment[]>;
  exportMp4(path: string, start: Date, durationSeconds: number, destination: string): Promise<void>;
  getPaths(): Promise<MediaPath[]>;
}

export interface ReviewRepository {
  get(id: string): Review | undefined;
  list(): Review[];
  save(review: Review): Promise<void>;
}

export interface ReviewServiceOptions {
  recordingsDir: string;
  storageDir: string;
  coverageWaitMs: number;
}

export class ReviewService {
  private readonly jobs = new Set<Promise<void>>();

  constructor(
    private readonly media: ReviewMediaClient,
    private readonly reviews: ReviewRepository,
    private readonly cameras: () => Camera[],
    private readonly locks: SegmentLocks,
    private readonly events: ReviewEvents,
    private readonly options: ReviewServiceOptions = {
      recordingsDir: config.recordingsDir,
      storageDir: config.storageDir,
      coverageWaitMs: config.exportCoverageWaitMs,
    },
    private readonly joiner: Mp4Joiner = new FfmpegJoiner(config.ffmpegPath),
  ) {}

  async create(requestedDurationSeconds: 300 | 600): Promise<Review> {
    const review: Review = {
      id: randomUUID(),
      requestedAt: new Date().toISOString(),
      requestedDurationSeconds,
      status: "queued",
      results: [],
    };
    await this.reviews.save(review);
    this.emit(review);
    const job = new Promise<void>((resolve) => setImmediate(resolve))
      .then(() => this.process(review))
      .finally(() => this.jobs.delete(job));
    this.jobs.add(job);
    return structuredClone(review);
  }

  async settle(): Promise<void> {
    await Promise.all([...this.jobs]);
  }

  private async process(review: Review): Promise<void> {
    review.status = "running";
    await this.saveAndEmit(review);
    const cameras = this.cameras();
    review.results = await Promise.all(cameras.map((camera) => this.exportForCamera(review, camera)));
    const successes = review.results.filter((result) => result.status === "completed").length;
    const partials = review.results.filter((result) => result.status === "partial").length;
    review.status = successes === cameras.length && cameras.length > 0
      ? "completed"
      : successes + partials > 0 ? "partial" : "failed";
    if (review.status === "failed") review.error = "No camera had exportable footage.";
    await this.writeReviewMetadata(review);
    await this.saveAndEmit(review);
  }

  private async exportForCamera(review: Review, camera: Camera): Promise<ReviewCameraResult> {
    const requestEnd = Date.parse(review.requestedAt);
    const requestStart = requestEnd - review.requestedDurationSeconds * 1_000;
    const deadline = Date.now() + this.options.coverageWaitMs;
    let segments: RecordingSegment[] = [];
    let window = undefined as ReturnType<typeof selectAvailableWindow>;
    const activePath = await this.media.getPaths()
      .then((paths) => paths.some((path) => path.name === camera.path && path.ready))
      .catch(() => false);

    do {
      try {
        segments = await this.media.listSegments(camera.path);
        window = selectAvailableWindow(segments, new Date(requestStart), new Date(requestEnd));
      } catch (error) {
        if (Date.now() >= deadline) {
          if (!window) throw error;
          break;
        }
      }
      if (window && window.end.getTime() >= requestEnd - 250) break;
      if (!activePath) break;
      if (Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 750));
    } while (Date.now() < deadline);

    if (!window) {
      return {
        cameraId: camera.id,
        cameraName: camera.name,
        actualDurationSeconds: 0,
        status: "failed",
        error: "No completed recording segments were available for this camera.",
      };
    }

    const release = this.locks.acquireRange(camera.path, window.start, window.end);
    const folderName = `${review.requestedAt.replace(/[:.]/g, "-")}_${review.id.slice(0, 8)}`;
    const reviewDir = join(this.options.recordingsDir, folderName);
    const fileName = `${camera.id}.mp4`;
    const destination = join(reviewDir, fileName);
    try {
      await mkdir(reviewDir, { recursive: true });
      if (window.spans.length === 1) {
        await this.media.exportMp4(camera.path, window.spans[0].start, window.spans[0].durationSeconds, destination);
      } else {
        const partDir = await mkdtemp(join(reviewDir, ".export-parts-"));
        try {
          const parts: string[] = [];
          for (const [index, span] of window.spans.entries()) {
            const part = join(partDir, `part-${String(index).padStart(3, "0")}.mp4`);
            await this.media.exportMp4(camera.path, span.start, span.durationSeconds, part);
            parts.push(part);
          }
          await this.joiner.join(parts, destination);
        } finally {
          await rm(partDir, { recursive: true, force: true });
        }
      }
      const availableDuration = window.durationSeconds;
      const result: ReviewCameraResult = {
        cameraId: camera.id,
        cameraName: camera.name,
        fileName,
        actualStart: window.start.toISOString(),
        actualEnd: window.end.toISOString(),
        actualDurationSeconds: availableDuration,
        codec: await this.codecFor(camera.path) || camera.codec,
        resolution: camera.width && camera.height ? `${camera.width}×${camera.height}` : undefined,
        frameRate: camera.frameRate,
        status: availableDuration + 0.5 >= review.requestedDurationSeconds ? "completed" : "partial",
      };
      return result;
    } catch (error) {
      await unlink(destination).catch(() => undefined);
      return {
        cameraId: camera.id,
        cameraName: camera.name,
        actualDurationSeconds: 0,
        status: "failed",
        error: error instanceof Error ? error.message : "Export failed.",
      };
    } finally {
      release();
    }
  }

  private async codecFor(path: string): Promise<string | undefined> {
    try {
      const mediaPath = (await this.media.getPaths()).find((item) => item.name === path);
      return mediaPath?.tracks?.join(", ");
    } catch {
      return undefined;
    }
  }

  private async writeReviewMetadata(review: Review): Promise<void> {
    const disk = await statfs(this.options.storageDir).catch(() => undefined);
    const metadata = {
      reviewId: review.id,
      reviewRequestTimestamp: review.requestedAt,
      requestedDurationSeconds: review.requestedDurationSeconds,
      exportCompletionStatus: review.status,
      cameras: review.results.map((result) => ({
        cameraId: result.cameraId,
        displayName: result.cameraName,
        actualDurationSeconds: result.actualDurationSeconds,
        actualStart: result.actualStart,
        actualEnd: result.actualEnd,
        fileName: result.fileName,
        codec: result.codec,
        resolution: result.resolution,
        frameRate: result.frameRate,
        status: result.status,
        error: result.error,
      })),
      diskFreeBytes: disk ? Number(disk.bavail) * Number(disk.bsize) : undefined,
    };
    const folderName = `${review.requestedAt.replace(/[:.]/g, "-")}_${review.id.slice(0, 8)}`;
    const reviewDir = join(this.options.recordingsDir, folderName);
    await mkdir(reviewDir, { recursive: true });
    await writeJsonAtomic(join(reviewDir, "metadata.json"), metadata);
  }

  private async saveAndEmit(review: Review): Promise<void> {
    await this.reviews.save(review);
    this.emit(review);
  }

  private emit(review: Review): void {
    this.events.emit("review:update", { review: structuredClone(review) });
  }
}
