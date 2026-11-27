# Share PDFs by email via n8n — implementation guide

This document explains how **Buildesk Sales Hub** attaches PDFs to outbound email through **n8n webhooks**, so you can reimplement the same pattern in another project.

It covers:

- Architecture (app → proxy → n8n → SMTP)
- Exact HTTP contract (JSON vs multipart)
- Field names n8n must read
- How to build the n8n workflow
- Client and server code patterns to copy
- Checklist for a new project

---

## 1. Big picture

The app **does not send SMTP mail itself**. It POSTs to an n8n **Webhook** workflow. n8n parses the payload (and optional PDF file), then sends the email with an Email / SMTP / Gmail / Outlook node.

```text
┌─────────────────┐     POST webhook      ┌──────────┐     SMTP      ┌──────────┐
│ Your app        │ ───────────────────►  │   n8n    │ ───────────► │ Customer │
│ (SPA or API)    │  JSON or multipart    │ workflow │   + PDF      │ inbox    │
└─────────────────┘                       └──────────┘              └──────────┘
        │                                        ▲
        │  (HTTPS production)                    │
        ▼                                        │
┌─────────────────┐                              │
│ Express proxy   │  re-forwards multipart ───────┘
│ /api/integrations/n8n/webhook/:segment
└─────────────────┘
```

### Why multipart?

Browsers and Node can send a PDF as:

| Approach | Pros | Cons |
| -------- | ---- | ---- |
| **multipart/form-data** (used here) | Binary PDF, normal file field in n8n, no huge JSON | Slightly more plumbing |
| Base64 inside JSON | Simple JSON-only webhook | Large payloads, encoding overhead |

Buildesk uses **multipart** whenever a PDF is attached, and **plain JSON** when there is no file.

---

## 2. Webhook paths (segments)

n8n base URL looks like:

```text
https://n8n.example.com/webhook
```

The app appends a **segment** (one workflow per path):

| Segment | When used | PDF field name |
| ------- | --------- | -------------- |
| `buildesk-email` | Proposal send, follow-up, most automation emails, SMS mirror | `proposal_pdf` (when proposal) |
| `buildesk-estimate` | Estimate shared with customer | `estimate_pdf` |
| `buildesk-invoice` | “Send invoice” from Deals | `invoice_pdf` |
| `buildesk-health` | Connectivity test from Automation → Settings | none |

Full example:

```text
POST https://n8n.example.com/webhook/buildesk-email
```

In Buildesk, the base is stored as `automationSettings.n8nWebhookBase` (or env `N8N_WEBHOOK_BASE` on the API).

---

## 3. Request contract

### 3.1 Without PDF — JSON

```http
POST /webhook/buildesk-email
Content-Type: application/json

{
  "channel": "email",
  "templateId": "tpl-123",
  "templateName": "Proposal Sent",
  "trigger": "proposal_sent",
  "recipientEmail": "customer@example.com",
  "recipientName": "Acme Corp",
  "recipientPhone": "",
  "emailSubject": "Your Buildesk proposal",
  "messageBody": "Hi Acme,\n\nPlease find…",
  "emailCc": "ops@yourcompany.com",
  "emailFromAddress": "sales@yourcompany.com",
  "emailFromName": "Buildesk Sales",
  "delayHours": 0,
  "entityType": "proposal",
  "entityId": "p123",
  "entityName": "PROP-2026-001"
}
```

### 3.2 With PDF — multipart/form-data

**Do not** set `Content-Type` manually; the runtime sets the boundary.

Form fields:

| Field | Type | Required | Notes |
| ----- | ---- | -------- | ----- |
| `data` | string (JSON) | Recommended | Full payload as one JSON string (easy for n8n “JSON parse”) |
| Same keys as JSON payload | text fields | Yes | Duplicated as flat form fields for convenience |
| `proposal_pdf` **or** `estimate_pdf` **or** `invoice_pdf` | file | When attaching | Binary PDF; filename like `Proposal-PROP-001.pdf` |

Pseudo-code (browser or Node 18+):

```js
const payload = {
  channel: "email",
  recipientEmail: "customer@example.com",
  recipientName: "Acme",
  emailSubject: "Your proposal",
  messageBody: "Please see attached PDF.",
  emailCc: "",
  trigger: "proposal_sent",
  // …other metadata
};

const form = new FormData();
form.append("data", JSON.stringify(payload));
for (const [key, value] of Object.entries(payload)) {
  if (value == null) continue;
  form.append(key, String(value));
}
form.append(
  "proposal_pdf",
  pdfBlobOrBuffer,           // Blob in browser; Blob/Buffer in Node
  "Proposal-PROP-001.pdf",
);

await fetch(`${N8N_WEBHOOK_BASE}/buildesk-email`, {
  method: "POST",
  body: form, // no Content-Type header
});
```

Buildesk reference implementations:

