const restrictedKeys = new Set([
  "contactphone",
  "exactcoordinates",
  "exactprivateaddress",
  "privateidentifier",
  "evidencereferences",
  "internalnotes",
  "nid",
  "password",
  "token",
  "phone",
  "normalizedphone",
  "phonee164",
  "otp",
  "otpcode",
  "otphash",
  "sessiontoken",
  "sessiontokenhash",
  "tokenhash",
  "csrftoken",
  "csrfhash",
  "authorization",
  "cookie",
  "setcookie",
]);

function normalizeKey(key: string): string {
  return key.toLocaleLowerCase("en").replace(/[_-]/gu, "");
}

export function redactSensitiveFields(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redactSensitiveFields);
  if (typeof value !== "object" || value === null) return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [
      key,
      restrictedKeys.has(normalizeKey(key)) ? "[REDACTED]" : redactSensitiveFields(item),
    ]),
  );
}
