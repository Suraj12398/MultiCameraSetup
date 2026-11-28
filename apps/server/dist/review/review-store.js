import { join } from "node:path";
import { config } from "../config.js";
import { readJson, writeJsonAtomic } from "../storage/json-file.js";
export class ReviewStore {
    filePath = join(config.storageDir, "reviews.json");
    reviews = new Map();
    async initialize() {
        const loaded = await readJson(this.filePath, []);
        for (const review of loaded) {
            if (review.status === "queued" || review.status === "running") {
                review.status = "failed";
                review.error = "The server restarted before this export completed.";
            }
            this.reviews.set(review.id, review);
        }
        await this.persist();
    }
    get(id) {
        const review = this.reviews.get(id);
        return review && structuredClone(review);
    }
    list() {
        return [...this.reviews.values()]
            .sort((a, b) => b.requestedAt.localeCompare(a.requestedAt))
            .map((review) => structuredClone(review));
    }
    async save(review) {
        this.reviews.set(review.id, structuredClone(review));
        await this.persist();
    }
    async persist() {
        await writeJsonAtomic(this.filePath, this.list());
    }
}
//# sourceMappingURL=review-store.js.map