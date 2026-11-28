import { readFileSync } from "node:fs";
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const certDir = env.CERT_DIR || "../../certs";
  return {
    plugins: [react()],
    server: {
      host: "0.0.0.0",
      port: Number(env.VITE_PORT || 5173),
      https: {
        key: readFileSync(`${certDir}/server.key`),
        cert: readFileSync(`${certDir}/server.crt`),
      },
      proxy: {
        "/api": { target: env.API_TARGET || "https://127.0.0.1:8443", changeOrigin: true, secure: false },
        "/socket.io": { target: env.API_TARGET || "https://127.0.0.1:8443", ws: true, secure: false },
      },
    },
  };
});
