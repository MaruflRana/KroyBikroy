type AliasLocaleSeed = "EN" | "BN" | "BANGLISH";
type CategoryRiskTierSeed = "LOW" | "MEDIUM" | "HIGH";
type FilterTypeSeed = "SELECT" | "RANGE" | "BOOLEAN";
type ListingModeSeed = "BUY" | "RENT" | "SERVICE" | "JOB";
type ListingStatusSeed = "PUBLISHED";
type LocationTypeSeed = "COUNTRY" | "DIVISION" | "DISTRICT" | "CITY" | "UPAZILA" | "AREA";
type PricePeriodSeed = "FIXED" | "DAY" | "MONTH";
type SellerTypeSeed = "INDIVIDUAL" | "AGENT" | "BUSINESS" | "DEALER" | "EMPLOYER";

interface AliasSeed {
  id: string;
  alias: string;
  normalizedAlias: string;
  locale: AliasLocaleSeed;
}

interface FilterSeed {
  id: string;
  fieldId: string;
  labelEn: string;
  labelBn: string;
  type: FilterTypeSeed;
  allowedValues?: string[];
  sortOrder: number;
}

export interface CategorySeed {
  id: string;
  slug: string;
  versionId: string;
  labelEn: string;
  labelBn: string;
  descriptionEn: string;
  descriptionBn: string;
  supportedModes: ListingModeSeed[];
  riskTier: CategoryRiskTierSeed;
  publicAttributeSchema: {
    fields: { id: string; type: "string" | "number" | "boolean"; public: true }[];
  };
  aliases: AliasSeed[];
  filters: FilterSeed[];
}

export interface LocationSeed {
  id: string;
  parentId: string | null;
  type: LocationTypeSeed;
  canonicalNameEn: string;
  canonicalNameBn: string;
  slug: string;
  aliases: (AliasSeed & { sourceLabel: string })[];
}

export interface ListingSeed {
  id: string;
  slug: string;
  titleEn: string;
  titleBn: string;
  descriptionEn: string;
  descriptionBn: string;
  categoryId: string;
  categoryVersionId: string;
  status: ListingStatusSeed;
  priceAmountMinor: bigint;
  pricePeriod: PricePeriodSeed;
  publicLocationId: string;
  publicLocationEn: string;
  publicLocationBn: string;
  canonicalLocationIds: string[];
  publicAttributes: Record<string, string | number | boolean | string[]>;
  normalizedTerms: string[];
  sellerType: SellerTypeSeed;
  freshnessAt: Date;
  publishedAt: Date;
  imagePath: string;
  testDataLabel: "Demonstration data";
}

const EFFECTIVE_AT = new Date("2026-07-01T00:00:00.000Z");
const FRESHNESS_AT = new Date("2026-07-18T09:00:00.000Z");
const PUBLISHED_AT = new Date("2026-07-17T09:00:00.000Z");

export { EFFECTIVE_AT };

