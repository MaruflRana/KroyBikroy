import { describe, expect, it } from "vitest";

import {
  DraftValidationError,
  parsePublicAttributeSchema,
  validatePublicAttributes,
} from "./index.js";

const schema = parsePublicAttributeSchema({
  version: 1,
  fields: [
    {
      id: "propertyType",
      type: "string",
      required: true,
      public: true,
      label: { en: "Property type", bn: "সম্পত্তির ধরন" },
      allowedValues: ["Apartment", "House"],
    },
    {
      id: "bedrooms",
      type: "number",
      required: true,
      public: true,
      label: { en: "Bedrooms", bn: "শোবার ঘর" },
      minimum: 1,
      maximum: 20,
    },
    {
      id: "furnished",
      type: "boolean",
      required: false,
      public: true,
      label: { en: "Furnished", bn: "সাজানো" },
    },
  ],
});

describe("category public attribute schemas", () => {
  it("accepts values that satisfy the pinned category schema", () => {
    expect(
      validatePublicAttributes(schema, {
        propertyType: "Apartment",
        bedrooms: 3,
        furnished: true,
      }),
    ).toEqual({ propertyType: "Apartment", bedrooms: 3, furnished: true });
  });

  it.each([
    [{ propertyType: "Apartment", bedrooms: 3, floor: 4 }, "floor", "unknown"],
    [{ propertyType: "Villa", bedrooms: 3 }, "propertyType", "allowed_value"],
    [{ propertyType: "Apartment", bedrooms: "3" }, "bedrooms", "type"],
    [{ propertyType: "Apartment", bedrooms: 0 }, "bedrooms", "minimum"],
    [{ bedrooms: 3 }, "propertyType", "required"],
  ])("rejects invalid bounded attributes", (attributes, fieldId, code) => {
    try {
      validatePublicAttributes(schema, attributes);
      throw new Error("expected validation to fail");
    } catch (error) {
      expect(error).toBeInstanceOf(DraftValidationError);
      expect((error as DraftValidationError).fieldErrors).toContainEqual({ fieldId, code });
    }
  });

  it("rejects malformed category schemas instead of interpreting them loosely", () => {
    expect(() =>
      parsePublicAttributeSchema({
        fields: [{ id: "unsafe key", type: "object", required: true }],
      }),
    ).toThrow(/category attribute schema/iu);
  });

  it.each(["__proto__", "prototype", "constructor"])(
    "rejects prototype-pollution field id %s",
    (id) => {
      expect(() =>
        parsePublicAttributeSchema({
          version: 1,
          fields: [
            {
              id,
              type: "string",
              required: false,
              public: true,
              label: { en: "Unsafe", bn: "Unsafe" },
            },
          ],
        }),
      ).toThrow(/category attribute schema/iu);
    },
  );

  it("supports explicit enums and bounded strings", () => {
    const bounded = parsePublicAttributeSchema({
      version: 1,
      fields: [
        {
          id: "condition",
          type: "enum",
          required: true,
          public: true,
          label: { en: "Condition", bn: "Condition" },
          allowedValues: ["New", "Used"],
          allowedValueLabels: {
            New: { en: "New", bn: "নতুন" },
            Used: { en: "Used", bn: "ব্যবহৃত" },
          },
        },
        {
          id: "model",
          type: "string",
          required: true,
          public: true,
          label: { en: "Model", bn: "Model" },
          minLength: 2,
          maxLength: 20,
        },
      ],
    });

    expect(validatePublicAttributes(bounded, { condition: "Used", model: "S24" })).toEqual({
      condition: "Used",
      model: "S24",
    });
    expect(() => validatePublicAttributes(bounded, { condition: "Broken", model: "S24" })).toThrow(
      DraftValidationError,
    );
    expect(() => validatePublicAttributes(bounded, { condition: "Used", model: "x" })).toThrow(
      DraftValidationError,
    );
    expect(() =>
      validatePublicAttributes(bounded, { condition: "Used", model: { nested: true } }),
    ).toThrow(DraftValidationError);
  });
});
