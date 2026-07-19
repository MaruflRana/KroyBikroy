const restrictedKeys = new Set([
  "contactPhone",
  "exactCoordinates",
  "exactPrivateAddress",
  "privateIdentifier",
  "evidenceReferences",
  "internalNotes",
  "nid",
  "password",
  "token",
]);

export function redactSensitiveFields(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redactSensitiveFields);
  if (typeof value !== "object" || value === null) return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [
      key,
      restrictedKeys.has(key) ? "[REDACTED]" : redactSensitiveFields(item),
    ]),
  );
}