export const categorySeeds: CategorySeed[] = [
  {
    id: "cat-property-rent",
    slug: "property-rent",
    versionId: "catver-property-rent-v1",
    labelEn: "Residential property rent",
    labelBn: "বাসা ভাড়া",
    descriptionEn: "Apartments and houses offered for residential rent.",
    descriptionBn: "আবাসিক ভাড়ার জন্য অ্যাপার্টমেন্ট ও বাসা।",
    supportedModes: ["RENT"],
    riskTier: "HIGH",
    publicAttributeSchema: {
      fields: [
        { id: "propertyType", type: "string", public: true },
        { id: "bedrooms", type: "number", public: true },
        { id: "bathrooms", type: "number", public: true },
        { id: "sizeSqft", type: "number", public: true },
        { id: "furnished", type: "boolean", public: true },
      ],
    },
    aliases: [
      { id: "catalias-flat", alias: "flat", normalizedAlias: "flat", locale: "EN" },
      { id: "catalias-basha", alias: "basha", normalizedAlias: "basha", locale: "BANGLISH" },
      { id: "catalias-basha-bn", alias: "বাসা", normalizedAlias: "বাসা", locale: "BN" },
    ],
    filters: [
      {
        id: "filter-rent-bedrooms",
        fieldId: "bedrooms",
        labelEn: "Bedrooms",
        labelBn: "বেডরুম",
        type: "RANGE",
        sortOrder: 1,
      },
      {
        id: "filter-rent-furnished",
        fieldId: "furnished",
        labelEn: "Furnished",
        labelBn: "সাজানো",
        type: "BOOLEAN",
        sortOrder: 2,
      },
    ],
  },
  {
    id: "cat-property-sale",
    slug: "property-sale",
    versionId: "catver-property-sale-v1",
    labelEn: "Property sale",
    labelBn: "সম্পত্তি বিক্রি",
    descriptionEn: "Residential property offered for sale.",
    descriptionBn: "বিক্রয়ের জন্য আবাসিক সম্পত্তি।",
    supportedModes: ["BUY"],
    riskTier: "HIGH",
    publicAttributeSchema: {
      fields: [
        { id: "propertyType", type: "string", public: true },
        { id: "bedrooms", type: "number", public: true },
        { id: "bathrooms", type: "number", public: true },
        { id: "sizeSqft", type: "number", public: true },
      ],
    },
    aliases: [
      {
        id: "catalias-apartment-sale",
        alias: "apartment sale",
        normalizedAlias: "apartment sale",
        locale: "EN",
      },
      {
        id: "catalias-flat-bikri",
        alias: "flat bikri",
        normalizedAlias: "flat bikri",
        locale: "BANGLISH",
      },
      {
        id: "catalias-property-sale-bn",
        alias: "ফ্ল্যাট বিক্রি",
        normalizedAlias: "ফ্ল্যাট বিক্রি",
        locale: "BN",
      },
    ],
    filters: [
      {
        id: "filter-sale-bedrooms",
        fieldId: "bedrooms",
        labelEn: "Bedrooms",
        labelBn: "বেডরুম",
        type: "RANGE",
        sortOrder: 1,
      },
    ],
  },
  {
    id: "cat-land-plot",
    slug: "land-plot",
    versionId: "catver-land-plot-v1",
    labelEn: "Land or plot",
    labelBn: "জমি বা প্লট",
    descriptionEn: "Land and plot listings with subtype-specific public facts.",
    descriptionBn: "ধরনভিত্তিক তথ্যসহ জমি ও প্লটের তালিকা।",
    supportedModes: ["BUY"],
    riskTier: "HIGH",
    publicAttributeSchema: {
      fields: [
        { id: "measurementValue", type: "number", public: true },
        { id: "measurementUnit", type: "string", public: true },
        { id: "roadWidthFt", type: "number", public: true },
        { id: "facing", type: "string", public: true },
        { id: "authority", type: "string", public: true },
      ],
    },
    aliases: [
      { id: "catalias-land", alias: "land", normalizedAlias: "land", locale: "EN" },
      { id: "catalias-jomi", alias: "jomi", normalizedAlias: "jomi", locale: "BANGLISH" },
      { id: "catalias-jomi-bn", alias: "জমি", normalizedAlias: "জমি", locale: "BN" },
    ],
    filters: [
      {
        id: "filter-land-unit",
        fieldId: "measurementUnit",
        labelEn: "Land unit",
        labelBn: "জমির একক",
        type: "SELECT",
        allowedValues: ["katha", "decimal"],
        sortOrder: 1,
      },
    ],
  },
  {
    id: "cat-mobile-electronics",
    slug: "mobile-electronics",
    versionId: "catver-mobile-electronics-v1",
    labelEn: "Mobile and electronics",
    labelBn: "মোবাইল ও ইলেকট্রনিক্স",
    descriptionEn: "Phones and electronics with structured condition facts.",
    descriptionBn: "কাঠামোবদ্ধ অবস্থার তথ্যসহ মোবাইল ও ইলেকট্রনিক্স।",
    supportedModes: ["BUY"],
    riskTier: "MEDIUM",
    publicAttributeSchema: {
      fields: [
        { id: "brand", type: "string", public: true },
        { id: "model", type: "string", public: true },
        { id: "condition", type: "string", public: true },
        { id: "warranty", type: "string", public: true },
        { id: "boxAvailable", type: "boolean", public: true },
        { id: "repairHistory", type: "string", public: true },
      ],
    },
    aliases: [
      { id: "catalias-mobile", alias: "mobile", normalizedAlias: "mobile", locale: "EN" },
      { id: "catalias-phone", alias: "phone", normalizedAlias: "phone", locale: "EN" },
      { id: "catalias-mobail", alias: "mobail", normalizedAlias: "mobail", locale: "BANGLISH" },
      { id: "catalias-mobile-bn", alias: "মোবাইল", normalizedAlias: "মোবাইল", locale: "BN" },
    ],
    filters: [
      {
        id: "filter-mobile-brand",
        fieldId: "brand",
        labelEn: "Brand",
        labelBn: "ব্র্যান্ড",
        type: "SELECT",
        allowedValues: ["Samsung", "Apple"],
        sortOrder: 1,
      },
      {
        id: "filter-mobile-condition",
        fieldId: "condition",
        labelEn: "Condition",
        labelBn: "অবস্থা",
        type: "SELECT",
        allowedValues: ["Used", "New"],
        sortOrder: 2,
      },
    ],
  },
  {
    id: "cat-vehicle",
    slug: "vehicle",
    versionId: "catver-vehicle-v1",
    labelEn: "Vehicle",
    labelBn: "যানবাহন",
    descriptionEn: "Cars and vehicles with structured public declarations.",
    descriptionBn: "কাঠামোবদ্ধ প্রকাশ্য ঘোষণাসহ গাড়ি ও যানবাহন।",
    supportedModes: ["BUY"],
    riskTier: "HIGH",
    publicAttributeSchema: {
      fields: [
        { id: "make", type: "string", public: true },
        { id: "model", type: "string", public: true },
        { id: "year", type: "number", public: true },
        { id: "mileageKm", type: "number", public: true },
        { id: "fuel", type: "string", public: true },
        { id: "transmission", type: "string", public: true },
        { id: "accidentDeclaration", type: "string", public: true },
      ],
    },
    aliases: [
      { id: "catalias-car", alias: "car", normalizedAlias: "car", locale: "EN" },
      { id: "catalias-gari", alias: "gari", normalizedAlias: "gari", locale: "BANGLISH" },
      { id: "catalias-gari-bn", alias: "গাড়ি", normalizedAlias: "গাড়ি", locale: "BN" },
    ],
    filters: [
      {
        id: "filter-vehicle-make",
        fieldId: "make",
        labelEn: "Make",
        labelBn: "ব্র্যান্ড",
        type: "SELECT",
        allowedValues: ["Toyota", "Honda"],
        sortOrder: 1,
      },
      {
        id: "filter-vehicle-year",
        fieldId: "year",
        labelEn: "Year",
        labelBn: "সাল",
        type: "RANGE",
        sortOrder: 2,
      },
    ],
  },
  {
    id: "cat-service",
    slug: "service",
    versionId: "catver-service-v1",
    labelEn: "Service",
    labelBn: "সেবা",
    descriptionEn: "Local professional and household services.",
    descriptionBn: "স্থানীয় পেশাদার ও গৃহস্থালি সেবা।",
    supportedModes: ["SERVICE"],
    riskTier: "LOW",
    publicAttributeSchema: {
      fields: [
        { id: "serviceType", type: "string", public: true },
        { id: "serviceArea", type: "string", public: true },
        { id: "pricingBasis", type: "string", public: true },
      ],
    },
    aliases: [
      { id: "catalias-service", alias: "service", normalizedAlias: "service", locale: "EN" },
      { id: "catalias-seba", alias: "seba", normalizedAlias: "seba", locale: "BANGLISH" },
      { id: "catalias-service-bn", alias: "সেবা", normalizedAlias: "সেবা", locale: "BN" },
    ],
    filters: [
      {
        id: "filter-service-type",
        fieldId: "serviceType",
        labelEn: "Service type",
        labelBn: "সেবার ধরন",
        type: "SELECT",
        allowedValues: ["AC repair", "Electrical"],
        sortOrder: 1,
      },
    ],
  },
  {
    id: "cat-job",
    slug: "job",
    versionId: "catver-job-v1",
    labelEn: "Job",
    labelBn: "চাকরি",
    descriptionEn: "Jobs with employer, terms, and no-advance-fee facts.",
    descriptionBn: "নিয়োগকর্তা, শর্ত ও অগ্রিম ফি নিষেধের তথ্যসহ চাকরি।",
    supportedModes: ["JOB"],
    riskTier: "MEDIUM",
    publicAttributeSchema: {
      fields: [
        { id: "employmentType", type: "string", public: true },
        { id: "workMode", type: "string", public: true },
        { id: "compensationBasis", type: "string", public: true },
        { id: "noAdvanceFee", type: "boolean", public: true },
      ],
    },
    aliases: [
      { id: "catalias-job", alias: "job", normalizedAlias: "job", locale: "EN" },
      { id: "catalias-chakri", alias: "chakri", normalizedAlias: "chakri", locale: "BANGLISH" },
      { id: "catalias-job-bn", alias: "চাকরি", normalizedAlias: "চাকরি", locale: "BN" },
    ],
    filters: [
      {
        id: "filter-job-type",
        fieldId: "employmentType",
        labelEn: "Employment type",
        labelBn: "চাকরির ধরন",
        type: "SELECT",
        allowedValues: ["Full-time", "Part-time"],
        sortOrder: 1,
      },
    ],
  },
  {
    id: "cat-rental-item",
    slug: "rental-item",
    versionId: "catver-rental-item-v1",
    labelEn: "Rental item",
    labelBn: "ভাড়ার জিনিস",
    descriptionEn: "Items offered with a time-based rental period and terms.",
    descriptionBn: "সময়ভিত্তিক ভাড়া ও শর্তসহ ভাড়ার জিনিস।",
    supportedModes: ["RENT"],
    riskTier: "MEDIUM",
    publicAttributeSchema: {
      fields: [
        { id: "itemType", type: "string", public: true },
        { id: "minimumRentalDays", type: "number", public: true },
        { id: "depositAmountMinor", type: "number", public: true },
        { id: "availabilityNote", type: "string", public: true },
      ],
    },
    aliases: [
      {
        id: "catalias-rental-item",
        alias: "rent item",
        normalizedAlias: "rent item",
        locale: "EN",
      },
      {
        id: "catalias-bhara-item",
        alias: "bhara item",
        normalizedAlias: "bhara item",
        locale: "BANGLISH",
      },
      {
        id: "catalias-rental-item-bn",
        alias: "ভাড়ার জিনিস",
        normalizedAlias: "ভাড়ার জিনিস",
        locale: "BN",
      },
    ],
    filters: [
      {
        id: "filter-rental-type",
        fieldId: "itemType",
        labelEn: "Item type",
        labelBn: "জিনিসের ধরন",
        type: "SELECT",
        allowedValues: ["Camera", "Tool"],
        sortOrder: 1,
      },
    ],
  },
];

