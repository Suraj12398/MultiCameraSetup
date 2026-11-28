import assert from "node:assert/strict";
import { mkdir, readFile, rm, utimes, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { config } from "../config.js";
import { SegmentLocks } from "./segment-window.js";
import { RetentionManager } from "./retention.js";
test("retention keeps export-locked segments and removes them after the lease releases", async () => {
    const path = `retention-test-${randomUUID()}`;
    const directory = join(config.bufferDir, path);
    const now = Date.now();
    const start = now - 720_000;
    const segmentEnd = start + 15_000;
    const iso = new Date(start).toISOString();
    const timestamp = `${iso.slice(0, 10)}_${iso.slice(11, 19).replaceAll(":", "-")}-${iso.slice(20, 23)}000_+0000`;
    const filePath = join(directory, `${timestamp}.mp4`);
    await mkdir(directory, { recursive: true });
    await writeFile(filePath, "recording segment");
    await utimes(filePath, segmentEnd / 1_000, segmentEnd / 1_000);
    const camera = {
        id: path, path, name: "Retention test", status: "offline", connectUrl: "", streamUrl: "", updatedAt: new Date().toISOString(),
    };
    const locks = new SegmentLocks();
    const release = locks.acquireRange(path, new Date(start), new Date(segmentEnd));
    const manager = new RetentionManager({}, locks, () => [camera]);
    try {
        await manager.sweep(new Date(now));
        assert.equal(await readFile(filePath, "utf8"), "recording segment");
        release();
        await manager.sweep(new Date(now));
        await assert.rejects(readFile(filePath), { code: "ENOENT" });
    }
    finally {
        release();
        await rm(directory, { recursive: true, force: true });
    }
});
//# sourceMappingURL=retention-manager.test.js.map