/**
 * ============================================================
 * QR CODE SERVICE — Port 6000
 * ============================================================
 * Responsibilities:
 *  1. Consume messages from: verified_document_queue
 *  2. Generate a QR code containing verification proof
 *  3. Save QR code as PNG image in qrcodes/ folder
 *  4. Update PostgreSQL: qr_code_path = <path>
 *  5. Expose GET /qr/:documentId — return QR code as base64
 *
 * QR code payload:
 * {
 *   "documentId": "...",
 *   "userId": "...",
 *   "documentType": "passport",
 *   "verifiedAt": "ISO timestamp",
 *   "status": "verified",
 *   "issuer": "BankVerify System"
 * }
 * ============================================================
 */

import express from "express";
import cors from "cors";
import amqplib from "amqplib";
import QRCode from "qrcode";
import pg from "pg";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 6000;
const RABBITMQ_URL = process.env.RABBITMQ_URL || "amqp://guest:guest@localhost:5672";
const SOURCE_QUEUE = "verified_document_queue";
const MAX_RETRIES = 10;
const RETRY_DELAY = 5000;

// ── QR code storage folder ───────────────────────────────────
const QR_DIR = path.join(__dirname, "qrcodes");
if (!fs.existsSync(QR_DIR)) fs.mkdirSync(QR_DIR, { recursive: true });

// ── PostgreSQL ───────────────────────────────────────────────
const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL ||
    "postgresql://bankuser:bankpass@localhost:5432/bankdocs",
});

// ── QR Generation ─────────────────────────────────────────────
async function generateQR(documentId, userId, documentType, verifiedAt) {
  const payload = JSON.stringify({
    documentId,
    userId,
    documentType,
    verifiedAt,
    status: "verified",
    issuer: "BankVerify System",
    verificationUrl: `https://bankverify.example.com/verify/${documentId}`,
  });

  // Save PNG file
  const pngPath = path.join(QR_DIR, `${documentId}.png`);
  await QRCode.toFile(pngPath, payload, {
    width: 300,
    margin: 2,
    color: { dark: "#1a365d", light: "#ffffff" },
  });

  // Also get base64 for in-memory response
  const base64 = await QRCode.toDataURL(payload, {
    width: 300,
    margin: 2,
    color: { dark: "#1a365d", light: "#ffffff" },
  });

  return { pngPath, base64 };
}

// ── Express API ───────────────────────────────────────────────
const app = express();
app.use(cors());
app.use(express.json());

// Serve QR images statically
app.use("/qrcodes", express.static(QR_DIR));

app.get("/health", (_req, res) =>
  res.json({ service: "QR Code Service", status: "healthy" })
);

/**
 * GET /qr/:documentId
 * Returns QR code as base64 data URI.
 */
app.get("/qr/:documentId", async (req, res) => {
  const { documentId } = req.params;

  try {
    const { rows } = await pool.query(
      "SELECT * FROM documents WHERE id = $1 AND status = 'verified'",
      [documentId]
    );

    if (!rows.length) {
      return res.status(404).json({
        error: "Document not found or not yet verified",
      });
    }

    const doc = rows[0];

    if (!doc.qr_code_path) {
      return res.status(404).json({ error: "QR code not yet generated" });
    }

    const base64 = await QRCode.toDataURL(
      JSON.stringify({
        documentId: doc.id,
        userId: doc.user_id,
        documentType: doc.document_type,
        verifiedAt: doc.verified_at,
        status: "verified",
        issuer: "BankVerify System",
      })
    );

    return res.json({
      success: true,
      documentId: doc.id,
      verifiedAt: doc.verified_at,
      qrCode: base64,
      qrImageUrl: `/qrcodes/${documentId}.png`,
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

app.listen(PORT, () => console.log(`QR Code Service running on http://localhost:${PORT}`));

// ── RabbitMQ Consumer ─────────────────────────────────────────
async function startConsumer() {
  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    try {
      const conn = await amqplib.connect(RABBITMQ_URL);
      const ch = await conn.createChannel();

      await ch.assertQueue(SOURCE_QUEUE, { durable: true });
      ch.prefetch(1);

      console.log(`QR Service: Listening on "${SOURCE_QUEUE}"...`);

      ch.consume(SOURCE_QUEUE, async (msg) => {
        if (!msg) return;

        let data;
        try {
          data = JSON.parse(msg.content.toString());
          console.log(`QR Service: Generating QR for document ${data.documentId}`);

          const { pngPath, base64 } = await generateQR(
            data.documentId,
            data.userId,
            data.documentType,
            data.verifiedAt
          );

          // Update database with QR code path
          await pool.query(
            "UPDATE documents SET qr_code_path = $1 WHERE id = $2",
            [pngPath, data.documentId]
          );

          ch.ack(msg);
          console.log(`QR Service: QR generated → ${pngPath}`);
        } catch (err) {
          console.error("QR Service error:", err.message);
          ch.nack(msg, false, false);
        }
      });

      conn.on("close", () => {
        console.warn("QR Service: Connection closed. Reconnecting...");
        setTimeout(startConsumer, RETRY_DELAY);
      });

      return;
    } catch (err) {
      console.warn(`QR Service: Attempt ${attempt}/${MAX_RETRIES} failed: ${err.message}`);
      if (attempt < MAX_RETRIES) await new Promise((r) => setTimeout(r, RETRY_DELAY));
    }
  }
}

startConsumer();
