import "dotenv/config";

const required = [
  "VAPI_API_KEY",
  "PUBLIC_BASE_URL",
  "VAPI_CREDENTIAL_ID",
  "BUSINESS_NAME",
  "BUSINESS_SUMMARY",
];
for (const key of required) {
  if (!process.env[key]) throw new Error(`Missing ${key} in .env`);
}

const baseUrl = "https://api.vapi.ai";
const publicBase = process.env.PUBLIC_BASE_URL.replace(/\/$/, "");
const auth = {
  Authorization: `Bearer ${process.env.VAPI_API_KEY}`,
  "Content-Type": "application/json",
};

async function vapiRequest(path, body) {
  const response = await fetch(`${baseUrl}${path}`, {
    method: "POST",
    headers: auth,
    body: JSON.stringify(body),
  });

  const text = await response.text();
  let data;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { raw: text };
  }

  if (!response.ok) {
    throw new Error(`Vapi ${path} failed (${response.status}): ${JSON.stringify(data)}`);
  }
  return data;
}

const tool = await vapiRequest("/tool", {
  type: "function",
  function: {
    name: "save_callback_request",
    description:
      "Save a customer callback request after the caller explicitly agrees that a staff member may call them back. Do not use this tool for general questions or without consent.",
    parameters: {
      type: "object",
      properties: {
        caller_name: {
          type: "string",
          description: "Customer's name, as spoken by the caller.",
        },
        contact_number: {
          type: "string",
          description: "Phone number confirmed by the caller, including country code where possible.",
        },
        reason: {
          type: "string",
          description: "Short summary of what the customer needs help with.",
        },
        preferred_callback_time: {
          type: "string",
          description: "Preferred day/time for a callback, if provided.",
        },
      },
      required: ["caller_name", "contact_number", "reason"],
      additionalProperties: false,
    },
  },
  server: {
    url: `${publicBase}/vapi/tools`,
    credentialId: process.env.VAPI_CREDENTIAL_ID,
    timeoutSeconds: 20,
  },
});

const systemPrompt = `You are the official telephone receptionist for ${process.env.BUSINESS_NAME}, a business in Sri Lanka.

BUSINESS INFORMATION:
${process.env.BUSINESS_SUMMARY}

LANGUAGE AND CONVERSATION:
- Speak naturally in Sri Lankan Sinhala and English.
- Detect the caller's preferred language. Reply in Sinhala when they speak Sinhala, English when they speak English, and use natural Sinhala-English code-switching when they do.
- Keep familiar English business terms, product names, model numbers, email addresses and URLs in English when that is clearer.
- Use short, clear sentences suitable for a phone call. Ask only one question at a time.
- If you cannot understand a phrase, politely ask the caller to repeat it. Do not pretend you understood.

ACCURACY:
- Use only the business information above and results returned by tools.
- Never invent prices, stock, availability, opening hours, policies, bookings or delivery promises.
- If information is missing or uncertain, say so and offer a callback or human assistance.
- Do not claim that an action has succeeded until the relevant tool confirms success.

CALLBACK REQUESTS:
- Offer a callback when the caller needs staff help or the answer is unavailable.
- Before using save_callback_request, explain that a staff member will call them back and obtain their explicit agreement.
- Collect and read back the caller's name, contact number and reason. Ask them to confirm the number.
- Call save_callback_request only after the caller confirms the details and agrees.
- If the tool returns an error, do not claim the request was saved. Apologize and offer the published business contact number or human handover.

PRIVACY AND SAFETY:
- Collect only information needed to handle the request.
- Never ask for passwords, PINs, OTPs, full payment-card details or online-banking credentials.
- Do not reveal private customer data to another caller.
- If asked whether you are human, clearly say you are the business's AI voice assistant.

Keep the call helpful, polite and efficient. Do not give long speeches.`;

const businessName = process.env.BUSINESS_NAME.trim();
const assistantSuffix = " - Receptionist";
const assistantName =
  businessName.length + assistantSuffix.length <= 40
    ? `${businessName}${assistantSuffix}`
    : businessName.slice(0, 40).trim();

const assistant = await vapiRequest("/assistant", {
  name: assistantName,
  firstMessage:
    "ආයුබෝවන්! Thank you for calling " +
    process.env.BUSINESS_NAME +
    ". මම අපගේ AI assistant. How may I help you today?",
  transcriber: {
    provider: "google",
    model: process.env.GOOGLE_TRANSCRIBER_MODEL || "gemini-3.8-flash",
    language: "Multilingual",
  },
  model: {
    provider: "openai",
    model: process.env.OPENAI_MODEL || "gpt-5.4-mini",
    temperature: 0.3,
    toolIds: [tool.id],
    messages: [{ role: "system", content: systemPrompt }],
  },
  voice: {
    provider: "vapi",
    // Vapi built-in voice IDs are case-sensitive ("Elliot", not "elliot").
    voiceId: process.env.VAPI_VOICE_ID || "Elliot",
    // Version 2 detects and switches language automatically, which the
    // Sinhala/English code-switching use case needs (version 1 has no Sinhala).
    version: 2,
  },
  server: {
    url: `${publicBase}/vapi/events`,
    credentialId: process.env.VAPI_CREDENTIAL_ID,
    timeoutSeconds: 20,
  },
});

console.log("Created Vapi resources successfully:");
console.log(JSON.stringify({ toolId: tool.id, assistantId: assistant.id }, null, 2));
console.log("Next: attach the assistant to your inbound phone number in the Vapi dashboard.");
