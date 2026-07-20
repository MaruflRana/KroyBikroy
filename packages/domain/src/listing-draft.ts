export type PublicAttributeType = "string" | "enum" | "number" | "boolean";

export interface PublicAttributeField {
  id: string;
  type: PublicAttributeType;
  required: boolean;
  public: true;
  label: { en: string; bn: string };
  allowedValues?: string[];
  allowedValueLabels?: Record<string, { en: string; bn: string }>;
  minLength?: number;
  maxLength?: number;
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

const reservedFieldIds = new Set(["__proto__", "prototype", "constructor"]);

export function parsePublicAttributeSchema(input: unknown): PublicAttributeSchema {
  if (!isRecord(input) || input.version !== 1 || !Array.isArray(input.fields)) schemaError();

  const ids = new Set<string>();
  const fields = input.fields.map((value) => {
    if (!isRecord(value)) schemaError();
    if (
      typeof value.id !== "string" ||
      !/^[a-z][A-Za-z0-9]{1,63}$/u.test(value.id) ||
      reservedFieldIds.has(value.id)
    )
      schemaError();
    if (ids.has(value.id)) schemaError();
    ids.add(value.id);
    if (
      value.type !== "string" &&
      value.type !== "enum" &&
      value.type !== "number" &&
      value.type !== "boolean"
    ) {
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
      ((value.type !== "string" && value.type !== "enum") ||
        !Array.isArray(value.allowedValues) ||
        value.allowedValues.length === 0 ||
        value.allowedValues.length > 100 ||
        value.allowedValues.some(
          (item) => typeof item !== "string" || item.length === 0 || item.length > 200,
        ))
    ) {
      schemaError();
    }
    const allowedValues =
      value.allowedValues === undefined
        ? undefined
        : value.allowedValues.map((item) => {
            if (typeof item !== "string") return schemaError();
            return item;
          });
    if (value.type === "enum" && allowedValues === undefined) schemaError();
    if (value.allowedValueLabels !== undefined) {
      if (allowedValues === undefined || !isRecord(value.allowedValueLabels)) schemaError();
      const labelKeys = Object.keys(value.allowedValueLabels);
      if (
        labelKeys.length !== allowedValues.length ||
        allowedValues.some((allowedValue) => {
          const label = (value.allowedValueLabels as Record<string, unknown>)[allowedValue];
          return (
            !isRecord(label) ||
            typeof label.en !== "string" ||
            label.en.trim().length === 0 ||
            typeof label.bn !== "string" ||
            label.bn.trim().length === 0
          );
        })
      )
        schemaError();
    }
    const minLength = value.minLength;
    const maxLength = value.maxLength;
    if (
      minLength !== undefined &&
      (value.type !== "string" ||
        typeof minLength !== "number" ||
        !Number.isInteger(minLength) ||
        minLength < 0 ||
        minLength > 5_000)
    ) {
      schemaError();
    }
    if (
      maxLength !== undefined &&
      (value.type !== "string" ||
        typeof maxLength !== "number" ||
        !Number.isInteger(maxLength) ||
        maxLength < 1 ||
        maxLength > 5_000)
    ) {
      schemaError();
    }
    if (typeof minLength === "number" && typeof maxLength === "number" && minLength > maxLength) {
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

    const allowedValueLabels =
      value.allowedValueLabels === undefined
        ? undefined
        : Object.fromEntries(
            Object.entries(value.allowedValueLabels).map(([key, label]) => {
              if (
                !isRecord(label) ||
                typeof label.en !== "string" ||
                typeof label.bn !== "string"
              ) {
                return schemaError();
              }
              return [key, { en: label.en.trim(), bn: label.bn.trim() }];
            }),
          );

    return {
      id: value.id,
      type: value.type,
      required: value.required,
      public: true as const,
      label: { en: value.label.en.trim(), bn: value.label.bn.trim() },
      ...(allowedValues === undefined ? {} : { allowedValues: [...new Set(allowedValues)] }),
      ...(allowedValueLabels === undefined ? {} : { allowedValueLabels }),
      ...(minLength === undefined ? {} : { minLength }),
      ...(maxLength === undefined ? {} : { maxLength }),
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
    const expectedType = field.type === "enum" ? "string" : field.type;
    if (typeof value !== expectedType) {
      fieldErrors.push({ fieldId: field.id, code: "type" });
      continue;
    }
    if (typeof value === "string" && field.allowedValues && !field.allowedValues.includes(value)) {
      fieldErrors.push({ fieldId: field.id, code: "allowed_value" });
      continue;
    }
    if (
      typeof value === "string" &&
      field.minLength !== undefined &&
      value.length < field.minLength
    ) {
      fieldErrors.push({ fieldId: field.id, code: "min_length" });
      continue;
    }
    if (
      typeof value === "string" &&
      field.maxLength !== undefined &&
      value.length > field.maxLength
    ) {
      fieldErrors.push({ fieldId: field.id, code: "max_length" });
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
