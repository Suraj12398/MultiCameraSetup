import type { Camera } from "@local-review/shared-types";
type StoredCamera = Pick<Camera, "id" | "name" | "path" | "updatedAt" | "width" | "height" | "frameRate" | "codec">;
export declare class CameraStore {
    private readonly filePath;
    private cameras;
    initialize(): Promise<void>;
    list(): StoredCamera[];
    get(id: string): StoredCamera | undefined;
    rename(id: string, name: string): Promise<StoredCamera>;
    add(name?: string): Promise<StoredCamera>;
    updateStreamInfo(id: string, info: {
        width: number;
        height: number;
        frameRate?: number;
        codec?: string;
    }): Promise<StoredCamera>;
    private persist;
}
export {};
