import assert from "node:assert/strict";
import test from "node:test";
import { FfmpegJoiner } from "./ffmpeg-joiner.js";

test("explains how to configure FFmpeg when a disjoint review needs a join", async () => {
  const joiner = new FfmpegJoiner("/no/such/ffmpeg-binary");
  await assert.rejects(joiner.join(["part-1.mp4", "part-2.mp4"], "review.mp4"), /Install FFmpeg or set FFMPEG_PATH/);
});
