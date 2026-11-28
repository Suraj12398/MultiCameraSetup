import type { Camera, Review, ReviewUpdate } from "@local-review/shared-types";
import type { MediaPath, RecordingSegment } from "../media/mediamtx-client.js";
import { SegmentLocks } from "../recording/segment-window.js";
import { type Mp4Joiner } from "./ffmpeg-joiner.js";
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
export declare class ReviewService {
    private readonly media;
    private readonly reviews;
    private readonly cameras;
    private readonly locks;
    private readonly events;
    private readonly options;
    private readonly joiner;
    private readonly jobs;
    constructor(media: ReviewMediaClient, reviews: ReviewRepository, cameras: () => Camera[], locks: SegmentLocks, events: ReviewEvents, options?: ReviewServiceOptions, joiner?: Mp4Joiner);
    create(requestedDurationSeconds: 300 | 600): Promise<Review>;
    settle(): Promise<void>;
    private process;
    private exportForCamera;
    private codecFor;
    private writeReviewMetadata;
    private saveAndEmit;
    private emit;
}
