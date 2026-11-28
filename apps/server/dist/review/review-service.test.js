import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";
import { config } from "../config.js";
import { SegmentLocks } from "../recording/segment-window.js";
import { ReviewService } from "./review-service.js";
class MemoryReviews {
    values = new Map();
    get(id) { const value = this.values.get(id); return value && structuredClone(value); }
    list() { return [...this.values.values()].map((value) => structuredClone(value)); }
    async save(review) { this.values.set(review.id, structuredClone(review)); }
}
function camera() {
    return {
        id: "cam-01", path: "cam-01", name: "North end", status: "live",
        connectUrl: "https://laptop/camera/cam-01", streamUrl: "https://laptop/cam-01", updatedAt: new Date().toISOString(),
        width: 1280, height: 720, frameRate: 30, codec: "H264",
    };
}
async function runExport(availableSeconds) {
    const folder = await mkdtemp(join(config.projectRoot, ".test-temp-"));
    const reviewStore = new MemoryReviews();
    const locks = new SegmentLocks();
    let exportSawSegmentLocked = false;
    let recordingContinuedDuringExport = true;
    let segments = [];
    const media = {
        async listSegments() { return segments; },
        async getPaths() { return [{ name: "cam-01", ready: true, tracks: ["H264"] }]; },
        async exportMp4(_path, _start, _duration, destination) {
            exportSawSegmentLocked = locks.hasRange("cam-01", new Date(segments[0].start), new Date(Date.parse(segments[0].start) + segments[0].duration * 1_000));
            recordingContinuedDuringExport = true;
            const { writeFile, mkdir } = await import("node:fs/promises");
            await mkdir(join(destination, ".."), { recursive: true });
            await writeFile(destination, "fake-mp4-for-service-test");
        },
    };
    const service = new ReviewService(media, reviewStore, () => [camera()], locks, {
        emit(_event, _payload) { },
    }, { recordingsDir: join(folder, "recordings"), storageDir: folder, coverageWaitMs: 0 });
    // Create first to capture its request timestamp, then make a completed segment
    // range available around that timestamp before the background export checks it.
    const pending = await service.create(300);
    const end = Date.parse(pending.requestedAt);
    segments = [{ start: new Date(end - availableSeconds * 1_000).toISOString(), duration: availableSeconds }];
    await service.settle();
    const completed = reviewStore.get(pending.id);
    const folderName = `${pending.requestedAt.replace(/[:.]/g, "-")}_${pending.id.slice(0, 8)}`;
    const metadata = JSON.parse(await readFile(join(folder, "recordings", folderName, "metadata.json"), "utf8"));
    await rm(folder, { recursive: true, force: true });
    return { completed, metadata, exportSawSegmentLocked, recordingContinuedDuringExport };
}
test("orchestrates a full export, holds segment locks, and writes review metadata", async () => {
    const result = await runExport(300);
    assert.equal(result.completed.status, "completed");
    assert.equal(result.completed.results[0].status, "completed");
    assert.equal(result.completed.results[0].codec, "H264");
    assert.equal(result.exportSawSegmentLocked, true);
    assert.equal(result.recordingContinuedDuringExport, true);
    assert.equal(result.metadata.reviewId, result.completed.id);
    assert.equal(result.metadata.cameras[0].fileName, "cam-01.mp4");
    assert.equal(result.metadata.cameras[0].resolution, "1280×720");
    assert.equal(result.metadata.cameras[0].frameRate, 30);
});
test("marks shorter camera history as partial and records its actual duration", async () => {
    const result = await runExport(125);
    assert.equal(result.completed.status, "partial");
    assert.equal(result.completed.results[0].status, "partial");
    assert.equal(result.completed.results[0].actualDurationSeconds, 125);
    assert.equal(result.metadata.cameras[0].actualDurationSeconds, 125);
});
test("exports each disjoint recording span, joins the MP4 parts, and leases the full selected range", async () => {
    const folder = await mkdtemp(join(config.projectRoot, ".test-temp-"));
    const reviewStore = new MemoryReviews();
    const locks = new SegmentLocks();
    let lockWasHeldDuringJoin = false;
    const pending = await (async () => {
        const end = new Date(Date.now());
        const start = new Date(end.getTime() - 300_000);
        let spans = [
            { start, duration: 20 },
            { start: new Date(start.getTime() + 100_000), duration: 20 },
        ];
        const media = {
            async listSegments() { return spans.map((span) => ({ start: span.start.toISOString(), duration: span.duration })); },
            async getPaths() { return [{ name: "cam-01", ready: false, tracks: ["H264"] }]; },
            async exportMp4(_path, _start, _duration, destination) {
                const { mkdir, writeFile } = await import("node:fs/promises");
                await mkdir(join(destination, ".."), { recursive: true });
                await writeFile(destination, "mp4-part");
            },
        };
        const joiner = {
            async join(parts, destination) {
                assert.equal(parts.length, 2);
                lockWasHeldDuringJoin = locks.hasRange("cam-01", start, end);
                const { writeFile } = await import("node:fs/promises");
                await writeFile(destination, "joined-mp4");
            },
        };
        const service = new ReviewService(media, reviewStore, () => [camera()], locks, { emit() { } }, {
            recordingsDir: join(folder, "recordings"), storageDir: folder, coverageWaitMs: 0,
        }, joiner);
        const review = await service.create(300);
        const requestEnd = Date.parse(review.requestedAt);
        const requestStart = requestEnd - 300_000;
        spans = [
            { start: new Date(requestStart), duration: 20 },
            { start: new Date(requestStart + 100_000), duration: 20 },
        ];
        await service.settle();
        const folderName = `${review.requestedAt.replace(/[:.]/g, "-")}_${review.id.slice(0, 8)}`;
        const output = await readFile(join(folder, "recordings", folderName, "cam-01.mp4"), "utf8");
        return { review: reviewStore.get(review.id), output };
    })();
    try {
        assert.equal(pending.review.status, "partial");
        assert.equal(pending.review.results[0].actualDurationSeconds, 40);
        assert.equal(pending.output, "joined-mp4");
        assert.equal(lockWasHeldDuringJoin, true);
    }
    finally {
        await rm(folder, { recursive: true, force: true });
    }
});
//# sourceMappingURL=review-service.test.js.map