/**
 * ============================================================
 * NOTIFICATION SERVICE — Port 7500
 * ============================================================
 * Responsibilities:
 *  1. Consume messages from: notification_queue
 *  2. Notify user that their document was rejected
 *  3. Log to console (always)
 *  4. Send email via nodemailer (when EMAIL_* env vars set)
 *  5. Expose GET /notifications — list recent notifications
 *
 * RabbitMQ message consumed:
 * { documentId, userId, filePath, documentType, reason }
 * ============================================================
 */

import express from "express";
import amqplib from "amqplib";
import nodemailer from "nodemailer";

const PORT = process.env.PORT || 7500;
const RABBITMQ_URL = process.env.RABBITMQ_URL || "amqp://guest:guest@localhost:5672";
const SOURCE_QUEUE = "notification_queue";
const MAX_RETRIES = 10;
const RETRY_DELAY = 5000;

// In-memory log (use a DB table in production)
const notificationLog = [];

// ── Email (optional) ──────────────────────────────────────────
async function sendEmail(to, subject, htmlBody) {
  const { EMAIL_HOST, EMAIL_PORT, EMAIL_USER, EMAIL_PASS } = process.env;
  if (!EMAIL_HOST || !EMAIL_USER || !EMAIL_PASS) return; // skip if not configured

  const transporter = nodemailer.createTransport({
    host: EMAIL_HOST,
    port: parseInt(EMAIL_PORT || "587"),
    secure: false,
    auth: { user: EMAIL_USER, pass: EMAIL_PASS },
  });

  await transporter.sendMail({ from: EMAIL_USER, to, subject, html: htmlBody });
  console.log(`Notification Service: Email sent to ${to}`);
}

// ── Notification handler ──────────────────────────────────────
async function handleNotification(data) {
  const { documentId, userId, documentType, reason } = data;
  const timestamp = new Date().toISOString();

  // 1. Console log (always)
  console.log("\n╔══════════════════════════════════════════════╗");
  console.log("║       DOCUMENT VERIFICATION FAILED           ║");
  console.log("╠══════════════════════════════════════════════╣");
  console.log(`║ Document ID   : ${documentId}`);
  console.log(`║ User          : ${userId}`);
  console.log(`║ Document Type : ${documentType}`);
  console.log(`║ Reason        : ${reason}`);
  console.log(`║ Time          : ${timestamp}`);
  console.log("╠══════════════════════════════════════════════╣");
  console.log("║ ACTION REQUIRED: Please re-upload a valid    ║");
  console.log("║ document that is clear and legible.          ║");
  console.log("╚══════════════════════════════════════════════╝\n");

  // 2. Optional email
  const emailBody = `
    <h2 style="color:#dc2626">Document Verification Failed</h2>
    <p>Dear ${userId},</p>
    <p>Your <strong>${documentType?.replace("_", " ")}</strong> (ID: <code>${documentId}</code>)
    could not be verified.</p>
    <p><strong>Reason:</strong> ${reason}</p>
    <h3>What to do next:</h3>
    <ul>
      <li>Ensure the document is clear, fully visible, and not blurry</li>
      <li>Use a valid, unexpired document</li>
      <li>Do not submit the same document twice</li>
      <li>Accepted formats: PDF, PNG, JPG (max 5MB)</li>
    </ul>
    <p>Please re-upload your document on the verification portal.</p>
    <p>— BankVerify Team</p>
  `;

  await sendEmail(
    `${userId}@example.com`,
    `Action Required: Re-upload your ${documentType}`,
    emailBody
  ).catch((err) => console.warn("Email send error:", err.message));

  // 3. Store in log
  notificationLog.unshift({ documentId, userId, documentType, reason, timestamp });
  if (notificationLog.length > 100) notificationLog.pop(); // keep last 100
}

// ── Express ───────────────────────────────────────────────────
const app = express();
app.use(express.json());

app.get("/health", (_req, res) =>
  res.json({ service: "Notification Service", status: "healthy" })
);

app.get("/notifications", (_req, res) => res.json(notificationLog));

app.listen(PORT, () => console.log(`Notification Service running on http://localhost:${PORT}`));

// ── RabbitMQ Consumer ─────────────────────────────────────────
async function startConsumer() {
  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    try {
      const conn = await amqplib.connect(RABBITMQ_URL);
      const ch = await conn.createChannel();

      await ch.assertQueue(SOURCE_QUEUE, { durable: true });
      ch.prefetch(1);

      console.log(`Notification Service: Listening on "${SOURCE_QUEUE}"...`);

      ch.consume(SOURCE_QUEUE, async (msg) => {
        if (!msg) return;
        try {
          const data = JSON.parse(msg.content.toString());
          await handleNotification(data);
          ch.ack(msg);
        } catch (err) {
          console.error("Notification Service error:", err.message);
          ch.nack(msg, false, false);
        }
      });

      conn.on("close", () => {
        console.warn("Notification Service: Connection closed. Reconnecting...");
        setTimeout(startConsumer, RETRY_DELAY);
      });

      return;
    } catch (err) {
      console.warn(`Notification Service: Attempt ${attempt}/${MAX_RETRIES}: ${err.message}`);
      if (attempt < MAX_RETRIES) await new Promise((r) => setTimeout(r, RETRY_DELAY));
    }
  }
}

startConsumer();
