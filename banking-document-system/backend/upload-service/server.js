/**
 * ============================================================
 * UPLOAD SERVICE — Port 8080
 * ============================================================
 * Responsibilities:
 *  1. Accept multipart file uploads (PDF/PNG/JPG ≤ 5MB)
 *  2. Generate a unique documentId (UUID)
 *  3. Store file in local uploads/ folder
 *  4. Insert document record into PostgreSQL (status: pending)
 *  5. Publish message to RabbitMQ: document_upload_queue
 *  6. Expose GET /documents/:id for status polling
 *  7. Expose GET /documents for listing all documents
 *
 * RabbitMQ message published:
 * {
 *   "documentId": "uuid",
 *   "userId": "USER1001",
 *   "filePath": "uploads/xxx.png",
 *   "documentType": "passport"
 * }
 * ============================================================
 */

import express from "express";
import cors from "cors";
import multer from "multer";
import amqplib from "amqplib";
import pg from "pg";
import { v4 as uuidv4 } from "uuid";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 8080;
const RABBITMQ_URL = process.env.RABBITMQ_URL || "amqp://guest:guest@localhost:5672";
const UPLOAD_QUEUE = "document_upload_queue";

// ── PostgreSQL ───────────────────────────────────────────────
const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL ||
    "postgresql://bankuser:bankpass@localhost:5432/bankdocs",
});

async function initDB() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS documents (
      id            VARCHAR(36)  PRIMARY KEY,
      user_id       VARCHAR(255) NOT NULL,
      document_type VARCHAR(100) NOT NULL,
      document_path TEXT         NOT NULL,
      original_name TEXT,
      status        VARCHAR(50)  NOT NULL DEFAULT 'pending',
      verified_at   TIMESTAMP,
      qr_code_path  TEXT,
      failure_reason TEXT,
      created_at    TIMESTAMP    NOT NULL DEFAULT NOW()
    )
  `);
  console.log("Upload Service: Database table ready");
}

// ── Uploads folder ───────────────────────────────────────────
const UPLOADS_DIR = path.join(__dirname, "uploads");
if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });

// ── Multer (file storage + validation) ───────────────────────
const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
  filename: (_req, file, cb) => {
    const uniqueName = `${Date.now()}-${uuidv4()}${path.extname(file.originalname)}`;
    cb(null, uniqueName);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB
  fileFilter: (_req, file, cb) => {
    const allowed = [".pdf", ".png", ".jpg", ".jpeg"];
    const ext = path.extname(file.originalname).toLowerCase();
    if (allowed.includes(ext)) {
      cb(null, true);
    } else {
      cb(new Error("Only PDF, PNG, and JPG files are accepted"));
    }
  },
});

// ── RabbitMQ ─────────────────────────────────────────────────
let rabbitChannel = null;

async function connectRabbitMQ() {
  try {
    const conn = await amqplib.connect(RABBITMQ_URL);
    rabbitChannel = await conn.createChannel();
    await rabbitChannel.assertQueue(UPLOAD_QUEUE, { durable: true });
    console.log("Upload Service: Connected to RabbitMQ");
    conn.on("error", () => { rabbitChannel = null; });
  } catch (err) {
    console.warn("Upload Service: RabbitMQ unavailable:", err.message);
  }
}

async function publishToQueue(queue, message) {
  if (!rabbitChannel) return false;
  rabbitChannel.sendToQueue(
    queue,
    Buffer.from(JSON.stringify(message)),
    { persistent: true } // survives broker restart
  );
  return true;
}

// ── Express app ──────────────────────────────────────────────
const app = express();
app.use(cors());
app.use(express.json());

// Serve uploaded files statically
app.use("/uploads", express.static(UPLOADS_DIR));

// Health check
app.get("/health", (_req, res) =>
  res.json({ service: "Upload Service", status: "healthy" })
);

/**
 * POST /documents/upload
 * Body: multipart/form-data
 *   - file         (required) PDF/PNG/JPG ≤ 5MB
 *   - userId       (optional) defaults to "anonymous"
 *   - documentType (optional) passport | id_card | utility_bill | bank_statement | cv
 */
app.post("/documents/upload", upload.single("file"), async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ success: false, error: "No file uploaded" });
  }

  const documentId = uuidv4();
  const userId = req.body.userId || "anonymous";
  const documentType = req.body.documentType || "unknown";
  const filePath = req.file.path;

  try {
    // 1. Persist to PostgreSQL
    await pool.query(
      `INSERT INTO documents (id, user_id, document_type, document_path, original_name, status)
       VALUES ($1, $2, $3, $4, $5, 'pending')`,
      [documentId, userId, documentType, filePath, req.file.originalname]
    );

    // 2. Publish to RabbitMQ
    const message = { documentId, userId, filePath, documentType };
    const queued = await publishToQueue(UPLOAD_QUEUE, message);

    console.log(`Upload Service: Document ${documentId} received (queued=${queued})`);

    return res.status(201).json({
      success: true,
      documentId,
      message: "Document uploaded and queued for processing",
      status: "pending",
      queued,
    });
  } catch (err) {
    console.error("Upload Service error:", err.message);
    return res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * GET /documents/:id
 * Poll this endpoint to track processing status.
 */
app.get("/documents/:id", async (req, res) => {
  const { id } = req.params;
  try {
    const { rows } = await pool.query(
      "SELECT * FROM documents WHERE id = $1",
      [id]
    );
    if (!rows.length) {
      return res.status(404).json({ error: "Document not found" });
    }
    return res.json(rows[0]);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

/**
 * GET /documents
 * List all documents (most recent first).
 */
app.get("/documents", async (_req, res) => {
  try {
    const { rows } = await pool.query(
      "SELECT * FROM documents ORDER BY created_at DESC LIMIT 50"
    );
    return res.json(rows);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// Multer error handler
app.use((err, _req, res, _next) => {
  if (err.code === "LIMIT_FILE_SIZE") {
    return res.status(400).json({ error: "File exceeds the 5MB size limit" });
  }
  return res.status(400).json({ error: err.message });
});

// ── Start ────────────────────────────────────────────────────
app.listen(PORT, async () => {
  await initDB();
  await connectRabbitMQ();
  console.log(`Upload Service running on http://localhost:${PORT}`);
});
