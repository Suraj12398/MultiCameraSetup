import { spawn } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
export class FfmpegJoiner {
    ffmpegPath;
    constructor(ffmpegPath = process.env.FFMPEG_PATH || "ffmpeg") {
        this.ffmpegPath = ffmpegPath;
    }
    async join(parts, destination) {
        if (parts.length < 2)
            throw new Error("At least two MP4 parts are required to join a review.");
        const tempDir = await mkdtemp(join(tmpdir(), "courtside-join-"));
        const listPath = join(tempDir, "parts.txt");
        const quote = (value) => `'${value.replace(/'/g, "'\\''")}'`;
        await writeFile(listPath, `${parts.map((part) => `file ${quote(part)}`).join("\n")}\n`);
        try {
            await new Promise((resolve, reject) => {
                const child = spawn(this.ffmpegPath, ["-hide_banner", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", listPath, "-c", "copy", "-movflags", "+faststart", destination], { stdio: ["ignore", "ignore", "pipe"] });
                let stderr = "";
                child.stderr.setEncoding("utf8");
                child.stderr.on("data", (chunk) => { stderr += chunk; });
                child.once("error", (error) => {
                    reject(error.code === "ENOENT"
                        ? new Error(`FFmpeg was not found. Install FFmpeg or set FFMPEG_PATH (currently: ${this.ffmpegPath}).`)
                        : error);
                });
                child.once("close", (code) => {
                    if (code === 0)
                        resolve();
                    else
                        reject(new Error(`FFmpeg could not join the MP4 review parts${stderr.trim() ? `: ${stderr.trim()}` : ` (exit ${code})`}`));
                });
            });
        }
        finally {
            await rm(tempDir, { recursive: true, force: true });
        }
    }
}
//# sourceMappingURL=ffmpeg-joiner.js.map