export const locationSeeds: LocationSeed[] = [
  {
    id: "loc-bangladesh",
    parentId: null,
    type: "COUNTRY",
    canonicalNameEn: "Bangladesh",
    canonicalNameBn: "বাংলাদেশ",
    slug: "bangladesh",
    aliases: [],
  },
  {
    id: "loc-dhaka-division",
    parentId: "loc-bangladesh",
    type: "DIVISION",
    canonicalNameEn: "Dhaka Division",
    canonicalNameBn: "ঢাকা বিভাগ",
    slug: "dhaka-division",
    aliases: [],
  },
  {
    id: "loc-dhaka-district",
    parentId: "loc-dhaka-division",
    type: "DISTRICT",
    canonicalNameEn: "Dhaka District",
    canonicalNameBn: "ঢাকা জেলা",
    slug: "dhaka-district",
    aliases: [],
  },
  {
    id: "loc-dhaka-city",
    parentId: "loc-dhaka-district",
    type: "CITY",
    canonicalNameEn: "Dhaka City",
    canonicalNameBn: "ঢাকা শহর",
    slug: "dhaka-city",
    aliases: [
      {
        id: "localias-dhaka",
        alias: "Dhaka",
        normalizedAlias: "dhaka",
        locale: "EN",
        sourceLabel: "Familiar city name",
      },
      {
        id: "localias-dhaka-bn",
        alias: "ঢাকা",
        normalizedAlias: "ঢাকা",
        locale: "BN",
        sourceLabel: "Bangla city name",
      },
    ],
  },
  {
    id: "loc-uttara",
    parentId: "loc-dhaka-city",
    type: "AREA",
    canonicalNameEn: "Uttara",
    canonicalNameBn: "উত্তরা",
    slug: "uttara",
    aliases: [
      {
        id: "localias-uttara",
        alias: "Uttara",
        normalizedAlias: "uttara",
        locale: "EN",
        sourceLabel: "Familiar area",
      },
      {
        id: "localias-uttara-bn",
        alias: "উত্তরা",
        normalizedAlias: "উত্তরা",
        locale: "BN",
        sourceLabel: "Bangla familiar area",
      },
      {
        id: "localias-airport-road",
        alias: "Airport Road",
        normalizedAlias: "airport road",
        locale: "EN",
        sourceLabel: "Familiar landmark corridor",
      },
    ],
  },
  {
    id: "loc-mirpur",
    parentId: "loc-dhaka-city",
    type: "AREA",
    canonicalNameEn: "Mirpur",
    canonicalNameBn: "মিরপুর",
    slug: "mirpur",
    aliases: [
      {
        id: "localias-mirpur",
        alias: "Mirpur",
        normalizedAlias: "mirpur",
        locale: "EN",
        sourceLabel: "Familiar area",
      },
      {
        id: "localias-mirpur-bn",
        alias: "মিরপুর",
        normalizedAlias: "মিরপুর",
        locale: "BN",
        sourceLabel: "Bangla familiar area",
      },
    ],
  },
  {
    id: "loc-dhanmondi",
    parentId: "loc-dhaka-city",
    type: "AREA",
    canonicalNameEn: "Dhanmondi",
    canonicalNameBn: "ধানমন্ডি",
    slug: "dhanmondi",
    aliases: [
      {
        id: "localias-dhanmondi",
        alias: "Dhanmondi",
        normalizedAlias: "dhanmondi",
        locale: "EN",
        sourceLabel: "Familiar area",
      },
      {
        id: "localias-dhanmondi-bn",
        alias: "ধানমন্ডি",
        normalizedAlias: "ধানমন্ডি",
        locale: "BN",
        sourceLabel: "Bangla familiar area",
      },
    ],
  },
  {
    id: "loc-gulshan",
    parentId: "loc-dhaka-city",
    type: "AREA",
    canonicalNameEn: "Gulshan",
    canonicalNameBn: "গুলশান",
    slug: "gulshan",
    aliases: [
      {
        id: "localias-gulshan",
        alias: "Gulshan",
        normalizedAlias: "gulshan",
        locale: "EN",
        sourceLabel: "Familiar area",
      },
      {
        id: "localias-gulshan-bn",
        alias: "গুলশান",
        normalizedAlias: "গুলশান",
        locale: "BN",
        sourceLabel: "Bangla familiar area",
      },
    ],
  },
  {
    id: "loc-narayanganj-district",
    parentId: "loc-dhaka-division",
    type: "DISTRICT",
    canonicalNameEn: "Narayanganj District",
    canonicalNameBn: "নারায়ণগঞ্জ জেলা",
    slug: "narayanganj-district",
    aliases: [],
  },
  {
    id: "loc-rupganj",
    parentId: "loc-narayanganj-district",
    type: "UPAZILA",
    canonicalNameEn: "Rupganj",
    canonicalNameBn: "রূপগঞ্জ",
    slug: "rupganj",
    aliases: [],
  },
  {
    id: "loc-purbachal",
    parentId: "loc-rupganj",
    type: "AREA",
    canonicalNameEn: "Purbachal",
    canonicalNameBn: "পূর্বাচল",
    slug: "purbachal",
    aliases: [
      {
        id: "localias-purbachal",
        alias: "Purbachal",
        normalizedAlias: "purbachal",
        locale: "EN",
        sourceLabel: "Familiar development area",
      },
      {
        id: "localias-purbachal-bn",
        alias: "পূর্বাচল",
        normalizedAlias: "পূর্বাচল",
        locale: "BN",
        sourceLabel: "Bangla familiar area",
      },
    ],
  },
  {
    id: "loc-chattogram-division",
    parentId: "loc-bangladesh",
    type: "DIVISION",
    canonicalNameEn: "Chattogram Division",
    canonicalNameBn: "চট্টগ্রাম বিভাগ",
    slug: "chattogram-division",
    aliases: [],
  },
  {
    id: "loc-chattogram-district",
    parentId: "loc-chattogram-division",
    type: "DISTRICT",
    canonicalNameEn: "Chattogram District",
    canonicalNameBn: "চট্টগ্রাম জেলা",
    slug: "chattogram-district",
    aliases: [],
  },
  {
    id: "loc-chattogram-city",
    parentId: "loc-chattogram-district",
    type: "CITY",
    canonicalNameEn: "Chattogram City",
    canonicalNameBn: "চট্টগ্রাম শহর",
    slug: "chattogram-city",
    aliases: [
      {
        id: "localias-chittagong",
        alias: "Chittagong",
        normalizedAlias: "chittagong",
        locale: "EN",
        sourceLabel: "Familiar English alias",
      },
      {
        id: "localias-chattogram-bn",
        alias: "চট্টগ্রাম",
        normalizedAlias: "চট্টগ্রাম",
        locale: "BN",
        sourceLabel: "Bangla city name",
      },
    ],
  },
  {
    id: "loc-agrabad",
    parentId: "loc-chattogram-city",
    type: "AREA",
    canonicalNameEn: "Agrabad",
    canonicalNameBn: "আগ্রাবাদ",
    slug: "agrabad",
    aliases: [
      {
        id: "localias-agrabad",
        alias: "Agrabad",
        normalizedAlias: "agrabad",
        locale: "EN",
        sourceLabel: "Familiar area",
      },
      {
        id: "localias-agrabad-bn",
        alias: "আগ্রাবাদ",
        normalizedAlias: "আগ্রাবাদ",
        locale: "BN",
        sourceLabel: "Bangla familiar area",
      },
    ],
  },
];

