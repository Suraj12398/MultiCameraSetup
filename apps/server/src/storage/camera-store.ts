import { randomUUID } from "node:crypto";
import { join } from "node:path";
import type { Camera } from "@local-review/shared-types";
import { config } from "../config.js";
import { readJson, writeJsonAtomic } from "./json-file.js";

type StoredCamera = Pick<Camera, "id" | "name" | "path" | "updatedAt" | "width" | "height" | "frameRate" | "codec">;

export class CameraStore {
  private readonly filePath = join(config.storageDir, "cameras.json");
  private cameras: StoredCamera[] = [];

  async initialize(): Promise<void> {
    this.cameras = await readJson(this.filePath, [
      { id: "cam-01", name: "Camera 1", path: "cam-01", updatedAt: new Date().toISOString() },
      { id: "cam-02", name: "Camera 2", path: "cam-02", updatedAt: new Date().toISOString() },
    ] satisfies StoredCamera[]);
    await this.persist();
  }

  list(): StoredCamera[] {
    return this.cameras.map((camera) => ({ ...camera }));
  }

  get(id: string): StoredCamera | undefined {
    const camera = this.cameras.find((candidate) => candidate.id === id);
    return camera && { ...camera };
  }

  async rename(id: string, name: string): Promise<StoredCamera> {
    const camera = this.cameras.find((candidate) => candidate.id === id);
    if (!camera) throw new Error("Camera not found");
    camera.name = name.trim();
    camera.updatedAt = new Date().toISOString();
    await this.persist();
    return { ...camera };
  }

  async add(name?: string): Promise<StoredCamera> {
    if (this.cameras.length >= config.maxCameras) throw new Error("The four-camera limit has been reached");
    const id = `cam-${randomUUID().slice(0, 8)}`;
    const camera = {
      id,
      name: name?.trim() || `Camera ${this.cameras.length + 1}`,
      path: id,
      updatedAt: new Date().toISOString(),
    };
    this.cameras.push(camera);
    await this.persist();
    return { ...camera };
  }

  async updateStreamInfo(id: string, info: { width: number; height: number; frameRate?: number; codec?: string }): Promise<StoredCamera> {
    const camera = this.cameras.find((candidate) => candidate.id === id);
    if (!camera) throw new Error("Camera not found");
    camera.width = info.width;
    camera.height = info.height;
    camera.frameRate = info.frameRate;
    camera.codec = info.codec;
    camera.updatedAt = new Date().toISOString();
    await this.persist();
    return { ...camera };
  }

  private async persist(): Promise<void> {
    await writeJsonAtomic(this.filePath, this.cameras);
  }
}
