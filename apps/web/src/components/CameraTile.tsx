import { useEffect, useRef, useState } from "react";
import type { Camera } from "@local-review/shared-types";
import "../media/vendor/mediamtx-reader.js";

interface Props {
  camera: Camera;
  onRename: (camera: Camera, name: string) => Promise<void>;
  onConnect: (camera: Camera) => void;
}

export default function CameraTile({ camera, onRename, onConnect }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [readerState, setReaderState] = useState<"waiting" | "connecting" | "playing" | "error">("waiting");
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(camera.name);

  useEffect(() => {
    setName(camera.name);
  }, [camera.name]);

  useEffect(() => {
    if (camera.status !== "live") {
      setReaderState("waiting");
      if (videoRef.current) videoRef.current.srcObject = null;
      return;
    }
    setReaderState("connecting");
    const reader = new window.MediaMTXWebRTCReader({
      url: `${camera.streamUrl}/whep`,
      onError: () => setReaderState("error"),
      onTrack: (event) => {
        const video = videoRef.current;
        if (video && event.streams[0]) {
          video.srcObject = event.streams[0];
          void video.play().catch(() => undefined);
          setReaderState("playing");
        }
      },
    });
    return () => reader.close();
  }, [camera.status, camera.streamUrl]);

  async function saveName() {
    const clean = name.trim();
    if (clean && clean !== camera.name) await onRename(camera, clean);
    setEditing(false);
  }

  const hasVideo = readerState === "playing";

  return (
    <article className={`camera-card ${hasVideo ? "is-live" : ""}`}>
      <div className="camera-video-wrap">
        <video ref={videoRef} className="camera-video" autoPlay muted playsInline />
        {!hasVideo && <div className="camera-placeholder">
          <div className="placeholder-icon"><span /></div>
          <strong>{camera.status === "live" ? "Connecting to camera" : "Camera is offline"}</strong>
          <span>{readerState === "error" ? "Retrying connection…" : "Open the camera link on a phone to begin"}</span>
        </div>}
        <div className="video-topline">
          <span className={`status-dot ${camera.status === "live" ? "active" : ""}`} />
          <span>{camera.status === "live" ? "LIVE" : "OFFLINE"}</span>
          {camera.status === "live" && <span className="video-resolution">WEBRTC</span>}
        </div>
        <button className="video-fullscreen" aria-label={`Open ${camera.name} full screen`} onClick={() => videoRef.current?.requestFullscreen?.()}>
          ⛶
        </button>
      </div>
      <div className="camera-card-footer">
        <div className="camera-heading">
          <span className="camera-index">{camera.id.replace("cam-", "CAM ")}</span>
          {editing ? <input
            className="camera-name-input"
            value={name}
            maxLength={48}
            autoFocus
            onChange={(event) => setName(event.target.value)}
            onBlur={() => void saveName()}
            onKeyDown={(event) => { if (event.key === "Enter") void saveName(); if (event.key === "Escape") setEditing(false); }}
          /> : <button className="camera-name" onClick={() => setEditing(true)} title="Rename camera">{camera.name}<span>✎</span></button>}
        </div>
        <button className="connect-button" onClick={() => onConnect(camera)}>
          <span className="qr-mini">▦</span> Connect phone
        </button>
      </div>
    </article>
  );
}
