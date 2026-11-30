type Operation = "analyze" | "render" | "caption" | "voice";
const activeStatus = {
  analyze: "analyzing",
  render: "rendering",
  caption: "rendering",
  voice: "transcribing",
} as const;

export function queuedOperation(operation: Operation, attempt: string, readCacheOnly = false) {
  return {
    operation, attempt, readCacheOnly, status: activeStatus[operation],
    stage: "queued", failureKind: null, error: null, errorCode: null,
  };
}

interface Draft {
  brief?: string;
  status: string;
  locked?: boolean;
  completed?: boolean;
  source?: unknown;
}

function reject(status: number, message: string): never {
  throw Object.assign(new Error(message), { status });
}

export function prepareSubmission(draft: Draft, text: unknown, attempt: string) {
  if (draft.locked) {
    if (text && String(text).trim() !== draft.brief) {
      reject(409, "توضیح اولیه ثبت شده؛ از گزینه‌ها یا فیلدها استفاده کن.");
    }
    return null;
  }
  if (draft.completed || ["analyzing", "transcribing", "rendering"].includes(draft.status)) {
    reject(409, "این محتوا در حال پردازش یا تکمیل شده است.");
  }
  if (!draft.source) reject(400, "اول عکس محصول را بفرست.");
  const brief = String(text ?? draft.brief ?? "").trim();
  if (brief.length > 1500) reject(400, "توضیح حداکثر ۱۵۰۰ نویسه باشد.");
  return { ...queuedOperation("analyze", attempt), brief, locked: true };
}
