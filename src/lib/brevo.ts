/* Email through Brevo. Replaced Resend on 2026-11-17, after Resend's billing
   lapsed. sendEmail() answers { data, error } the way the Resend client did, so
   call sites keep their shape. The key is read at call time; with no
   BREVO_API_KEY nothing sends and the caller gets an error back to handle.
   Brevo's free plan allows 300 emails a day across the whole account, and every
   sender address must be on a domain authenticated in Brevo. */

const API = "https://api.brevo.com/v3";

type Addresses = string | string[];
type Address = { email: string; name?: string };
/** `status` is Brevo's answer code. It's missing when Brevo never answered. */
export type EmailResult = {
  data: { id: string } | null;
  error: { message: string; status?: number } | null;
};

export type SendEmail = {
  from: string;
  to: Addresses;
  subject: string;
  html?: string;
  text?: string;
  replyTo?: string;
};

export function emailConfigured(): boolean {
  return Boolean(process.env.BREVO_API_KEY);
}

/** "Name <a@b.com>" or "a@b.com" into Brevo's { name, email }. */
function address(value: string): Address {
  const match = value.match(/^\s*(.*?)\s*<([^>]+)>\s*$/);
  if (!match) return { email: value.trim() };
  const name = match[1].replace(/^"|"$/g, "");
  return name ? { name, email: match[2].trim() } : { email: match[2].trim() };
}

const addresses = (value: Addresses): Address[] =>
  (Array.isArray(value) ? value : [value]).filter(Boolean).map(address);

async function post(path: string, body: unknown): Promise<EmailResult> {
  const key = process.env.BREVO_API_KEY;
  if (!key) return { data: null, error: { message: "BREVO_API_KEY is not set." } };
  try {
    const res = await fetch(`${API}${path}`, {
      method: "POST",
      headers: { "api-key": key, "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify(body),
    });
    // Contact updates answer 204 with no body, so a failed parse is normal.
    const json = (await res.json().catch(() => ({}))) as {
      messageId?: string;
      messageIds?: string[];
      id?: number;
      message?: string;
    };
    if (!res.ok) {
      return {
        data: null,
        error: { message: json.message || `Brevo answered ${res.status}.`, status: res.status },
      };
    }
    return { data: { id: String(json.messageId ?? json.messageIds?.[0] ?? json.id ?? "") }, error: null };
  } catch (e) {
    return { data: null, error: { message: e instanceof Error ? e.message : "Email request failed." } };
  }
}

export function sendEmail(input: SendEmail): Promise<EmailResult> {
  return post("/smtp/email", {
    sender: address(input.from),
    to: addresses(input.to),
    subject: input.subject,
    ...(input.html ? { htmlContent: input.html } : null),
    ...(input.text ? { textContent: input.text } : null),
    ...(input.replyTo ? { replyTo: address(input.replyTo) } : null),
  });
}

/** Adds someone to a Brevo list, or updates them if they're already a contact. */
export function addContact(
  email: string,
  listId: number,
  attributes?: Record<string, string>,
): Promise<EmailResult> {
  return post("/contacts", {
    email,
    listIds: [listId],
    updateEnabled: true,
    ...(attributes ? { attributes } : null),
  });
}
