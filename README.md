# Courtside Review

Local, browser-based multi-camera sports recording and instant review. Phones
publish camera video to MediaMTX over WebRTC; the laptop dashboard displays
each feed and saves a separate MP4 review per camera. Footage stays on the
laptop.

## Current implementation

- React dashboard and phone camera page share one app.
- Fastify and Socket.IO provide camera names/status, health, and review APIs.
- MediaMTX handles WebRTC ingest, live reads, fMP4 recording, and time-range
  playback.
- The server keeps a rolling ten-minute segment window and leases selected time
  ranges while a review export runs.
- Review exports continue in the background while MediaMTX keeps recording.
- Reviews and metadata are stored under `storage/recordings/`.
- Camera slots start at two and can be increased to four from the dashboard.

The MediaMTX JavaScript publisher and reader are vendored from v1.21.4 under
MediaMTX's MIT license; see [the vendor notice](./apps/web/src/media/vendor/NOTICE.md).
MediaMTX itself is MIT licensed. H.264 is encoded by the phone's browser/device.
FFmpeg is used only when a review includes separated recording windows; it joins
the MP4 files with stream copy and does not re-encode video. FFmpeg is not
bundled. Install it separately and ensure the selected build and its enabled
codecs meet your distribution and licensing requirements. H.264 patent
obligations can depend on jurisdiction and use; check those separately if
distributing this as a commercial product.

## Requirements

- Node.js 24 LTS or newer LTS, npm, and Python 3 for the optional certificate
  download helper.
- MediaMTX v1.21.4 or compatible, placed in the repository root as `mediamtx`.
- Laptop and phones on the same Wi-Fi network. Disable access-point client
  isolation and allow inbound TCP `5173`/`8443`, TCP/UDP `8189`, and TCP `8889`.
- Reserve the laptop's Wi-Fi IP in the router. The checked-in configuration
  currently uses `192.168.1.41`; change it if the laptop gets another address.

## First-time setup

1. Install Node.js and MediaMTX. The MediaMTX binary is a local runtime and is
   ignored by Git. Download the release for the laptop's OS and architecture
   from [MediaMTX releases](https://github.com/bluenviron/mediamtx/releases),
   then place the `mediamtx` executable in this folder.
2. Create HTTPS certificates for the laptop's reachable IP (and any local
   hostname you will use):

   ```sh
   ./create-local-cert.sh 192.168.1.41
   ```

   This creates `certs/server.crt`, `certs/server.key`, and the public root
   certificate at `cert-transfer/rootCA.cer`. Keep `certs/rootCA.key` private.
3. Install and trust `cert-transfer/rootCA.cer` on every phone that will use
   the camera page. To download it over the local Wi-Fi, run this in another
   terminal:

   ```sh
   python3 -m http.server 8765 --bind 0.0.0.0 --directory cert-transfer
   ```

   Open `http://192.168.1.41:8765/rootCA.cer` on the phone. On iPhone, install
   the downloaded profile, then enable full SSL trust under **Settings →
   General → About → Certificate Trust Settings**. On Android, install it as a
   CA certificate in the device's security settings. Stop the certificate
   download server after setup.
4. Confirm `webrtcAdditionalHosts` and `webrtcAllowOrigins` in
   [mediamtx.yml](./mediamtx.yml) match the laptop's Wi-Fi IP and dashboard
   ports. The allowed origins include ports `5173` (development) and `8443`
   (production). Install app dependencies:

   ```sh
   npm install
   ```

## Run in development

```sh
npm run dev
```

This starts MediaMTX, the HTTPS Fastify API on port `8443`, and the HTTPS Vite
server on port `5173`. Open `https://192.168.1.41:5173` on the laptop. Scan a
camera QR code with the phone; the camera page requests permission and begins
publishing to MediaMTX. Choose the rear camera and keep the page open while the
phone streams.

The app prefers H.264, 1280×720, 30 FPS, and 3 Mbps. If the browser does not
advertise H.264, the camera page uses VP8. Browser/device support and actual
track settings vary; the app stores the camera's reported codec, dimensions,
and frame rate. MediaMTX's live status is refreshed every two seconds.

