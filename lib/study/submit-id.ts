/** Random idempotency key for one submit (browser). Server accepts [A-Za-z0-9-]{8,64}. */
export function newSubmitId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  let out = "";
  for (let i = 0; i < 32; i++) out += Math.floor(Math.random() * 16).toString(16);
  return out;
}
