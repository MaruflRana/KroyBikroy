export type PublicAttributeType = "string" | "number" | "boolean";

export interface PublicAttributeField {
  id: string;
  type: PublicAttributeType;
  required: boolean;
  public: true;
  label: { en: string; bn: string };
  allowedValues?: string[];
  minimum?: number;
  maximum?: number;
}

export interface PublicAttributeSchema {
  version: 1;
  fields: PublicAttributeField[];
}

export type DraftAttributeValue = string | number | boolean;

export class DraftValidationError extends Error {
  constructor(readonly fieldErrors: { fieldId: string; code: string }[]) {
    super("Draft content does not satisfy the pinned category attribute schema");
    this.name = "DraftValidationError";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function schemaError(): never {
  throw new Error("Invalid category attribute schema");
}

export function parsePublicAttributeSchema(input: unknown): PublicAttributeSchema {
  if (!isRecord(input) || input.version !== 1 || !Array.isArray(input.fields)) schemaError();

  const ids = new Set<string>();
  const fields = input.fields.map((value) => {
    if (!isRecord(value)) schemaError();
    if (typeof value.id !== "string" || !/^[a-z][A-Za-z0-9]{1,63}$/u.test(value.id)) schemaError();
    if (ids.has(value.id)) schemaError();
    ids.add(value.id);
    if (value.type !== "string" && value.type !== "number" && value.type !== "boolean") {
      schemaError();
    }
    if (typeof value.required !== "boolean" || value.public !== true) schemaError();
    if (
      !isRecord(value.label) ||
      typeof value.label.en !== "string" ||
      value.label.en.trim().length === 0 ||
      typeof value.label.bn !== "string" ||
      value.label.bn.trim().length === 0
    ) {
      schemaError();
    }
    if (
      value.allowedValues !== undefined &&
      (value.type !== "string" ||
        !Array.isArray(value.allowedValues) ||
        value.allowedValues.length === 0 ||
        value.allowedValues.some((item) => typeof item !== "string"))
    ) {
      schemaError();
    }
    if (
      value.minimum !== undefined &&
      (value.type !== "number" ||
        typeof value.minimum !== "number" ||
        !Number.isFinite(value.minimum))
    ) {
      schemaError();
    }
    if (
      value.maximum !== undefined &&
      (value.type !== "number" ||
        typeof value.maximum !== "number" ||
        !Number.isFinite(value.maximum))
    ) {
      schemaError();
    }
    if (
      typeof value.minimum === "number" &&
      typeof value.maximum === "number" &&
      value.minimum > value.maximum
    ) {
      schemaError();
    }

    return {
      id: value.id,
      type: value.type,
      required: value.required,
      public: true as const,
      label: { en: value.label.en.trim(), bn: value.label.bn.trim() },
      ...(value.allowedValues === undefined
        ? {}
        : { allowedValues: [...new Set(value.allowedValues)] as string[] }),
      ...(value.minimum === undefined ? {} : { minimum: value.minimum }),
      ...(value.maximum === undefined ? {} : { maximum: value.maximum }),
    } satisfies PublicAttributeField;
  });

  return { version: 1, fields };
}

export function validatePublicAttributes(
  schema: PublicAttributeSchema,
  input: unknown,
  options: { requireRequired?: boolean } = {},
): Record<string, DraftAttributeValue> {
  if (!isRecord(input))
    throw new DraftValidationError([{ fieldId: "publicAttributes", code: "type" }]);

  const fieldsById = new Map(schema.fields.map((field) => [field.id, field]));
  const fieldErrors: { fieldId: string; code: string }[] = [];
  const output: Record<string, DraftAttributeValue> = {};

  for (const fieldId of Object.keys(input)) {
    if (!fieldsById.has(fieldId)) fieldErrors.push({ fieldId, code: "unknown" });
  }

  for (const field of schema.fields) {
    const value = input[field.id];
    if (value === undefined || value === null || value === "") {
      if (field.required && options.requireRequired !== false) {
        fieldErrors.push({ fieldId: field.id, code: "required" });
      }
      continue;
    }
    if (typeof value !== field.type) {
      fieldErrors.push({ fieldId: field.id, code: "type" });
      continue;
    }
    if (typeof value === "string" && field.allowedValues && !field.allowedValues.includes(value)) {
      fieldErrors.push({ fieldId: field.id, code: "allowed_value" });
      continue;
    }
    if (typeof value === "number" && field.minimum !== undefined && value < field.minimum) {
      fieldErrors.push({ fieldId: field.id, code: "minimum" });
      continue;
    }
    if (typeof value === "number" && field.maximum !== undefined && value > field.maximum) {
      fieldErrors.push({ fieldId: field.id, code: "maximum" });
      continue;
    }
    if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
      output[field.id] = value;
    }
  }

  if (fieldErrors.length > 0) throw new DraftValidationError(fieldErrors);
  return output;
}
