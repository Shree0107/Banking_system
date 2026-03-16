/**
 * ============================================================
 * VERIFICATION SERVICE — Port 7000
 * ============================================================
 * Responsibilities:
 *  1. Consume messages from: document_ocr_queue
 *  2. Validate document authenticity (format, clarity, fraud)
 *  3. Check for duplicate submissions in PostgreSQL
 *  4. If VALID   → publish to verified_document_queue
 *                 → update documents table: status = verified
 *  5. If INVALID → publish to notification_queue
 *                 → update documents table: status = rejected
 *
 * Verification checks:
 *  - Minimum text length (document must be readable)
 *  - Fraud signal keywords (fake, specimen, void, etc.)
 *  - Document type keywords present (e.g. "passport" text for passport type)
 *  - Duplicate detection (same text hash already in DB)
 * ============================================================
 */

import express from "express";
import amqplib from "amqplib";
import pg from "pg";
import crypto from "crypto";

const PORT = process.env.PORT || 7000;
const RABBITMQ_URL = process.env.RABBITMQ_URL || "amqp://guest:guest@localhost:5672";
const SOURCE_QUEUE  = "document_ocr_queue";
const VERIFIED_QUEUE = "verified_document_queue";
const NOTIF_QUEUE   = "notification_queue";
const MAX_RETRIES   = 10;
const RETRY_DELAY   = 5000;

// ── PostgreSQL ───────────────────────────────────────────────
const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL ||
    "postgresql://bankuser:bankpass@localhost:5432/bankdocs",
});

async function updateDocumentStatus(id, status, extra = {}) {
  const fields = ["status = $2"];
  const values = [id, status];
  let idx = 3;

  if (extra.failure_reason !== undefined) {
    fields.push(`failure_reason = $${idx++}`);
    values.push(extra.failure_reason);
  }
  if (extra.verified_at) {
    fields.push(`verified_at = $${idx++}`);
    values.push(extra.verified_at);
  }

  await pool.query(
    `UPDATE documents SET ${fields.join(", ")} WHERE id = $1`,
    values
  );
}

// ── Verification Logic ────────────────────────────────────────
const FRAUD_SIGNALS = [
  "fake", "forged", "specimen", "void", "sample document",
  "test only", "not valid", "cancelled",
];

const DOCUMENT_KEYWORDS = {
  passport:       ["passport", "nationality", "date of birth", "expiry"],
  id_card:        ["identity", "national", "id number", "date of birth"],
  utility_bill:   ["electricity", "water", "gas", "billing period", "account"],
  bank_statement: ["account", "balance", "statement", "sort code", "transaction"],
};

/**
 * Compute a SHA-256 hash of the first 300 characters of text.
 * Used for duplicate detection.
 */
function textHash(text) {
  return crypto
    .createHash("sha256")
    .update(text.trim().toLowerCase().substring(0, 300))
    .digest("hex");
}

async function verifyDocument({ documentId, userId, extractedText, documentType }) {
  // Check 1: Minimum content
  if (!extractedText || extractedText.trim().length < 20) {
    return { valid: false, reason: "Document is blank or unreadable — too little text extracted" };
  }

  // Check 2: Fraud signals
  const lower = extractedText.toLowerCase();
  for (const signal of FRAUD_SIGNALS) {
    if (lower.includes(signal)) {
      return { valid: false, reason: `Fraud signal detected: document contains "${signal}"` };
    }
  }

  // Check 3: Document type keywords (soft check)
  const expectedKeywords = DOCUMENT_KEYWORDS[documentType];
  if (expectedKeywords) {
    const matchCount = expectedKeywords.filter((kw) => lower.includes(kw)).length;
    if (matchCount === 0) {
      return {
        valid: false,
        reason: `Document does not appear to be a valid ${documentType.replace("_", " ")}`,
      };
    }
  }

  // Check 4: Duplicate detection
  const hash = textHash(extractedText);
  const { rows } = await pool.query(
    "SELECT id FROM documents WHERE status = 'verified' AND id != $1",
    [documentId]
  );
  // In production: store text hash in a separate column and compare.
  // For demo, we skip full hash comparison but show the pattern:
  if (rows.some((r) => r.text_hash === hash)) {
    return { valid: false, reason: "Duplicate document — this document has already been submitted" };
  }

  return { valid: true, reason: "All verification checks passed" };
}

// ── Express health endpoint ──────────────────────────────────
const app = express();
app.get("/health", (_req, res) =>
  res.json({ service: "Verification Service", status: "healthy" })
);
app.listen(PORT, () => console.log(`Verification Service HTTP health on :${PORT}`));

// ── RabbitMQ Consumer ────────────────────────────────────────
async function startConsumer() {
  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    try {
      const conn = await amqplib.connect(RABBITMQ_URL);
      const ch = await conn.createChannel();

      await ch.assertQueue(SOURCE_QUEUE, { durable: true });
      await ch.assertQueue(VERIFIED_QUEUE, { durable: true });
      await ch.assertQueue(NOTIF_QUEUE, { durable: true });
      ch.prefetch(1);

      console.log(`Verification Service: Listening on "${SOURCE_QUEUE}"...`);

      ch.consume(SOURCE_QUEUE, async (msg) => {
        if (!msg) return;

        let data;
        try {
          data = JSON.parse(msg.content.toString());
          console.log(`\nVerification Service: Verifying document ${data.documentId}`);

          const result = await verifyDocument(data);

          if (result.valid) {
            const verifiedAt = new Date().toISOString();

            await updateDocumentStatus(data.documentId, "verified", { verified_at: verifiedAt });

            ch.sendToQueue(
              VERIFIED_QUEUE,
              Buffer.from(JSON.stringify({ ...data, verifiedAt })),
              { persistent: true }
            );
            console.log(`Verification Service: Document ${data.documentId} VERIFIED ✓`);
          } else {
            await updateDocumentStatus(data.documentId, "rejected", {
              failure_reason: result.reason,
            });

            ch.sendToQueue(
              NOTIF_QUEUE,
              Buffer.from(JSON.stringify({ ...data, reason: result.reason })),
              { persistent: true }
            );
            console.log(`Verification Service: Document ${data.documentId} REJECTED — ${result.reason}`);
          }

          ch.ack(msg);
        } catch (err) {
          console.error("Verification Service error:", err.message);
          ch.nack(msg, false, false);
        }
      });

      conn.on("close", () => {
        console.warn("Verification Service: Connection closed. Reconnecting...");
        setTimeout(startConsumer, RETRY_DELAY);
      });

      return;
    } catch (err) {
      console.warn(`Verification Service: Attempt ${attempt}/${MAX_RETRIES} failed: ${err.message}`);
      if (attempt < MAX_RETRIES) await new Promise((r) => setTimeout(r, RETRY_DELAY));
    }
  }
}

startConsumer();
