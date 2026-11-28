export function selectAvailableWindow(segments, requestedStart, requestedEnd) {
    const ordered = segments
        .filter((segment) => Number.isFinite(Date.parse(segment.start)) && segment.duration > 0)
        .slice()
        .sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
    const overlaps = ordered.filter((segment) => {
        const segmentStart = Date.parse(segment.start);
        const segmentEnd = segmentStart + segment.duration * 1_000;
        return segmentStart < requestedEnd.getTime() && segmentEnd > requestedStart.getTime();
    });
    if (!overlaps.length)
        return undefined;
    const startMs = Math.max(requestedStart.getTime(), Date.parse(overlaps[0].start));
    const last = overlaps.at(-1);
    const endMs = Math.min(requestedEnd.getTime(), Date.parse(last.start) + last.duration * 1_000);
    if (endMs <= startMs)
        return undefined;
    const intervals = overlaps.map((segment) => [
        Math.max(startMs, Date.parse(segment.start)),
        Math.min(endMs, Date.parse(segment.start) + segment.duration * 1_000),
    ]);
    let coveredMs = 0;
    const spans = [];
    let intervalStart = intervals[0][0];
    let intervalEnd = intervals[0][1];
    for (const [nextStart, nextEnd] of intervals.slice(1)) {
        if (nextStart <= intervalEnd)
            intervalEnd = Math.max(intervalEnd, nextEnd);
        else {
            coveredMs += intervalEnd - intervalStart;
            spans.push({ start: new Date(intervalStart), end: new Date(intervalEnd), durationSeconds: (intervalEnd - intervalStart) / 1_000 });
            intervalStart = nextStart;
            intervalEnd = nextEnd;
        }
    }
    coveredMs += intervalEnd - intervalStart;
    spans.push({ start: new Date(intervalStart), end: new Date(intervalEnd), durationSeconds: (intervalEnd - intervalStart) / 1_000 });
    return {
        start: new Date(startMs),
        end: new Date(endMs),
        spanSeconds: (endMs - startMs) / 1_000,
        durationSeconds: coveredMs / 1_000,
        segments: overlaps,
        spans,
    };
}
export function segmentLockKey(path, segment) {
    return `${path}\u0000${new Date(segment.start).toISOString()}`;
}
export class SegmentLocks {
    counts = new Map();
    ranges = new Map();
    acquire(keys) {
        for (const key of keys)
            this.counts.set(key, (this.counts.get(key) ?? 0) + 1);
        let released = false;
        return () => {
            if (released)
                return;
            released = true;
            for (const key of keys) {
                const count = this.counts.get(key) ?? 0;
                if (count <= 1)
                    this.counts.delete(key);
                else
                    this.counts.set(key, count - 1);
            }
        };
    }
    has(key) {
        return this.counts.has(key);
    }
    acquireRange(path, start, end) {
        const lease = { start: start.getTime(), end: end.getTime() };
        const entries = this.ranges.get(path) ?? [];
        entries.push(lease);
        this.ranges.set(path, entries);
        let released = false;
        return () => {
            if (released)
                return;
            released = true;
            const remaining = (this.ranges.get(path) ?? []).filter((entry) => entry !== lease);
            if (remaining.length)
                this.ranges.set(path, remaining);
            else
                this.ranges.delete(path);
        };
    }
    hasRange(path, start, end) {
        return (this.ranges.get(path) ?? []).some((lease) => lease.start < end.getTime() && lease.end > start.getTime());
    }
}
//# sourceMappingURL=segment-window.js.map