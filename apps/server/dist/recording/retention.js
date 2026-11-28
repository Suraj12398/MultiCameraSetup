import { access, readdir, stat, unlink } from "node:fs/promises";
import { join } from "node:path";
import { config } from "../config.js";
export function expiredSegments(segments, now, retentionMs = config.retentionMs) {
    const cutoff = now.getTime() - retentionMs;
    return segments.filter((segment) => Date.parse(segment.start) + segment.duration * 1_000 < cutoff);
}
export class RetentionManager {
    media;
    locks;
    cameras;
    timer;
    constructor(media, locks, cameras) {
        this.media = media;
        this.locks = locks;
        this.cameras = cameras;
    }
    start() {
        this.timer = setInterval(() => void this.sweep().catch((error) => console.error("Retention sweep failed", error)), config.retentionSweepMs);
        this.timer.unref();
        void this.sweep();
    }
    stop() {
        if (this.timer)
            clearInterval(this.timer);
    }
    async sweep(now = new Date()) {
        for (const camera of this.cameras()) {
            try {
                await access(join(config.bufferDir, camera.path));
            }
            catch {
                continue;
            }
            const files = await this.recordingFiles(camera.path);
            if (!files.length)
                continue;
            const cutoff = now.getTime() - config.retentionMs;
            for (const file of files) {
                if (file.endMs >= cutoff || this.locks.hasRange(camera.path, new Date(file.startMs), new Date(file.endMs)))
                    continue;
                await unlink(file.filePath).catch((error) => {
                    if (error.code !== "ENOENT")
                        throw error;
                });
            }
        }
    }
    async recordingFiles(path) {
        const directory = join(config.bufferDir, path);
        let names;
        try {
            names = await readdir(directory);
        }
        catch (error) {
            if (error.code === "ENOENT")
                return [];
            throw error;
        }
        const files = await Promise.all(names.filter((name) => name.endsWith(".mp4")).map(async (name) => {
            const filePath = join(directory, name);
            const metadata = await stat(filePath);
            const startMs = recordingStartFromName(name);
            // Only remove files with a timestamp we can confidently map to the review lease.
            if (startMs === undefined || metadata.mtimeMs <= startMs)
                return undefined;
            return { filePath, startMs, endMs: metadata.mtimeMs };
        }));
        return files.filter((file) => file !== undefined).sort((a, b) => a.endMs - b.endMs);
    }
}
function recordingStartFromName(name) {
    const match = /^(\d{4}-\d{2}-\d{2})_(\d{2})-(\d{2})-(\d{2})-(\d{6})_([+-])(\d{2})(\d{2})\.mp4$/.exec(name);
    if (!match)
        return undefined;
    const [, date, hour, minute, second, micros, sign, offsetHour, offsetMinute] = match;
    const timestamp = `${date}T${hour}:${minute}:${second}.${micros}${sign}${offsetHour}:${offsetMinute}`;
    const parsed = Date.parse(timestamp);
    return Number.isFinite(parsed) ? parsed : undefined;
}
//# sourceMappingURL=retention.js.map