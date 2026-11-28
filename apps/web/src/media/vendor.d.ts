interface MediaMTXPublisher {
  close(): void;
}

interface MediaMTXReader {
  close(): void;
}

interface Window {
  MediaMTXWebRTCPublisher: new (options: {
    url: string;
    stream: MediaStream;
    videoCodec: string;
    videoBitrate: number;
    audioCodec: string;
    audioBitrate: number;
    audioVoice: boolean;
    onError: (message: string) => void;
    onConnected: () => void;
  }) => MediaMTXPublisher;
  MediaMTXWebRTCReader: new (options: {
    url: string;
    onError: (message: string) => void;
    onTrack: (event: RTCTrackEvent) => void;
  }) => MediaMTXReader;
}
