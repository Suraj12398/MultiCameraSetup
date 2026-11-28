import type { Review } from "@local-review/shared-types";
export declare class ReviewStore {
    private readonly filePath;
    private readonly reviews;
    initialize(): Promise<void>;
    get(id: string): Review | undefined;
    list(): Review[];
    save(review: Review): Promise<void>;
    private persist;
}
