import assert from "node:assert/strict";
import test from "node:test";
import { SegmentLocks, selectAvailableWindow, segmentLockKey } from "./segment-window.js";
function segment(start, duration) {
    return { start: new Date(start).toISOString(), duration };
}
test("selects and clips completed segments to the requested time window", () => {
    const base = Date.parse("2026-11-27T10:00:00.000Z");
    const selected = selectAvailableWindow([
        segment(base + 240_000, 60),
        segment(base, 60),
        segment(base + 60_000, 60),
        segment(base + 120_000, 120),
    ], new Date(base + 30_000), new Date(base + 270_000));
    assert.ok(selected);
    assert.equal(selected.start.getTime(), base + 30_000);
    assert.equal(selected.end.getTime(), base + 270_000);
    assert.equal(selected.spanSeconds, 240);
    assert.equal(selected.durationSeconds, 240);
    assert.equal(selected.segments.length, 4);
});
test("reports gaps as less available footage than elapsed clip time", () => {
    const base = Date.parse("2026-11-27T10:00:00.000Z");
    const selected = selectAvailableWindow([
        segment(base, 30),
        segment(base + 60_000, 30),
    ], new Date(base), new Date(base + 90_000));
    assert.ok(selected);
    assert.equal(selected.spanSeconds, 90);
    assert.equal(selected.durationSeconds, 60);
    assert.deepEqual(selected.spans.map((span) => span.durationSeconds), [30, 30]);
});
test("returns no selection when the camera has no footage in the requested interval", () => {
    const base = Date.parse("2026-11-27T10:00:00.000Z");
    assert.equal(selectAvailableWindow([segment(base, 30)], new Date(base + 60_000), new Date(base + 90_000)), undefined);
});
test("segment leases reference-count overlapping exports and release idempotently", () => {
    const item = segment(Date.now(), 15);
    const key = segmentLockKey("cam-01", item);
    const locks = new SegmentLocks();
    const releaseFirst = locks.acquire([key]);
    const releaseSecond = locks.acquire([key]);
    assert.equal(locks.has(key), true);
    releaseFirst();
    releaseFirst();
    assert.equal(locks.has(key), true);
    releaseSecond();
    assert.equal(locks.has(key), false);
});
test("range leases protect every recording file that overlaps a selected review span", () => {
    const locks = new SegmentLocks();
    const start = new Date("2026-11-27T10:00:00.000Z");
    const end = new Date(start.getTime() + 90_000);
    const release = locks.acquireRange("cam-01", start, end);
    assert.equal(locks.hasRange("cam-01", new Date(start.getTime() + 10_000), new Date(start.getTime() + 25_000)), true);
    assert.equal(locks.hasRange("cam-01", new Date(end.getTime() + 1), new Date(end.getTime() + 10_000)), false);
    release();
    assert.equal(locks.hasRange("cam-01", start, end), false);
});
//# sourceMappingURL=segment-window.test.js.map