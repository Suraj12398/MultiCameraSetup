import { join } from "node:path";
import type { Review } from "@local-review/shared-types";
import { config } from "../config.js";
import { readJson, writeJsonAtomic } from "../storage/json-file.js";

export class ReviewStore {
  private readonly filePath = join(config.storageDir, "reviews.json");
  private readonly reviews = new Map<string, Review>();

  async initialize(): Promise<void> {
    const loaded = await readJson<Review[]>(this.filePath, []);
    for (const review of loaded) {
      if (review.status === "queued" || review.status === "running") {
        review.status = "failed";
        review.error = "The server restarted before this export completed.";
      }
      this.reviews.set(review.id, review);
    }
    await this.persist();
  }

  get(id: string): Review | undefined {
    const review = this.reviews.get(id);
    return review && structuredClone(review);
  }

  list(): Review[] {
    return [...this.reviews.values()]
      .sort((a, b) => b.requestedAt.localeCompare(a.requestedAt))
      .map((review) => structuredClone(review));
  }

  async save(review: Review): Promise<void> {
    this.reviews.set(review.id, structuredClone(review));
    await this.persist();
  }

  private async persist(): Promise<void> {
    await writeJsonAtomic(this.filePath, this.list());
  }
}
