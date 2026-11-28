import type { RecordingSegment } from "../media/mediamtx-client.js";
export interface SelectedWindow {
    start: Date;
    end: Date;
    spanSeconds: number;
    durationSeconds: number;
    segments: RecordingSegment[];
    spans: Array<{
        start: Date;
        end: Date;
        durationSeconds: number;
    }>;
}
export declare function selectAvailableWindow(segments: RecordingSegment[], requestedStart: Date, requestedEnd: Date): SelectedWindow | undefined;
export declare function segmentLockKey(path: string, segment: RecordingSegment): string;
export declare class SegmentLocks {
    private readonly counts;
    private readonly ranges;
    acquire(keys: string[]): () => void;
    has(key: string): boolean;
    acquireRange(path: string, start: Date, end: Date): () => void;
    hasRange(path: string, start: Date, end: Date): boolean;
}
