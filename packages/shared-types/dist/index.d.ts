export type CameraStatus = "offline" | "live";
export interface Camera {
    id: string;
    name: string;
    path: string;
    status: CameraStatus;
    connectUrl: string;
    streamUrl: string;
    updatedAt: string;
    width?: number;
    height?: number;
    frameRate?: number;
    codec?: string;
}
export type ReviewStatus = "queued" | "running" | "completed" | "partial" | "failed";
export interface ReviewCameraResult {
    cameraId: string;
    cameraName: string;
    fileName?: string;
    actualStart?: string;
    actualEnd?: string;
    actualDurationSeconds: number;
    codec?: string;
    resolution?: string;
    frameRate?: number;
    status: "completed" | "partial" | "failed";
    error?: string;
}
export interface Review {
    id: string;
    requestedAt: string;
    requestedDurationSeconds: 300 | 600;
    status: ReviewStatus;
    results: ReviewCameraResult[];
    error?: string;
}
export interface Health {
    status: "ok" | "degraded";
    mediamtx: "connected" | "unavailable";
    diskFreeBytes: number;
    checkedAt: string;
}
export interface CameraUpdate {
    cameraId: string;
    name: string;
    status: CameraStatus;
}
export interface ReviewUpdate {
    review: Review;
}
