import "dotenv/config";
import crypto from "node:crypto";
import express from "express";
import { createClient } from "@supabase/supabase-js";

const requiredEnv = [
  "VAPI_WEBHOOK_BEARER",
  "SUPABASE_URL",
  "SUPABASE_SERVICE_ROLE_KEY",
];

for (const key of requiredEnv) {
  if (!process.env[key]) {
    throw new Error(`Missing required environment variable: ${key}`);
  }
}

const app = express();
app.disable("x-powered-by");
app.use(express.json({ limit: "1mb" }));

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
  { auth: { persistSession: false, autoRefreshToken: false } },
);

function verifyVapiWebhook(req, res, next) {
  const expected = `Bearer ${process.env.VAPI_WEBHOOK_BEARER}`;
  const actual = req.get("authorization") ?? "";
  const expectedBuffer = Buffer.from(expected);
  const actualBuffer = Buffer.from(actual);

  const valid =
    expectedBuffer.length === actualBuffer.length &&
    crypto.timingSafeEqual(expectedBuffer, actualBuffer);

  if (!valid) return res.status(401).json({ error: "Unauthorized" });
  next();
}

function cleanString(value, maxLength = 1000) {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, maxLength);
}

app.get("/health", (_req, res) => {
  res.status(200).json({ status: "ok", service: "sinhala-ai-call-agent" });
});

// Vapi Function tool endpoint. It must return HTTP 200 with one result per toolCallId.
app.post("/vapi/tools", verifyVapiWebhook, async (req, res) => {
  const message = req.body?.message;
  if (message?.type !== "tool-calls") {
    return res.status(200).json({ results: [] });
  }

  const calls = Array.isArray(message.toolCallList) ? message.toolCallList : [];
  const results = await Promise.all(
    calls.map(async (toolCall) => {
      const toolCallId = toolCall.id;
      const toolName = toolCall.function?.name;
      const args = toolCall.function?.arguments ?? {};

      if (toolName !== "save_callback_request") {
        return { toolCallId, error: "Unsupported tool." };
      }

      const callerName = cleanString(args.caller_name, 120);
      const contactNumber = cleanString(args.contact_number, 40);
      const reason = cleanString(args.reason, 2000);
      const preferredTime = cleanString(args.preferred_callback_time, 160);

      if (!callerName || !contactNumber || !reason) {
        return {
          toolCallId,
          error: "Missing required information. Ask the caller for their name, contact number, and reason.",
        };
      }

      try {
        const { data, error } = await supabase
          .from("callback_requests")
          .insert({
            caller_name: callerName,
            contact_number: contactNumber,
            reason,
            preferred_callback_time: preferredTime || null,
            vapi_call_id: message.call?.id ?? null,
          })
          .select("id")
          .single();

        if (error) throw error;

        return {
          toolCallId,
          result: `Callback request saved successfully. Reference number ${data.id}. A staff member will contact the caller during business hours.`,
        };
      } catch (error) {
        // Log technical details privately; do not expose database errors to the caller.
        console.error("Could not save callback request:", error.message);
        return {
          toolCallId,
          error: "The callback request could not be saved. Apologize and offer a human handover or the business's published contact number.",
        };
      }
    }),
  );

  return res.status(200).json({ results });
});

// Vapi call events: transcript and end-of-call reports can be used for monitoring.
// Keep this endpoint fast. Add encrypted retention/storage only after defining a privacy policy.
app.post("/vapi/events", verifyVapiWebhook, (req, res) => {
  const message = req.body?.message ?? {};
  const callId = message.call?.id ?? "unknown-call";

  if (message.type === "end-of-call-report") {
    console.log("Call ended:", {
      callId,
      endedReason: message.endedReason,
      durationSeconds: message.call?.duration,
      hasTranscript: Boolean(message.artifact?.transcript),
    });
  } else if (message.type === "status-update") {
    console.log("Call status:", { callId, status: message.status });
  }

  return res.sendStatus(200);
});

app.use((err, _req, res, _next) => {
  console.error("Unhandled request error:", err);
  res.status(500).json({ error: "Internal server error" });
});

const port = Number(process.env.PORT || 3000);
app.listen(port, "0.0.0.0", () => {
  console.log(`Sinhala AI call-agent API listening on port ${port}`);
});
