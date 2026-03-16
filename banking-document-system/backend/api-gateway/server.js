/**
 * ============================================================
 * API GATEWAY — Port 3000
 * ============================================================
 * The single entry point for the Angular frontend.
 * It proxies all requests to the correct downstream microservice.
 *
 * Routes:
 *   /api/documents/* → Upload Service  (port 8080)
 *   /api/status/*    → Upload Service  (port 8080)
 *   /api/qr/*        → QR Service      (port 6000)
 *
 * In production, replace with Nginx or an API Gateway product
 * like Kong, AWS API Gateway, or Traefik.
 * ============================================================
 */

import express from "express";
import cors from "cors";
import morgan from "morgan";
import { createProxyMiddleware } from "http-proxy-middleware";

const app = express();
const PORT = process.env.PORT || 3000;

// ── Middleware ──────────────────────────────────────────────
app.use(cors({ origin: "*" }));
app.use(morgan("dev")); // request logger

// ── Health check (gateway itself) ──────────────────────────
app.get("/health", (_req, res) => {
  res.json({
    service: "API Gateway",
    status: "healthy",
    timestamp: new Date().toISOString(),
    routes: {
      "/api/documents": "Upload Service :8080",
      "/api/qr":        "QR Code Service :6000",
    },
  });
});

// ── Proxy: document upload & status → Upload Service ───────
app.use(
  "/api/documents",
  createProxyMiddleware({
    target: process.env.UPLOAD_SERVICE_URL || "http://localhost:8080",
    changeOrigin: true,
    on: {
      error: (err, _req, res) => {
        console.error("Gateway proxy error (upload-service):", err.message);
        res.status(502).json({ error: "Upload Service unavailable" });
      },
    },
  })
);

// ── Proxy: QR codes → QR Service ───────────────────────────
app.use(
  "/api/qr",
  createProxyMiddleware({
    target: process.env.QR_SERVICE_URL || "http://localhost:6000",
    changeOrigin: true,
    pathRewrite: { "^/api/qr": "/qr" },
    on: {
      error: (err, _req, res) => {
        console.error("Gateway proxy error (qr-service):", err.message);
        res.status(502).json({ error: "QR Service unavailable" });
      },
    },
  })
);

// ── 404 handler ─────────────────────────────────────────────
app.use((_req, res) => {
  res.status(404).json({ error: "Route not found in API Gateway" });
});

// ── Start ───────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`API Gateway running on http://localhost:${PORT}`);
  console.log("  → /api/documents proxied to Upload Service :8080");
  console.log("  → /api/qr proxied to QR Service :6000");
});