## Build and run

```sh
npm run build
npm start
```

The production dashboard and API are served over HTTPS at
`https://192.168.1.41:8443`. MediaMTX is started alongside the app.

## Save reviews

Use **Save review**, then choose five or ten minutes. The server captures the
request timestamp, waits briefly for the current MediaMTX segment to finalize,
selects available segments per camera, protects them during export, and streams
the requested range from MediaMTX's playback endpoint into MP4 files. The
rolling recording is not paused for export. If a camera has less footage than
requested, its actual available duration is recorded in the review metadata.

The Playback API exports each contiguous MP4 window. If the recording has gaps,
the application joins those windows with FFmpeg (`-c copy`) into one review
file. Install FFmpeg and make it available on `PATH`, or set `FFMPEG_PATH` to
its executable. Metadata includes request time, requested and actual duration,
camera names, resolution and frame rate when reported, codec when available,
file names, and per-camera export status.

## Services and local storage

| Service | Address | Exposure |
| --- | --- | --- |
| Development dashboard | `https://<laptop-ip>:5173` | Local Wi-Fi |
| Production dashboard/API | `https://<laptop-ip>:8443` | Local Wi-Fi |
| MediaMTX WebRTC/WHIP/WHEP | `https://<laptop-ip>:8889` | Local Wi-Fi |
| WebRTC ICE | `<laptop-ip>:8189` UDP and TCP | Local Wi-Fi |
| MediaMTX playback | `http://127.0.0.1:9996` | Laptop only |
| MediaMTX Control API | `http://127.0.0.1:9997` | Laptop only |

Rolling segments are written to `storage/buffer/<camera-path>/`. Permanent
reviews are written to `storage/recordings/<review-time>_<review-id>/`, with a
camera MP4 and `metadata.json`. Generated recordings, certificates, runtimes,
and dependencies are ignored by Git.

## Configuration

The server reads these environment variables:

- `HOST`, `PORT`, `PUBLIC_BASE_URL`
- `WEBRTC_BASE_URL`, `MEDIAMTX_API_URL`, `MEDIAMTX_PLAYBACK_URL`
- `STORAGE_DIR`, `BUFFER_DIR`, `RECORDINGS_DIR`
- `TLS_CERT`, `TLS_KEY`
- `FFMPEG_PATH` (defaults to `ffmpeg`; needed only for reviews spanning recording gaps)
- `RETENTION_MINUTES`, `RETENTION_SWEEP_SECONDS`,
  `EXPORT_COVERAGE_WAIT_SECONDS`

MediaMTX records fMP4 with one-second parts and a 15-second minimum segment.
Actual segment boundaries can extend to include a keyframe. The application
uses MediaMTX's time windows for review selection and leases the full exported
range. Retention reads each recording file's timestamp and modification time;
it skips leased files and only removes expired files with a recognized
MediaMTX filename timestamp.

## Development checks

```sh
npm run typecheck
npm test
npm run build
```

Backend checks cover time-window selection, retention leases, multi-window MP4
export orchestration, partial camera history, and metadata writing. An iPhone
Safari publish session and H.264 ingest have been confirmed on the local
network. Android, simultaneous cameras, reconnect recovery, and long-duration
recording still need device validation before tournament use.

## Known limits

- A specific FFmpeg build is not bundled. Disjoint-span exports fail with a
  clear setup message if FFmpeg is unavailable; single-span exports do not need
  it.
- The laptop IP in `mediamtx.yml` and the certificate must match the actual LAN
  address.
- The current review UI plays saved MP4s in the browser and offers a download;
  opening the operating system's recording folder is not implemented yet.
- Video codec metadata comes from MediaMTX's active path when available. If a
  camera disconnected before export, that field may be unknown.
- Local Wi-Fi throughput, client isolation, and device sleep behavior affect
  reliability; four 2–3 Mbps camera feeds require a strong local access point.
