export interface Mp4Joiner {
    join(parts: string[], destination: string): Promise<void>;
}
export declare class FfmpegJoiner implements Mp4Joiner {
    private readonly ffmpegPath;
    constructor(ffmpegPath?: string);
    join(parts: string[], destination: string): Promise<void>;
}