export const listingSeeds: ListingSeed[] = [
  {
    id: "lst-demo-property-rent-uttara",
    slug: "demo-family-apartment-uttara",
    titleEn: "Demo family apartment in Uttara",
    titleBn: "উত্তরায় ডেমো পারিবারিক ফ্ল্যাট",
    descriptionEn:
      "Demonstration data: a synthetic residential rent listing with approximate public location.",
    descriptionBn: "Demonstration data: আনুমানিক প্রকাশ্য লোকেশনসহ কৃত্রিম বাসা ভাড়ার তালিকা।",
    categoryId: "cat-property-rent",
    categoryVersionId: "catver-property-rent-v1",
    status: "PUBLISHED",
    priceAmountMinor: 3_500_000n,
    pricePeriod: "MONTH",
    publicLocationId: "loc-uttara",
    publicLocationEn: "Uttara, Dhaka",
    publicLocationBn: "উত্তরা, ঢাকা",
    canonicalLocationIds: [
      "loc-bangladesh",
      "loc-dhaka-division",
      "loc-dhaka-district",
      "loc-dhaka-city",
      "loc-uttara",
    ],
    publicAttributes: {
      propertyType: "Apartment",
      bedrooms: 3,
      bathrooms: 2,
      sizeSqft: 1450,
      furnished: false,
    },
    normalizedTerms: ["demo", "flat", "apartment", "basha", "বাসা", "ফ্ল্যাট", "uttara", "উত্তরা"],
    sellerType: "INDIVIDUAL",
    freshnessAt: FRESHNESS_AT,
    publishedAt: PUBLISHED_AT,
    imagePath: "/demo/property-rent.svg",
    testDataLabel: "Demonstration data",
  },
  {
    id: "lst-demo-property-sale-gulshan",
    slug: "demo-apartment-sale-gulshan",
    titleEn: "Demo apartment for sale in Gulshan",
    titleBn: "গুলশানে বিক্রয়ের জন্য ডেমো ফ্ল্যাট",
    descriptionEn:
      "Demonstration data: a synthetic property sale record without an exact private address.",
    descriptionBn:
      "Demonstration data: সঠিক ব্যক্তিগত ঠিকানা ছাড়া কৃত্রিম সম্পত্তি বিক্রির তালিকা।",
    categoryId: "cat-property-sale",
    categoryVersionId: "catver-property-sale-v1",
    status: "PUBLISHED",
    priceAmountMinor: 2_450_000_000n,
    pricePeriod: "FIXED",
    publicLocationId: "loc-gulshan",
    publicLocationEn: "Gulshan, Dhaka",
    publicLocationBn: "গুলশান, ঢাকা",
    canonicalLocationIds: [
      "loc-bangladesh",
      "loc-dhaka-division",
      "loc-dhaka-district",
      "loc-dhaka-city",
      "loc-gulshan",
    ],
    publicAttributes: { propertyType: "Apartment", bedrooms: 3, bathrooms: 3, sizeSqft: 2150 },
    normalizedTerms: [
      "demo",
      "apartment",
      "sale",
      "flat bikri",
      "ফ্ল্যাট বিক্রি",
      "gulshan",
      "গুলশান",
    ],
    sellerType: "AGENT",
    freshnessAt: FRESHNESS_AT,
    publishedAt: PUBLISHED_AT,
    imagePath: "/demo/property-sale.svg",
    testDataLabel: "Demonstration data",
  },
  {
    id: "lst-demo-land-purbachal",
    slug: "demo-five-katha-plot-purbachal",
    titleEn: "Demo five katha plot in Purbachal",
    titleBn: "পূর্বাচলে ডেমো পাঁচ কাঠার প্লট",
    descriptionEn: "Demonstration data: synthetic land facts and an approximate public area only.",
    descriptionBn: "Demonstration data: কৃত্রিম জমির তথ্য ও শুধু আনুমানিক প্রকাশ্য এলাকা।",
    categoryId: "cat-land-plot",
    categoryVersionId: "catver-land-plot-v1",
    status: "PUBLISHED",
    priceAmountMinor: 720_000_000n,
    pricePeriod: "FIXED",
    publicLocationId: "loc-purbachal",
    publicLocationEn: "Purbachal, Rupganj",
    publicLocationBn: "পূর্বাচল, রূপগঞ্জ",
    canonicalLocationIds: [
      "loc-bangladesh",
      "loc-dhaka-division",
      "loc-narayanganj-district",
      "loc-rupganj",
      "loc-purbachal",
    ],
    publicAttributes: {
      measurementValue: 5,
      measurementUnit: "katha",
      roadWidthFt: 30,
      facing: "South",
      authority: "Demonstration authority label",
    },
    normalizedTerms: ["demo", "land", "plot", "jomi", "জমি", "প্লট", "purbachal", "পূর্বাচল"],
    sellerType: "AGENT",
    freshnessAt: FRESHNESS_AT,
    publishedAt: PUBLISHED_AT,
    imagePath: "/demo/land-plot.svg",
    testDataLabel: "Demonstration data",
  },
  {
    id: "lst-demo-mobile-mirpur",
    slug: "demo-smartphone-mirpur",
    titleEn: "Demo smartphone in Mirpur",
    titleBn: "মিরপুরে ডেমো স্মার্টফোন",
    descriptionEn:
      "Demonstration data: synthetic condition, warranty, box, and repair-history facts.",
    descriptionBn: "Demonstration data: কৃত্রিম অবস্থা, ওয়ারেন্টি, বাক্স ও মেরামতের তথ্য।",
    categoryId: "cat-mobile-electronics",
    categoryVersionId: "catver-mobile-electronics-v1",
    status: "PUBLISHED",
    priceAmountMinor: 7_200_000n,
    pricePeriod: "FIXED",
    publicLocationId: "loc-mirpur",
    publicLocationEn: "Mirpur, Dhaka",
    publicLocationBn: "মিরপুর, ঢাকা",
    canonicalLocationIds: [
      "loc-bangladesh",
      "loc-dhaka-division",
      "loc-dhaka-district",
      "loc-dhaka-city",
      "loc-mirpur",
    ],
    publicAttributes: {
      brand: "Samsung",
      model: "Demo S-series",
      condition: "Used",
      warranty: "No active warranty",
      boxAvailable: true,
      repairHistory: "Screen replaced (synthetic statement)",
    },
    normalizedTerms: [
      "demo",
      "mobile",
      "phone",
      "mobail",
      "মোবাইল",
      "smartphone",
      "mirpur",
      "মিরপুর",
    ],
    sellerType: "INDIVIDUAL",
    freshnessAt: FRESHNESS_AT,
    publishedAt: PUBLISHED_AT,
    imagePath: "/demo/mobile.svg",
    testDataLabel: "Demonstration data",
  },
  {
    id: "lst-demo-vehicle-dhanmondi",
    slug: "demo-hybrid-car-dhanmondi",
    titleEn: "Demo hybrid car in Dhanmondi",
    titleBn: "ধানমন্ডিতে ডেমো হাইব্রিড গাড়ি",
    descriptionEn: "Demonstration data: synthetic vehicle facts and seller declaration only.",
    descriptionBn: "Demonstration data: শুধু কৃত্রিম গাড়ির তথ্য ও বিক্রেতার ঘোষণা।",
    categoryId: "cat-vehicle",
    categoryVersionId: "catver-vehicle-v1",
    status: "PUBLISHED",
    priceAmountMinor: 285_000_000n,
    pricePeriod: "FIXED",
    publicLocationId: "loc-dhanmondi",
    publicLocationEn: "Dhanmondi, Dhaka",
    publicLocationBn: "ধানমন্ডি, ঢাকা",
    canonicalLocationIds: [
      "loc-bangladesh",
      "loc-dhaka-division",
      "loc-dhaka-district",
      "loc-dhaka-city",
      "loc-dhanmondi",
    ],
    publicAttributes: {
      make: "Toyota",
      model: "Demo Hybrid",
      year: 2020,
      mileageKm: 48000,
      fuel: "Hybrid",
      transmission: "Automatic",
      accidentDeclaration: "No accident stated (synthetic)",
    },
    normalizedTerms: ["demo", "vehicle", "car", "gari", "গাড়ি", "hybrid", "dhanmondi", "ধানমন্ডি"],
    sellerType: "DEALER",
    freshnessAt: FRESHNESS_AT,
    publishedAt: PUBLISHED_AT,
    imagePath: "/demo/vehicle.svg",
    testDataLabel: "Demonstration data",
  },
  {
    id: "lst-demo-service-agrabad",
    slug: "demo-ac-repair-agrabad",
    titleEn: "Demo AC repair service in Agrabad",
    titleBn: "আগ্রাবাদে ডেমো এসি মেরামত সেবা",
    descriptionEn:
      "Demonstration data: a synthetic service offer with a public service area and starting price.",
    descriptionBn: "Demonstration data: প্রকাশ্য সেবা এলাকা ও প্রারম্ভিক মূল্যসহ কৃত্রিম সেবা।",
    categoryId: "cat-service",
    categoryVersionId: "catver-service-v1",
    status: "PUBLISHED",
    priceAmountMinor: 150_000n,
    pricePeriod: "FIXED",
    publicLocationId: "loc-agrabad",
    publicLocationEn: "Agrabad, Chattogram",
    publicLocationBn: "আগ্রাবাদ, চট্টগ্রাম",
    canonicalLocationIds: [
      "loc-bangladesh",
      "loc-chattogram-division",
      "loc-chattogram-district",
      "loc-chattogram-city",
      "loc-agrabad",
    ],
    publicAttributes: {
      serviceType: "AC repair",
      serviceArea: "Agrabad public area",
      pricingBasis: "Starting service charge",
    },
    normalizedTerms: [
      "demo",
      "service",
      "seba",
      "সেবা",
      "ac repair",
      "agrabad",
      "আগ্রাবাদ",
      "chattogram",
      "চট্টগ্রাম",
    ],
    sellerType: "BUSINESS",
    freshnessAt: FRESHNESS_AT,
    publishedAt: PUBLISHED_AT,
    imagePath: "/demo/service.svg",
    testDataLabel: "Demonstration data",
  },
  {
    id: "lst-demo-job-gulshan",
    slug: "demo-support-job-gulshan",
    titleEn: "Demo customer support job in Gulshan",
    titleBn: "গুলশানে ডেমো কাস্টমার সাপোর্ট চাকরি",
    descriptionEn:
      "Demonstration data: synthetic employment terms; no application or salary outcome is promised.",
    descriptionBn: "Demonstration data: কৃত্রিম চাকরির শর্ত; আবেদন বা বেতনের ফল নিশ্চিত নয়।",
    categoryId: "cat-job",
    categoryVersionId: "catver-job-v1",
    status: "PUBLISHED",
    priceAmountMinor: 6_500_000n,
    pricePeriod: "MONTH",
    publicLocationId: "loc-gulshan",
    publicLocationEn: "Gulshan, Dhaka",
    publicLocationBn: "গুলশান, ঢাকা",
    canonicalLocationIds: [
      "loc-bangladesh",
      "loc-dhaka-division",
      "loc-dhaka-district",
      "loc-dhaka-city",
      "loc-gulshan",
    ],
    publicAttributes: {
      employmentType: "Full-time",
      workMode: "On-site",
      compensationBasis: "Monthly",
      noAdvanceFee: true,
    },
    normalizedTerms: ["demo", "job", "chakri", "চাকরি", "customer support", "gulshan", "গুলশান"],
    sellerType: "EMPLOYER",
    freshnessAt: FRESHNESS_AT,
    publishedAt: PUBLISHED_AT,
    imagePath: "/demo/job.svg",
    testDataLabel: "Demonstration data",
  },
  {
    id: "lst-demo-rental-camera-mirpur",
    slug: "demo-camera-rental-mirpur",
    titleEn: "Demo camera rental in Mirpur",
    titleBn: "মিরপুরে ডেমো ক্যামেরা ভাড়া",
    descriptionEn:
      "Demonstration data: synthetic rental terms; the platform does not hold the stated deposit.",
    descriptionBn: "Demonstration data: কৃত্রিম ভাড়ার শর্ত; প্ল্যাটফর্ম উল্লিখিত জামানত রাখে না।",
    categoryId: "cat-rental-item",
    categoryVersionId: "catver-rental-item-v1",
    status: "PUBLISHED",
    priceAmountMinor: 180_000n,
    pricePeriod: "DAY",
    publicLocationId: "loc-mirpur",
    publicLocationEn: "Mirpur, Dhaka",
    publicLocationBn: "মিরপুর, ঢাকা",
    canonicalLocationIds: [
      "loc-bangladesh",
      "loc-dhaka-division",
      "loc-dhaka-district",
      "loc-dhaka-city",
      "loc-mirpur",
    ],
    publicAttributes: {
      itemType: "Camera",
      minimumRentalDays: 1,
      depositAmountMinor: 500000,
      availabilityNote: "Dates require confirmation",
    },
    normalizedTerms: [
      "demo",
      "rental",
      "rent item",
      "bhara item",
      "ভাড়ার জিনিস",
      "camera",
      "mirpur",
      "মিরপুর",
    ],
    sellerType: "BUSINESS",
    freshnessAt: FRESHNESS_AT,
    publishedAt: PUBLISHED_AT,
    imagePath: "/demo/rental-item.svg",
    testDataLabel: "Demonstration data",
  },
];
