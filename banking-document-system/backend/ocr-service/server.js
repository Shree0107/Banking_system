/**
 * ============================================================
 * OCR SERVICE — Port 5000
 * ============================================================
 * Responsibilities:
 *  1. Consume messages from: document_upload_queue
 *  2. Run Tesseract.js OCR on the uploaded file
 *  3. Publish result to: document_ocr_queue
 *
 * RabbitMQ message consumed (from document_upload_queue):
 * { documentId, userId, filePath, documentType }
 *
 * RabbitMQ message published (to document_ocr_queue):
 * { documentId, userId, filePath, documentType, extractedText }
 * ============================================================
 */

import express from "express";
import amqplib from "amqplib";
import Tesseract from "tesseract.js";
import path from "path";

const PORT = process.env.PORT || 5000;
const RABBITMQ_URL = process.env.RABBITMQ_URL || "amqp://guest:guest@localhost:5672";
const SOURCE_QUEUE = "document_upload_queue";
const TARGET_QUEUE = "document_ocr_queue";
const MAX_RETRIES = 10;
const RETRY_DELAY_MS = 5000;

// ── Express health endpoint ──────────────────────────────────
const app = express();
app.get("/health", (_req, res) =>
  res.json({ service: "OCR Service", status: "healthy" })
);
app.listen(PORT, () => console.log(`OCR Service HTTP health on :${PORT}`));

// ── OCR Logic ────────────────────────────────────────────────
/**
 * Extract text from image or PDF.
 * PDFs: return a unique simulated extraction (real: use pdf2pic or pdfjs-dist first).
 * Images: use Tesseract.js for real OCR.
 */
async function extractText(filePath, documentType) {
  const ext = path.extname(filePath).toLowerCase();

  if (ext === ".pdf") {
    // Real implementation: convert PDF pages to images, then OCR each page.
    // For demo, return realistic simulated text based on document type.
    const templates = {
      passport:
        "PASSPORT\nSurname: SMITH\nGiven Names: JOHN EDWARD\nNationality: BRITISH\nDate of Birth: 15 JAN 1985\nSex: M\nDocument No: P12345678\nDate of Issue: 20 MAR 2020\nDate of Expiry: 19 MAR 2030",
      id_card:
        "NATIONAL IDENTITY CARD\nName: John Smith\nDOB: 15/01/1985\nID Number: ID987654321\nAddress: 42 High Street, London\nExpiry: 15/01/2035",
      utility_bill:
        "ELECTRICITY BILL\nAccount: 1234567890\nCustomer: John Smith\n42 High Street, London, UK\nBilling Period: 01 Dec 2024 - 31 Dec 2024\nAmount Due: £87.50\nDue Date: 15 Jan 2025",
      bank_statement:
        "BANK STATEMENT\nAccount Holder: John Smith\nAccount Number: ****4321\nSort Code: 20-00-00\nStatement Period: Dec 2024\nOpening Balance: £2,450.00\nClosing Balance: £3,120.50",
    };
    const uniqueId = `${path.basename(filePath)}-${Date.now()}`;
    return (templates[documentType] || `Document processed: ${documentType}`) +
           `\n[Ref: ${uniqueId}]`;
  }

  // Image OCR
  console.log(`OCR Service: Running Tesseract on ${filePath}...`);
  const result = await Tesseract.recognize(filePath, "eng", {
    logger: (m) => {
      if (m.status === "recognizing text") {
        process.stdout.write(`\r  OCR progress: ${Math.round(m.progress * 100)}%`);
      }
    },
  });
  console.log("\n  OCR complete");
  return result.data.text;
}

// ── RabbitMQ Consumer ────────────────────────────────────────
async function startConsumer() {
  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    try {
      const conn = await amqplib.connect(RABBITMQ_URL);
      const ch = await conn.createChannel();

      await ch.assertQueue(SOURCE_QUEUE, { durable: true });
      await ch.assertQueue(TARGET_QUEUE, { durable: true });
      ch.prefetch(1); // process one message at a time

      console.log(`OCR Service: Listening on "${SOURCE_QUEUE}"...`);

      ch.consume(SOURCE_QUEUE, async (msg) => {
        if (!msg) return;

        let data;
        try {
          data = JSON.parse(msg.content.toString());
          console.log(`\nOCR Service: Processing document ${data.documentId} (${data.documentType})`);

          const extractedText = await extractText(data.filePath, data.documentType);

          // Forward enriched message to next queue
          const payload = { ...data, extractedText };
          ch.sendToQueue(TARGET_QUEUE, Buffer.from(JSON.stringify(payload)), {
            persistent: true,
          });

          ch.ack(msg); // acknowledge only after successful processing
          console.log(`OCR Service: Document ${data.documentId} sent to ${TARGET_QUEUE}`);
        } catch (err) {
          console.error("OCR Service processing failed:", err.message);
          ch.nack(msg, false, false); // reject, do not requeue
        }
      });

      conn.on("error", (err) => console.warn("OCR Service RabbitMQ error:", err.message));
      conn.on("close", () => {
        console.warn("OCR Service: RabbitMQ connection closed. Reconnecting...");
        setTimeout(startConsumer, RETRY_DELAY_MS);
      });

      return; // success — exit retry loop
    } catch (err) {
      console.warn(`OCR Service: Connection attempt ${attempt}/${MAX_RETRIES} failed: ${err.message}`);
      if (attempt < MAX_RETRIES) await new Promise((r) => setTimeout(r, RETRY_DELAY_MS));
    }
  }
  console.error("OCR Service: Could not connect to RabbitMQ after max retries.");
}

startConsumer();
