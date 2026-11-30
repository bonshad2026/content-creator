export const AD_QUALITY_REJECTED = "AD_QUALITY_REJECTED";
export const AD_QUALITY_MESSAGE = "پیش‌نمایش آماده نشد؛ دوباره امتحان کن.";
export const SERVICE_UNAVAILABLE_MESSAGE = "پردازش موقتاً در دسترس نیست؛ بعداً دوباره تلاش کن.";

const quotaCodes = new Set([
  "insufficient_user_quota",
  "insufficient_quota",
  "insufficient_balance",
  "pre_consume_token_quota_failed",
]);

const technicalWording = /gapgpt|openai|anthropic|claude|api[ _-]?key|insufficient[_ -]|quota|billing|credit balance/i;
const persian = /[\u0600-\u06ff]/;

interface ErrorLike {
  code?: string;
  errorCode?: string;
  publicMessage?: string;
  message?: string;
  error?: string;
  status?: number;
}

/** Public wording belongs to the application, not the provider or quality reviewer. */
export function publicContentError(error: ErrorLike | null | undefined): string {
  const code = error?.code || error?.errorCode;
  const message = error?.publicMessage || error?.message || error?.error || "";
  if (quotaCodes.has(code ?? "") || technicalWording.test(message)) {
    return SERVICE_UNAVAILABLE_MESSAGE;
  }
  if (error?.publicMessage) return error.publicMessage;
  if (error?.status && persian.test(message)) return message;
  if (typeof error?.error === "string" && persian.test(error.error)) return error.error;
  return "پردازش کامل نشد؛ فایل محفوظ است. دوباره تلاش کن.";
}

/** Legacy persisted errors predate codes; redact them on projection, not in storage. */
export function publicJobError(job: { error?: unknown; errorCode?: unknown } | null | undefined): string | null {
  const message = typeof job?.error === "string" ? job.error : null;
  if (job?.errorCode === AD_QUALITY_REJECTED || message?.startsWith("کیفیت لایه‌ها تأیید نشد.")) {
    return AD_QUALITY_MESSAGE;
  }
  if (quotaCodes.has(String(job?.errorCode ?? "")) || (message && technicalWording.test(message))) {
    return SERVICE_UNAVAILABLE_MESSAGE;
  }
  return message;
}
