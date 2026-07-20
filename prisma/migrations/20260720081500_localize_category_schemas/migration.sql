-- Create a new governed category version instead of rewriting any schema already pinned
-- by a listing or immutable ListingVersion snapshot.
WITH "LocalizedCategorySchema" AS (
  SELECT
    "source"."id" AS "sourceId",
    "source"."id" || '-governed-v2' AS "id",
    jsonb_build_object(
      'version', 1,
      'fields', COALESCE(
        (
          SELECT jsonb_agg(
            jsonb_build_object(
              'id', "field" ->> 'id',
              'type', CASE
                WHEN jsonb_typeof("allowed"."values") = 'array'
                  AND jsonb_array_length("allowed"."values") > 0
                  THEN 'enum'
                ELSE "field" ->> 'type'
              END,
              'required', CASE
                WHEN "source"."categoryId" = 'cat-property-rent'
                  AND "field" ->> 'id' IN ('propertyType', 'bedrooms', 'bathrooms', 'sizeSqft')
                  THEN true
                ELSE COALESCE(("field" ->> 'required')::boolean, false)
              END,
              'public', true,
              'label', jsonb_build_object(
                'en', COALESCE(
                  "filter"."labelEn",
                  "field" -> 'label' ->> 'en',
                  initcap(regexp_replace("field" ->> 'id', '([a-z])([A-Z])', '\1 \2', 'g'))
                ),
                'bn', CASE "field" ->> 'id'
                  WHEN 'propertyType' THEN 'সম্পত্তির ধরন'
                  WHEN 'bedrooms' THEN 'শোবার ঘর'
                  WHEN 'bathrooms' THEN 'বাথরুম'
                  WHEN 'sizeSqft' THEN 'আয়তন (বর্গফুট)'
                  WHEN 'furnished' THEN 'সাজানো'
                  WHEN 'accidentDeclaration' THEN 'দুর্ঘটনার ঘোষণা'
                  WHEN 'authority' THEN 'কর্তৃপক্ষ'
                  WHEN 'availabilityNote' THEN 'প্রাপ্যতার তথ্য'
                  WHEN 'boxAvailable' THEN 'বক্স আছে'
                  WHEN 'brand' THEN 'ব্র্যান্ড'
                  WHEN 'compensationBasis' THEN 'পারিশ্রমিকের ভিত্তি'
                  WHEN 'condition' THEN 'অবস্থা'
                  WHEN 'depositAmountMinor' THEN 'জামানতের পরিমাণ'
                  WHEN 'employmentType' THEN 'চাকরির ধরন'
                  WHEN 'facing' THEN 'মুখী'
                  WHEN 'fuel' THEN 'জ্বালানি'
                  WHEN 'itemType' THEN 'পণ্যের ধরন'
                  WHEN 'make' THEN 'প্রস্তুতকারক'
                  WHEN 'measurementUnit' THEN 'পরিমাপের একক'
                  WHEN 'measurementValue' THEN 'পরিমাপ'
                  WHEN 'mileageKm' THEN 'মাইলেজ (কিমি)'
                  WHEN 'minimumRentalDays' THEN 'ন্যূনতম ভাড়ার দিন'
                  WHEN 'model' THEN 'মডেল'
                  WHEN 'noAdvanceFee' THEN 'অগ্রিম ফি নেই'
                  WHEN 'pricingBasis' THEN 'মূল্যের ভিত্তি'
                  WHEN 'repairHistory' THEN 'মেরামতের ইতিহাস'
                  WHEN 'roadWidthFt' THEN 'রাস্তার প্রস্থ (ফুট)'
                  WHEN 'serviceArea' THEN 'সেবার এলাকা'
                  WHEN 'serviceType' THEN 'সেবার ধরন'
                  WHEN 'transmission' THEN 'ট্রান্সমিশন'
                  WHEN 'warranty' THEN 'ওয়ারেন্টি'
                  WHEN 'workMode' THEN 'কাজের ধরন'
                  WHEN 'year' THEN 'বছর'
                  ELSE COALESCE(
                    "filter"."labelBn",
                    "field" -> 'label' ->> 'bn',
                    initcap(regexp_replace("field" ->> 'id', '([a-z])([A-Z])', '\1 \2', 'g'))
                  )
                END
              )
            ) ||
            CASE
              WHEN jsonb_typeof("allowed"."values") = 'array'
                AND jsonb_array_length("allowed"."values") > 0
                THEN jsonb_build_object(
                  'allowedValues', "allowed"."values",
                  'allowedValueLabels', (
                    SELECT jsonb_object_agg(
                      "allowedValue",
                      jsonb_build_object(
                        'en', "allowedValue",
                        'bn', CASE "allowedValue"
                          WHEN 'Apartment' THEN 'অ্যাপার্টমেন্ট'
                          WHEN 'House' THEN 'বাড়ি'
                          WHEN 'katha' THEN 'কাঠা'
                          WHEN 'decimal' THEN 'শতক'
                          WHEN 'Samsung' THEN 'স্যামসাং'
                          WHEN 'Apple' THEN 'অ্যাপল'
                          WHEN 'Used' THEN 'ব্যবহৃত'
                          WHEN 'New' THEN 'নতুন'
                          WHEN 'Toyota' THEN 'টয়োটা'
                          WHEN 'Honda' THEN 'হোন্ডা'
                          WHEN 'AC repair' THEN 'এসি মেরামত'
                          WHEN 'Electrical' THEN 'বৈদ্যুতিক সেবা'
                          WHEN 'Full-time' THEN 'পূর্ণকালীন'
                          WHEN 'Part-time' THEN 'খণ্ডকালীন'
                          WHEN 'Camera' THEN 'ক্যামেরা'
                          WHEN 'Tool' THEN 'সরঞ্জাম'
                          ELSE "allowedValue"
                        END
                      )
                    )
                    FROM jsonb_array_elements_text("allowed"."values") AS "allowedValue"
                  )
                )
              WHEN "field" ->> 'type' = 'number'
                THEN jsonb_build_object(
                  'minimum', COALESCE(("field" ->> 'minimum')::numeric, 0),
                  'maximum', COALESCE(("field" ->> 'maximum')::numeric, 1000000000)
                )
              WHEN "field" ->> 'type' = 'string'
                THEN jsonb_build_object(
                  'maxLength', COALESCE(("field" ->> 'maxLength')::integer, 200)
                )
              ELSE '{}'::jsonb
            END
            ORDER BY "fieldWithOrder"."ordinality"
          )
          FROM jsonb_array_elements("source"."publicAttributeSchema" -> 'fields')
            WITH ORDINALITY AS "fieldWithOrder"("field", "ordinality")
          LEFT JOIN "CategoryFilterDefinition" AS "filter"
            ON "filter"."categoryVersionId" = "source"."id"
            AND "filter"."fieldId" = "field" ->> 'id'
          LEFT JOIN LATERAL (
            SELECT CASE
              WHEN "field" ->> 'id' = 'propertyType' THEN '["Apartment", "House"]'::jsonb
              WHEN jsonb_typeof("filter"."allowedValues") = 'array'
                THEN "filter"."allowedValues"
              ELSE "field" -> 'allowedValues'
            END AS "values"
          ) AS "allowed" ON true
        ),
        '[]'::jsonb
      )
    ) AS "schema"
  FROM "CategoryVersion" AS "source"
  WHERE "source"."version" = 1
    AND jsonb_typeof("source"."publicAttributeSchema" -> 'fields') = 'array'
)
INSERT INTO "CategoryVersion" (
  "id",
  "categoryId",
  "version",
  "labelEn",
  "labelBn",
  "descriptionEn",
  "descriptionBn",
  "supportedModes",
  "riskTier",
  "publicAttributeSchema",
  "active",
  "effectiveAt",
  "createdAt"
)
SELECT
  "localized"."id",
  "source"."categoryId",
  2,
  "source"."labelEn",
  "source"."labelBn",
  "source"."descriptionEn",
  "source"."descriptionBn",
  "source"."supportedModes",
  "source"."riskTier",
  "localized"."schema",
  true,
  "source"."effectiveAt",
  CURRENT_TIMESTAMP
FROM "LocalizedCategorySchema" AS "localized"
JOIN "CategoryVersion" AS "source" ON "source"."id" = "localized"."sourceId"
ON CONFLICT ("categoryId", "version") DO NOTHING;

-- Filters are version-owned too, so copy them to the new version rather than retargeting
-- or rewriting definitions pinned to version 1.
INSERT INTO "CategoryFilterDefinition" (
  "id",
  "categoryVersionId",
  "fieldId",
  "labelEn",
  "labelBn",
  "type",
  "allowedValues",
  "active",
  "sortOrder"
)
SELECT
  "filter"."id" || '-governed-v2',
  "target"."id",
  "filter"."fieldId",
  "filter"."labelEn",
  "filter"."labelBn",
  "filter"."type",
  "filter"."allowedValues",
  "filter"."active",
  "filter"."sortOrder"
FROM "CategoryFilterDefinition" AS "filter"
JOIN "CategoryVersion" AS "source"
  ON "source"."id" = "filter"."categoryVersionId"
  AND "source"."version" = 1
JOIN "CategoryVersion" AS "target"
  ON "target"."categoryId" = "source"."categoryId"
  AND "target"."version" = 2
ON CONFLICT ("id") DO NOTHING;