- Client helper: `n8nEmailMultipartInit` in [`src/lib/automationService.ts`](../src/lib/automationService.ts)
- Follow-up: `followUpEmailMultipartInit` in [`src/lib/proposalFollowUp.ts`](../src/lib/proposalFollowUp.ts)
- Server queue: `sendEmail` in [`server/outboundJobs.js`](../server/outboundJobs.js)

---

## 4. Payload fields (canonical)

Minimum fields n8n needs for email:

| Field | Purpose |
| ----- | ------- |
| `recipientEmail` | To: |
| `emailSubject` | Subject |
| `messageBody` | Plain-text body (Buildesk sends text, not HTML) |
| `emailCc` | Optional CC (comma-separated string) |
| `emailFromAddress` / `emailFromName` | Optional; n8n can override with SMTP defaults |

Useful metadata (logging / branching in n8n):

| Field | Purpose |
| ----- | ------- |
| `channel` | `"email"` or `"sms"` |
| `trigger` | e.g. `proposal_sent`, `proposal_follow_up`, `estimate_shared`, `deal_invoice_sent` |
| `templateId` / `templateName` | Which template fired |
| `recipientName` | Greeting / logs |
| `entityType` / `entityId` / `entityName` | Link back to proposal/deal/customer |
| `delayHours` | If n8n Wait node should delay before send |

**Never require** WAHA keys for email — they may appear in the payload for historical reasons; ignore them in the mail workflow.

---

## 5. When Buildesk attaches which PDF

| Trigger / flow | Webhook | File field | PDF source |
| -------------- | ------- | ---------- | ---------- |
| Proposal-related email templates (`proposal_*`) | `buildesk-email` | `proposal_pdf` | Client generates via `generateProposalPdfBlob` |
| Manual / bulk proposal follow-up | `buildesk-email` | `proposal_pdf` | Same generator; server jobs store file under `data/outbound-pdfs/` then attach |
| Estimate shared | `buildesk-estimate` | `estimate_pdf` | `generateEstimatePdfBlob` |
| Send invoice (Deals) | `buildesk-invoice` | `invoice_pdf` | `generateInvoicePdfBlobFromData` |
| Invoice side-effect templates | `buildesk-email` | `invoice_pdf` | Same; invoice path avoids double-hitting `buildesk-invoice` |

If PDF generation fails, Buildesk still may POST **JSON without file** (or fail the send, depending on the flow). For a new project, decide explicitly: fail hard vs send without attachment.

---

## 6. How the app reaches n8n (routing modes)

From [`src/lib/automationEndpoints.ts`](../src/lib/automationEndpoints.ts) → `fetchN8nWebhook`:

| Environment | URL used |
| ----------- | -------- |
| **Vite DEV** | `/n8n/webhook/{segment}` (Vite proxy → n8n host) |
| **Browser HTTPS (prod)** | `/api/integrations/n8n/webhook/{segment}` (Express proxy rewrites multipart) |
| **Otherwise** | `{n8nWebhookBase}/{segment}` direct |

Server-side jobs ([`server/outboundJobs.js`](../server/outboundJobs.js)) call n8n **directly**:

```text
{N8N_WEBHOOK_BASE or settings.n8nWebhookBase}/buildesk-email
```

### Why a proxy in HTTPS?

Browsers cannot call a private `http://…:5678` n8n from an `https://` SPA (mixed content). The API proxy ([`server/integrationsProxy.js`](../server/integrationsProxy.js)):

1. Accepts multipart with Multer (`upload.any()`)
2. Rebuilds `FormData` with text fields + file buffers
3. POSTs to real n8n

For another project: either keep n8n on public HTTPS, or put a same-origin proxy in front.

---

## 7. n8n workflow recipe (copy this)

Create **one workflow per webhook path** (or one workflow with a Switch on path).

### Nodes

1. **Webhook** (POST)  
   - Path: `buildesk-email` (production URL will be `/webhook/buildesk-email`)  
   - Options → **Binary Data**: enabled if your n8n version needs it for files  

2. **Normalize payload** (Code or Set)  
   Prefer reading JSON from `data` when present:

   ```js
   // Code node example (n8n)
   const item = items[0];
   const j = item.json;

   let payload = j;
   if (typeof j.data === "string") {
     try { payload = { ...j, ...JSON.parse(j.data) }; } catch {}
   }

   return [{
     json: {
       to: payload.recipientEmail,
       subject: payload.emailSubject || "Message",
       text: payload.messageBody || "",
       cc: payload.emailCc || "",
       fromEmail: payload.emailFromAddress || "",
       fromName: payload.emailFromName || "",
     },
     binary: item.binary, // keep file(s)
   }];
   ```

3. **Find the PDF binary**  
   After multipart webhook, n8n usually exposes binaries under keys matching field names, e.g. `proposal_pdf`, `estimate_pdf`, `invoice_pdf`.

4. **Email Send** node  
   - To: `{{$json.to}}`  
   - Subject: `{{$json.subject}}`  
   - Text: `{{$json.text}}`  
   - CC: `{{$json.cc}}`  
   - Attachments: map binary property `proposal_pdf` (or whichever field you used)

