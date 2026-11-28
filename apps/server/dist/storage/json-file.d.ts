export declare function readJson<T>(filePath: string, fallback: T): Promise<T>;
export declare function writeJsonAtomic(filePath: string, value: unknown): Promise<void>;
