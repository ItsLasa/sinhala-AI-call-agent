# Sinhala + English AI Incoming Call Agent

Starter backend for a Vapi-powered business receptionist. Vapi handles real-time calling, transcription, the LLM/voice pipeline and call orchestration. This Node service handles a callback-request tool and call-event webhooks.

[![Architecture diagram of itslasa/sinhala-ai-call-agent](https://gitdiagram.com/itslasa/sinhala-ai-call-agent/diagram.png)](https://gitdiagram.com/itslasa/sinhala-ai-call-agent?utm_source=readme&utm_medium=picture)
## Stack

- Vapi: call orchestration and inbound phone routing
- Google transcriber in Vapi `Multilingual` mode: initial Sinhala/English STT candidate
- OpenAI `gpt-5.4-mini`: conversation logic
- Vapi Voices `Elliot` (version 2): speech output with automatic language detection
- Node.js 20+ / Express: webhooks and business actions
- Supabase Postgres: callback-request storage

> Sinhala/English code-switching must be tested with real Sri Lankan callers before launch. The Vapi Google multilingual mode is the easiest first test. If Sinhala recognition is not reliable enough, switch to a custom Vapi transcriber backed by Google Cloud Speech-to-Text V2 (`si-LK`, `chirp_2`) and benchmark code-switching separately.

## 1. Install

```bash
npm install
cp .env.example .env
```

Fill `.env`. Do not commit it.

## 2. Create the database table

Create a Supabase project, open SQL Editor, and run `supabase/schema.sql`.
Copy the project URL and service-role key into `.env`. The service-role key is secret and must never be sent to the browser.

## 3. Deploy the Node service first

Deploy this repository as a persistent Node web service (Render, Railway, Fly.io, AWS, or another HTTPS host).

- Build/install: `npm install`
- Start: `npm start`
- Health check: `/health`
- Set every variable from `.env` in the hosting provider's environment settings.
- Set `PUBLIC_BASE_URL` to the final public HTTPS URL.

The Vapi webhooks must reach a publicly accessible HTTPS endpoint.

## 4. Add Vapi webhook authentication

In Vapi Dashboard, open Integrations -> Server Configuration -> Add Custom Credential.

- Authentication type: Bearer Token
- Token: the exact value of `VAPI_WEBHOOK_BEARER`
- Header: `Authorization`
- Include Bearer Prefix: enabled

Copy the returned credential ID into `VAPI_CREDENTIAL_ID`.

## 5. Create the Vapi assistant and function tool

```bash
npm run create:vapi
```

The script creates:
- Function tool `save_callback_request`
- Assistant with Google multilingual transcription, OpenAI GPT and the Vapi Voices `Elliot` (version 2) voice
- Authenticated Vapi server URLs pointing to this service

If the script returns a model validation error, check the current model dropdown in your Vapi dashboard and set `GOOGLE_TRANSCRIBER_MODEL` or `OPENAI_MODEL` to an ID currently enabled for your account. Voice IDs are case-sensitive: set `VAPI_VOICE_ID` to an exact name from Vapi's active voice list (default `Elliot`). Vapi documentation has slightly different model lists across its Google transcriber and multilingual pages.

Save the returned assistant ID. The script does not purchase a phone number.

## 6. Connect an inbound number

For a quick technical test, use Vapi's dashboard test-call or web-call options. Vapi's free phone numbers use US area codes, so they are not a Sri Lankan +94 business line.

For a Sri Lankan production line, ask your current telecom provider for:

- A business DID / inbound number customers can call.
- A SIP trunk or an inbound route to a Vapi SIP URI.
- The SIP signaling IPv4 address(es), port, transport, authentication method and supported audio codecs.
- Confirmation that the carrier will route the DID to a third-party SIP endpoint.

Vapi supports a bring-your-own SIP trunk. Its inbound gateway must be configured with the carrier's numeric IPv4 signaling address(es) and `inboundEnabled: true`; hostnames alone are not accepted for inbound gateway matching. Use the correct Vapi region and its SIP host. The carrier must forward calls to the Vapi SIP URI, which looks like `{your-did}@<credential-id>.sip.vapi.ai` for US-region organizations. Follow Vapi's current SIP trunk guide for the exact `credential` and `phone-number` API configuration.

Do not assume a Twilio Sri Lankan local number is available. Check the exact number and inbound Voice capability in Twilio Console before buying or designing around it. Twilio's general Vapi import guide requires a real, active Twilio number; Vapi cannot turn an arbitrary +94 mobile number into an inbound DID by itself.

## 7. Test before production

Test calls in a quiet room and on a normal mobile network. Use a varied test set:

1. Sinhala only: "මට ඔබලාගේ සේවාව ගැන විස්තර දැනගන්න ඕන."
2. English only: "Can you explain your service plans?"
3. Code-switching: "මට appointment එකක් book කරන්න ඕන, tomorrow morning පුළුවන්ද?"
4. Numbers and names: phone numbers, dates, prices, model names and addresses.
5. Background noise and interruptions.
6. Unclear requests, angry callers, and requests for a human.
7. Callback request: ensure the agent obtains consent, reads back the phone number, and only then saves it.

Do not let the agent invent price, stock, booking availability or business policies. Add verified business facts to `BUSINESS_SUMMARY` or connect a trusted database/API before enabling those answers.

## 8. Production hardening

- Add a human-transfer tool and staff escalation policy.
- Add idempotency to callback creation before retrying tool calls.
- Set an explicit retention period for audio, transcripts and customer details.
- Tell callers they are speaking with an AI assistant; announce recording and obtain consent where applicable.
- Restrict Supabase access and rotate credentials.
- Add monitoring, rate limits, error alerts and a fallback route if the AI service is unavailable.
- Review Sri Lankan telecom, privacy and call-recording obligations before commercial launch.

## Files

- `src/server.js`: Express webhook server
- `scripts/create-vapi-resources.mjs`: Vapi assistant/tool creation
- `supabase/schema.sql`: callback request table
- `.env.example`: required environment variables