5. **Respond to Webhook**  
   Return `200` with `{ "ok": true }` so the app treats the send as success.

### Attachment mapping tips

- Filename: use the uploaded original name if available (`Proposal-….pdf`).
- MIME: `application/pdf`.
- If both `data` JSON and flat fields exist, prefer flat fields or merge carefully so you do not lose `recipientEmail`.

### Optional: delay

If `delayHours > 0`, insert a **Wait** node before Email Send.

### Health check

Separate small workflow on `buildesk-health` that returns `{ ok: true }` — used by Automation Settings “test connection”.

---

## 8. Minimal reimplementation checklist (new project)

### App side

1. Generate PDF as `Blob` / `Buffer` (`application/pdf`).
2. Build payload object (`recipientEmail`, `emailSubject`, `messageBody`, …).
3. If PDF present → `FormData` with:
   - `data` = `JSON.stringify(payload)`
   - each payload key as text field
   - file field (`proposal_pdf` or your own stable name)
4. `POST` to `{base}/{segment}` without forcing Content-Type.
5. Treat non-2xx as failure; log status + truncated body.
6. On HTTPS frontends calling private n8n, add a same-origin multipart proxy.

### n8n side

1. Webhook POST path matching your segment.
2. Parse `data` JSON + form fields.
3. Email node with binary attachment from the file field.
4. Respond 200 quickly (or after send — match what your app expects).

### Ops

1. Put n8n behind HTTPS or VPN; do not expose unauthenticated webhooks publicly without a secret.
2. Prefer webhook auth (header token) and validate it in n8n or the proxy.
3. Cap upload size (Buildesk Multer / Express limits are high for bulk Excel; for PDF-only, 10–20 MB is usually enough).
4. Monitor n8n execution errors separately from app logs.

---

## 9. curl examples for another team

### JSON only

```bash
curl -X POST "https://n8n.example.com/webhook/buildesk-email" \
  -H "Content-Type: application/json" \
  -d '{
    "channel": "email",
    "recipientEmail": "customer@example.com",
    "recipientName": "Test Customer",
    "emailSubject": "Test without PDF",
    "messageBody": "Hello from API",
    "emailCc": "",
    "trigger": "manual_test"
  }'
```

### Multipart with PDF

```bash
curl -X POST "https://n8n.example.com/webhook/buildesk-email" \
  -F 'data={"channel":"email","recipientEmail":"customer@example.com","emailSubject":"Test with PDF","messageBody":"See attachment","trigger":"manual_test"}' \
  -F 'channel=email' \
  -F 'recipientEmail=customer@example.com' \
  -F 'emailSubject=Test with PDF' \
  -F 'messageBody=See attachment' \
  -F 'trigger=manual_test' \
  -F 'proposal_pdf=@./sample.pdf;type=application/pdf'
```

---

## 10. Code map in this repo

| Concern | Location |
| ------- | -------- |
| Multipart builder (client) | `src/lib/automationService.ts` → `n8nEmailMultipartInit`, `fireN8nWebhook` |
| Invoice-specific webhook | `src/lib/automationService.ts` → `sendDealInvoiceN8n` |
| Proposal follow-up + PDF | `src/lib/proposalFollowUp.ts` |
| n8n URL selection (dev/proxy/direct) | `src/lib/automationEndpoints.ts` → `fetchN8nWebhook` |
| HTTPS multipart proxy | `server/integrationsProxy.js` → `proxyN8nWebhook` |
| Server-side queue email + PDF | `server/outboundJobs.js` → `sendEmail` |
| Settings (`n8nWebhookBase`, from/CC) | Automation page + `src/types/automation.ts` |

---

## 11. Design decisions worth copying

1. **Stable file field names** (`proposal_pdf` / `estimate_pdf` / `invoice_pdf`) so n8n workflows stay simple.
2. **Dual encode payload**: full JSON in `data` **and** flat text fields — n8n can use either.
3. **JSON when no file** — smaller and easier to debug.
4. **App generates PDF; n8n only mails** — keeps branding/PDF layout in one codebase.
5. **Proxy for HTTPS** — keeps n8n private without embedding secrets in a mobile APK/SPA.

---

## 12. What not to do

- Do not put SMTP passwords in the frontend.
- Do not base64-embed multi‑MB PDFs in JSON unless you must.
- Do not fire two webhooks for the same invoice send (`buildesk-invoice` + `buildesk-email` with the same PDF) unless n8n is designed for it — Buildesk intentionally splits those paths.
- Do not rely on WAHA fields for email delivery.

---

## Quick start for another project

1. Create n8n workflow `buildesk-email` (Webhook → Email + attachment).
2. Copy the `FormData` pattern above.
3. POST with `proposal_pdf` (or rename consistently in both app and n8n).
4. Verify with the curl multipart example.
5. Add a same-origin proxy only if the browser is on HTTPS and n8n is not publicly HTTPS-reachable.

That is the full Buildesk pattern for sharing PDFs through n8n mail.
