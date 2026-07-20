-- Complete the approved bilingual, explicitly typed schema contract for upgraded databases.
WITH "LocalizedCategorySchema" AS (
  SELECT
    "categoryVersion"."id",
    "categoryVersion"."publicAttributeSchema" || jsonb_build_object(
      'fields', (
        SELECT jsonb_agg(
          ("field" - 'minLength' - 'maxLength' - 'allowedValues' - 'allowedValueLabels') ||
          jsonb_build_object(
            'type', CASE
              WHEN jsonb_typeof("allowed"."values") = 'array'
                AND jsonb_array_length("allowed"."values") > 0
                THEN 'enum'
              ELSE "field" ->> 'type'
            END,
            'label', jsonb_build_object(
              'en', COALESCE(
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
            WHEN "field" ->> 'type' = 'string'
              THEN jsonb_build_object('maxLength', 200)
            ELSE '{}'::jsonb
          END
          ORDER BY "fieldWithOrder"."ordinality"
        )
        FROM jsonb_array_elements("categoryVersion"."publicAttributeSchema" -> 'fields')
          WITH ORDINALITY AS "fieldWithOrder"("field", "ordinality")
        LEFT JOIN LATERAL (
          SELECT CASE
            WHEN "field" ->> 'id' = 'propertyType' THEN '["Apartment", "House"]'::jsonb
            ELSE "field" -> 'allowedValues'
          END AS "values"
        ) AS "allowed" ON true
      )
    ) AS "schema"
  FROM "CategoryVersion" AS "categoryVersion"
  WHERE "categoryVersion"."publicAttributeSchema" ->> 'version' = '1'
    AND jsonb_typeof("categoryVersion"."publicAttributeSchema" -> 'fields') = 'array'
)
UPDATE "CategoryVersion" AS "categoryVersion"
SET "publicAttributeSchema" = "localized"."schema"
FROM "LocalizedCategorySchema" AS "localized"
WHERE "categoryVersion"."id" = "localized"."id";
