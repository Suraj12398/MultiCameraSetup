import { useEffect, useRef, useState } from "react";
import type { Camera } from "@local-review/shared-types";
import { api } from "../api.js";
import "../media/vendor/mediamtx-publisher.js";

export default function CameraPage({ id }: { id: string }) {
  const previewRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const publisherRef = useRef<MediaMTXPublisher | null>(null);
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);
  const [camera, setCamera] = useState<Camera>();
  const [state, setState] = useState<"loading" | "ready" | "starting" | "live" | "error">("loading");
  const [error, setError] = useState("");
  const [facingMode, setFacingMode] = useState<"environment" | "user">("environment");
  const [codecLabel, setCodecLabel] = useState("H.264");

  useEffect(() => {
    void api.camera(id).then((value) => {
      setCamera(value);
      setState("ready");
    }).catch((reason: unknown) => {
      setError(reason instanceof Error ? reason.message : "Camera link is not valid.");
      setState("error");
    });
    return () => stopPublishing();
    // Media capture should be stopped when leaving this page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  async function startPublishing() {
    if (!camera) return;
    publisherRef.current?.close();
    publisherRef.current = null;
    for (const track of streamRef.current?.getTracks() ?? []) track.stop();
    streamRef.current = null;
    setError("");
    setState("starting");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: facingMode },
          width: { ideal: 1280 },
          height: { ideal: 720 },
          frameRate: { ideal: 30, max: 30 },
        },
        audio: false,
      });
      if ("wakeLock" in navigator) {
        wakeLockRef.current = await navigator.wakeLock.request("screen").catch(() => null);
      }
      streamRef.current = stream;
      const settings = stream.getVideoTracks()[0]?.getSettings();
      const codecs = RTCRtpSender.getCapabilities?.("video")?.codecs ?? [];
      const selectedCodec = codecs.some((codec) => codec.mimeType.toLowerCase() === "video/h264") ? "h264" : "vp8";
      setCodecLabel(selectedCodec === "h264" ? "H.264" : "VP8 fallback");
      if (settings?.width && settings.height) {
        void api.updateStreamInfo(id, {
          width: settings.width,
          height: settings.height,
          frameRate: settings.frameRate,
          codec: selectedCodec.toUpperCase(),
        }).catch(() => undefined);
      }
      if (previewRef.current) {
        previewRef.current.srcObject = stream;
        await previewRef.current.play();
      }
      publisherRef.current = new window.MediaMTXWebRTCPublisher({
        url: `${camera.streamUrl}/whip`,
        stream,
        videoCodec: selectedCodec,
        videoBitrate: 3000,
        audioCodec: "",
        audioBitrate: 0,
        audioVoice: false,
        onError: (message) => {
          setError(message);
          setState("error");
        },
        onConnected: () => {
          setError("");
          setState("live");
        },
      });
    } catch (reason) {
      for (const track of streamRef.current?.getTracks() ?? []) track.stop();
      streamRef.current = null;
      setError(reason instanceof Error ? reason.message : "Could not start the camera.");
      setState("error");
    }
  }

  function stopPublishing() {
    publisherRef.current?.close();
    publisherRef.current = null;
    void wakeLockRef.current?.release();
    wakeLockRef.current = null;
    for (const track of streamRef.current?.getTracks() ?? []) track.stop();
    streamRef.current = null;
    if (previewRef.current) previewRef.current.srcObject = null;
    setState("ready");
  }

  async function switchCamera() {
    if (state === "live" || state === "starting") stopPublishing();
    setFacingMode((current) => current === "environment" ? "user" : "environment");
  }

  return <main className="mobile-page">
    <header className="mobile-header">
      <a href="/" className="brand compact"><span className="brand-mark">CR</span><span>COURTSIDE <b>REVIEW</b></span></a>
      <span className={`mobile-status ${state === "live" ? "on-air" : ""}`}><i />{state === "live" ? `ON AIR · ${codecLabel}` : "READY"}</span>
    </header>
    <section className="mobile-intro">
      <p className="eyebrow">CAMERA SETUP · {camera?.id.toUpperCase()}</p>
      <h1>{camera?.name || "Connect camera"}</h1>
      <p>Keep this page open while your phone streams to the courtside laptop.</p>
    </section>
    <section className="mobile-preview-shell">
      <video ref={previewRef} className="mobile-preview" autoPlay muted playsInline />
      {state !== "live" && <div className="mobile-preview-overlay">
        <span className="camera-illustration">◉</span>
        <strong>{state === "starting" ? "Starting camera…" : state === "error" ? "Camera could not start" : "Your camera preview"}</strong>
        {state === "error" && <span className="mobile-error">{error}</span>}
      </div>}
    </section>
    {state === "live" ? <div className="mobile-actions">
      <button className="button button-secondary" onClick={() => void switchCamera()}>↻ Switch camera</button>
      <button className="button button-stop" onClick={stopPublishing}><span className="stop-square" /> Stop stream</button>
    </div> : <button className="button button-primary start-camera" disabled={!camera || state === "starting"} onClick={() => void startPublishing()}>
      {state === "starting" ? <span className="spinner" /> : <span>▶</span>}
      {state === "starting" ? "Connecting…" : state === "error" ? "Try again" : "Start streaming"}
    </button>}
    <div className="mobile-tips"><span>●</span><p>Use the rear camera for the best court coverage. Keep the phone plugged in and prevent it from going to sleep.</p></div>
    {state === "error" && <button className="text-button error-retry" onClick={() => void startPublishing()}>Retry connection</button>}
  </main>;
}
