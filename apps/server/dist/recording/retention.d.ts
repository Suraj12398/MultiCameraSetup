import type { Camera } from "@local-review/shared-types";
import type { RecordingSegment } from "../media/mediamtx-client.js";
import { SegmentLocks } from "./segment-window.js";
export declare function expiredSegments(segments: RecordingSegment[], now: Date, retentionMs?: number): RecordingSegment[];
export interface RetentionMediaClient {
}
export declare class RetentionManager {
    private readonly media;
    private readonly locks;
    private readonly cameras;
    private timer;
    constructor(media: RetentionMediaClient, locks: SegmentLocks, cameras: () => Camera[]);
    start(): void;
    stop(): void;
    sweep(now?: Date): Promise<void>;
    private recordingFiles;
}
