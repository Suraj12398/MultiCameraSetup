import assert from "node:assert/strict";
import test from "node:test";
import { expiredSegments } from "./retention.js";
import type { RecordingSegment } from "../media/mediamtx-client.js";

test("retention removes segments only after their end passes the rolling cutoff", () => {
  const now = Date.parse("2026-11-27T10:20:00.000Z");
  const segments: RecordingSegment[] = [
    { start: new Date(now - 700_000).toISOString(), duration: 20 },
    { start: new Date(now - 620_000).toISOString(), duration: 20 },
    { start: new Date(now - 610_000).toISOString(), duration: 20 },
  ];
  const expired = expiredSegments(segments, new Date(now), 600_000);
  assert.equal(expired.length, 1);
  assert.equal(expired[0].start, segments[0].start);
});
