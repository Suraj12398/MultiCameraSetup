import { randomUUID } from "node:crypto";
import { mkdir, mkdtemp, rm, statfs, unlink } from "node:fs/promises";
import { join } from "node:path";
import { config } from "../config.js";
import { writeJsonAtomic } from "../storage/json-file.js";
import { selectAvailableWindow } from "../recording/segment-window.js";
import { FfmpegJoiner } from "./ffmpeg-joiner.js";
export class ReviewService {
    media;
    reviews;
    cameras;
    locks;
    events;
    options;
    joiner;
    jobs = new Set();
    constructor(media, reviews, cameras, locks, events, options = {
        recordingsDir: config.recordingsDir,
        storageDir: config.storageDir,
        coverageWaitMs: config.exportCoverageWaitMs,
    }, joiner = new FfmpegJoiner(config.ffmpegPath)) {
        this.media = media;
        this.reviews = reviews;
        this.cameras = cameras;
        this.locks = locks;
        this.events = events;
        this.options = options;
        this.joiner = joiner;
    }
    async create(requestedDurationSeconds) {
        const review = {
            id: randomUUID(),
            requestedAt: new Date().toISOString(),
            requestedDurationSeconds,
            status: "queued",
            results: [],
        };
        await this.reviews.save(review);
        this.emit(review);
        const job = new Promise((resolve) => setImmediate(resolve))
            .then(() => this.process(review))
            .finally(() => this.jobs.delete(job));
        this.jobs.add(job);
        return structuredClone(review);
    }
    async settle() {
        await Promise.all([...this.jobs]);
    }
    async process(review) {
        review.status = "running";
        await this.saveAndEmit(review);
        const cameras = this.cameras();
        review.results = await Promise.all(cameras.map((camera) => this.exportForCamera(review, camera)));
        const successes = review.results.filter((result) => result.status === "completed").length;
        const partials = review.results.filter((result) => result.status === "partial").length;
        review.status = successes === cameras.length && cameras.length > 0
            ? "completed"
            : successes + partials > 0 ? "partial" : "failed";
        if (review.status === "failed")
            review.error = "No camera had exportable footage.";
        await this.writeReviewMetadata(review);
        await this.saveAndEmit(review);
    }
    async exportForCamera(review, camera) {
        const requestEnd = Date.parse(review.requestedAt);
        const requestStart = requestEnd - review.requestedDurationSeconds * 1_000;
        const deadline = Date.now() + this.options.coverageWaitMs;
        let segments = [];
        let window = undefined;
        const activePath = await this.media.getPaths()
            .then((paths) => paths.some((path) => path.name === camera.path && path.ready))
            .catch(() => false);
        do {
            try {
                segments = await this.media.listSegments(camera.path);
                window = selectAvailableWindow(segments, new Date(requestStart), new Date(requestEnd));
            }
            catch (error) {
                if (Date.now() >= deadline) {
                    if (!window)
                        throw error;
                    break;
                }
            }
            if (window && window.end.getTime() >= requestEnd - 250)
                break;
            if (!activePath)
                break;
            if (Date.now() < deadline)
                await new Promise((resolve) => setTimeout(resolve, 750));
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
            }
            else {
                const partDir = await mkdtemp(join(reviewDir, ".export-parts-"));
                try {
                    const parts = [];
                    for (const [index, span] of window.spans.entries()) {
                        const part = join(partDir, `part-${String(index).padStart(3, "0")}.mp4`);
                        await this.media.exportMp4(camera.path, span.start, span.durationSeconds, part);
                        parts.push(part);
                    }
                    await this.joiner.join(parts, destination);
                }
                finally {
                    await rm(partDir, { recursive: true, force: true });
                }
            }
            const availableDuration = window.durationSeconds;
            const result = {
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
        }
        catch (error) {
            await unlink(destination).catch(() => undefined);
            return {
                cameraId: camera.id,
                cameraName: camera.name,
                actualDurationSeconds: 0,
                status: "failed",
                error: error instanceof Error ? error.message : "Export failed.",
            };
        }
        finally {
            release();
        }
    }
    async codecFor(path) {
        try {
            const mediaPath = (await this.media.getPaths()).find((item) => item.name === path);
            return mediaPath?.tracks?.join(", ");
        }
        catch {
            return undefined;
        }
    }
    async writeReviewMetadata(review) {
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
    async saveAndEmit(review) {
        await this.reviews.save(review);
        this.emit(review);
    }
    emit(review) {
        this.events.emit("review:update", { review: structuredClone(review) });
    }
}
//# sourceMappingURL=review-service.js.map