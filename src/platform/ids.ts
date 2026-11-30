import crypto from "node:crypto";

export const newId = (bytes = 10): string =>
  crypto.randomBytes(bytes).toString("base64url").slice(0, bytes);
