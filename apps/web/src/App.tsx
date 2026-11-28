import { useCallback, useEffect, useState } from "react";
import type { ReactNode } from "react";
import { io } from "socket.io-client";
import { QRCodeSVG } from "qrcode.react";
import type { Camera, Health, Review, ReviewUpdate } from "@local-review/shared-types";
import { api } from "./api.js";
import CameraTile from "./components/CameraTile.js";
import CameraPage from "./components/CameraPage.js";

function routeCameraId(): string | undefined {
  const match = window.location.pathname.match(/^\/camera\/([^/]+)\/?$/);
  if (!match) return undefined;
  try { return decodeURIComponent(match[1]); } catch { return undefined; }
}

export default function App() {
  const cameraId = routeCameraId();
  return cameraId ? <CameraPage id={cameraId} /> : <Dashboard />;
}

function Dashboard() {
  const [cameras, setCameras] = useState<Camera[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [health, setHealth] = useState<Health>();
  const [modal, setModal] = useState<{ kind: "connect"; camera: Camera } | { kind: "review" }>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [selectedVideo, setSelectedVideo] = useState<string>();

  const reload = useCallback(async () => {
    const [nextCameras, nextReviews, nextHealth] = await Promise.all([
      api.cameras(), api.reviews(), api.health(),
    ]);
    setCameras(nextCameras);
    setReviews(nextReviews);
    setHealth(nextHealth);
  }, []);

  useEffect(() => {
    void reload().catch((error: unknown) => setNotice(error instanceof Error ? error.message : "Dashboard unavailable."));
    const socket = io();
    socket.on("camera:snapshot", (value: Camera[]) => setCameras(value));
    socket.on("review:update", ({ review }: ReviewUpdate) => setReviews((previous) => upsertReview(previous, review)));
    socket.on("review:snapshot", ({ reviews: value }: { reviews: Review[] }) => setReviews(value));
    socket.on("connect", () => setNotice(""));
    socket.on("connect_error", () => setNotice("Lost connection to the laptop service. Reconnecting…"));
    const healthTimer = window.setInterval(() => void api.health().then(setHealth).catch(() => undefined), 8_000);
    return () => { socket.close(); window.clearInterval(healthTimer); };
  }, [reload]);

  async function rename(camera: Camera, name: string) {
    try {
      setCameras(await api.renameCamera(camera.id, name));
      setNotice("");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not rename camera.");
    }
  }

  async function addCamera() {
    try {
      setCameras(await api.addCamera());
      setNotice("Camera added. Scan its connection code with another phone.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not add camera.");
    }
  }

  async function saveReview(duration: 300 | 600) {
    setBusy(true);
    try {
      const review = await api.createReview(duration);
      setReviews((previous) => upsertReview(previous, review));
      setModal(undefined);
      setNotice(`${duration / 60}-minute review started. Recording continues during export.`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not start the review export.");
    } finally {
      setBusy(false);
    }
  }

  const liveCount = cameras.filter((camera) => camera.status === "live").length;

  return <div className="dashboard-shell">
    <header className="topbar">
      <a href="/" className="brand"><span className="brand-mark">CR</span><span>COURTSIDE <b>REVIEW</b></span></a>
      <nav className="top-nav"><a className="nav-active" href="#cameras">Live cameras</a><a href="#reviews">Saved reviews</a></nav>
      <div className="system-state"><span className={`state-lamp ${health?.status === "ok" ? "good" : ""}`} />
        {health?.status === "ok" ? "LOCAL SYSTEM READY" : "CHECK SYSTEM"}
      </div>
    </header>

    <main className="dashboard-main">
      <section className="hero-row">
        <div className="hero-copy">
          <p className="eyebrow"><span className="eyebrow-line" /> LIVE MATCH DESK</p>
          <h1>Every angle.<br /><em>Every moment.</em></h1>
          <p className="hero-description">A live view from the ground. Capture the play, then review it while the cameras keep rolling.</p>
          <div className="camera-count"><span className="count-icon">▦</span><strong>{String(liveCount).padStart(2, "0")}</strong><span>of {String(cameras.length).padStart(2, "0")} cameras live</span></div>
        </div>
        <div className="hero-action-panel">
          <div className="record-indicator"><span className={`record-dot ${liveCount ? "pulsing" : ""}`} />{liveCount ? "BUFFER ACTIVE" : "AWAITING CAMERAS"}</div>
          <p>Save the last five or ten minutes from every camera.</p>
          <button className="button button-primary save-review" onClick={() => setModal({ kind: "review" })}>
            <span className="save-icon">◉</span> Save review <span className="button-arrow">↗</span>
          </button>
          <span className="action-footnote">Recording stays on while your review saves.</span>
        </div>
      </section>

      {notice && <div className="notice-bar" role="status"><span>i</span>{notice}<button aria-label="Dismiss" onClick={() => setNotice("")}>×</button></div>}

      <section className="section-block" id="cameras">
        <div className="section-heading">
          <div><p className="eyebrow">THE COURT, LIVE</p><h2>Camera deck <span className="section-count">{String(cameras.length).padStart(2, "0")}</span></h2></div>
          <div className="section-heading-right"><span className="refresh-label"><i /> Live status updates automatically</span>
            {cameras.length < 4 && <button className="button button-outline add-camera" onClick={() => void addCamera()}>＋ Add camera</button>}
          </div>
        </div>
        {cameras.length ? <div className="camera-grid">
          {cameras.map((camera) => <CameraTile key={camera.id} camera={camera} onRename={rename} onConnect={(item) => setModal({ kind: "connect", camera: item })} />)}
        </div> : <div className="loading-card">Loading camera deck…</div>}
        <div className="deck-note"><span className="note-mark">✳</span><span>Position phones high and steady for the clearest view of the play.</span><span className="note-right">LOCAL WI-FI · NO CLOUD</span></div>
      </section>

      <section className="section-block review-section" id="reviews">
        <div className="section-heading">
          <div><p className="eyebrow">THE MOMENTS THAT MATTER</p><h2>Saved reviews <span className="section-count">{String(reviews.length).padStart(2, "0")}</span></h2></div>
          <span className="section-subtitle">Stored on this laptop</span>
        </div>
        {reviews.length ? <div className="review-list">
          {reviews.map((review) => <article className="review-row" key={review.id}>
            <div className="review-date"><span className="review-calendar">▦</span><div><strong>{new Date(review.requestedAt).toLocaleDateString([], { month: "short", day: "2-digit" })}</strong><small>{new Date(review.requestedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</small></div></div>
            <div className="review-summary"><strong>{review.requestedDurationSeconds / 60}-minute review</strong><span>{review.results.length} camera{review.results.length === 1 ? "" : "s"} · {review.status === "running" || review.status === "queued" ? "Saving footage…" : review.status === "failed" ? review.error || "Export failed" : review.results.map((item) => `${item.cameraName}: ${formatDuration(item.actualDurationSeconds)}`).join(" · ")}</span></div>
            <div className={`review-state ${review.status}`}><span />{review.status.toUpperCase()}</div>
            <div className="review-controls">
              {review.results.filter((result) => result.fileName).map((result) => <button className="review-play" key={result.cameraId} onClick={() => setSelectedVideo(`/api/reviews/${review.id}/files/${result.cameraId}`)} title={`Play ${result.cameraName}`}>
                ▶ <span>{result.cameraName}</span>
              </button>)}
            </div>
          </article>)}
        </div> : <div className="empty-reviews"><span className="empty-film">▣</span><strong>Your saved plays will show up here.</strong><span>When a moment happens, save the last five or ten minutes to review it from every live camera.</span></div>}
      </section>
    </main>

    <footer className="app-footer"><span>COURTSIDE REVIEW <b>·</b> LOCAL SPORTS VIDEO</span><span>ALL FOOTAGE STAYS ON THIS LAPTOP</span></footer>

    {modal?.kind === "connect" && <Modal onClose={() => setModal(undefined)}>
      <div className="connect-modal">
        <p className="eyebrow">PHONE CAMERA SETUP</p><h2>Connect {modal.camera.name}</h2>
        <p>Scan this code on a phone connected to the same Wi-Fi. Keep Safari or Chrome open while streaming.</p>
        <div className="qr-frame"><QRCodeSVG value={modal.camera.connectUrl} size={220} level="M" includeMargin /></div>
        <code className="camera-url">{modal.camera.connectUrl}</code>
        <button className="button button-outline copy-link" onClick={() => void navigator.clipboard.writeText(modal.camera.connectUrl).then(() => setNotice("Camera link copied."))}>Copy camera link</button>
      </div>
    </Modal>}

    {modal?.kind === "review" && <Modal onClose={() => setModal(undefined)}>
      <div className="review-modal">
        <p className="eyebrow">SAVE A MOMENT</p><h2>How far back?</h2>
        <p>Choose the footage window to save from each camera. The live buffer keeps recording during export.</p>
        <div className="duration-choices">
          <button disabled={busy} onClick={() => void saveReview(300)}><span className="duration-number">05</span><span><strong>Last 5 minutes</strong><small>Quick review</small></span><b>↗</b></button>
          <button disabled={busy} onClick={() => void saveReview(600)}><span className="duration-number">10</span><span><strong>Last 10 minutes</strong><small>Full review</small></span><b>↗</b></button>
        </div>
        <span className="modal-footnote">{busy ? "Starting export…" : "You’ll see each camera clip in Saved reviews when it’s ready."}</span>
      </div>
    </Modal>}

    {selectedVideo && <Modal onClose={() => setSelectedVideo(undefined)}>
      <div className="video-modal"><video src={selectedVideo} controls autoPlay playsInline /><a href={selectedVideo} download className="button button-outline">Download MP4</a></div>
    </Modal>}
  </div>;
}

function Modal({ children, onClose }: { children: ReactNode; onClose: () => void }) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);
  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="modal-card" role="dialog" aria-modal="true"><button className="modal-close" onClick={onClose} aria-label="Close">×</button>{children}</section>
  </div>;
}

function upsertReview(list: Review[], review: Review): Review[] {
  return [review, ...list.filter((item) => item.id !== review.id)].sort((a, b) => b.requestedAt.localeCompare(a.requestedAt));
}

function formatDuration(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const remainder = Math.round(seconds % 60);
  return minutes ? `${minutes}m ${String(remainder).padStart(2, "0")}s` : `${remainder}s`;
}
