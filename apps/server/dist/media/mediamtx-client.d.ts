import type { Camera } from "@local-review/shared-types";
export interface RecordingSegment {
    start: string;
    duration: number;
    url?: string;
}
export interface MediaPath {
    name: string;
    ready: boolean;
    tracks?: string[];
    readers?: unknown[];
}
export declare class MediaMTXClient {
    getPaths(): Promise<MediaPath[]>;
    getCameras(cameras: ReturnType<CameraStoreLike["list"]>, origin?: string): Promise<Camera[]>;
    listSegments(path: string, start?: Date, end?: Date): Promise<RecordingSegment[]>;
    exportMp4(path: string, start: Date, durationSeconds: number, destination: string): Promise<void>;
    private getJson;
}
type CameraStoreLike = {
    list(): Array<{
        id: string;
        name: string;
        path: string;
        updatedAt: string;
    }>;
};
export {};
