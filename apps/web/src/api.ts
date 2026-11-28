import type { Camera, Health, Review } from "@local-review/shared-types";

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...options,
    headers: { "Content-Type": "application/json", ...options?.headers },
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || `Request failed (${response.status})`);
  return payload as T;
}

export const api = {
  cameras: () => request<Camera[]>("/api/cameras"),
  camera: (id: string) => request<Camera>(`/api/cameras/${encodeURIComponent(id)}`),
  updateStreamInfo: (id: string, info: { width: number; height: number; frameRate?: number; codec?: string }) => request<void>(`/api/cameras/${encodeURIComponent(id)}/stream-info`, {
    method: "POST", body: JSON.stringify(info),
  }),
  renameCamera: (id: string, name: string) => request<Camera[]>(`/api/cameras/${encodeURIComponent(id)}`, {
    method: "PATCH", body: JSON.stringify({ name }),
  }),
  addCamera: () => request<Camera[]>("/api/cameras", { method: "POST", body: "{}" }),
  reviews: () => request<Review[]>("/api/reviews"),
  createReview: (durationSeconds: 300 | 600) => request<Review>("/api/reviews", {
    method: "POST", body: JSON.stringify({ durationSeconds }),
  }),
  health: () => request<Health>("/api/health"),
};
