import type { Locale, PublicAttributeValue } from "@kroybikroy/contracts";

const labels: Record<string, { en: string; bn: string }> = {
  propertyType: { en: "Property type", bn: "প্রপার্টির ধরন" },
  bedrooms: { en: "Bedrooms", bn: "বেডরুম" },
  bathrooms: { en: "Bathrooms", bn: "বাথরুম" },
  sizeSqft: { en: "Size (sq ft)", bn: "আয়তন (বর্গফুট)" },
  furnished: { en: "Furnished", bn: "সাজানো" },
  measurementValue: { en: "Land size", bn: "জমির পরিমাণ" },
  measurementUnit: { en: "Land unit", bn: "জমির একক" },
  roadWidthFt: { en: "Road width (ft)", bn: "রাস্তার প্রস্থ (ফুট)" },
  facing: { en: "Facing", bn: "মুখ" },
  authority: { en: "Area authority", bn: "এলাকা কর্তৃপক্ষ" },
  brand: { en: "Brand", bn: "ব্র্যান্ড" },
  model: { en: "Model", bn: "মডেল" },
  condition: { en: "Condition", bn: "অবস্থা" },
  warranty: { en: "Warranty", bn: "ওয়ারেন্টি" },
  boxAvailable: { en: "Box available", bn: "বক্স আছে" },
  repairHistory: { en: "Repair history", bn: "মেরামতের ইতিহাস" },
  make: { en: "Make", bn: "ব্র্যান্ড" },
  year: { en: "Year", bn: "সাল" },
  mileageKm: { en: "Mileage (km)", bn: "মাইলেজ (কিমি)" },
  fuel: { en: "Fuel", bn: "জ্বালানি" },
  transmission: { en: "Transmission", bn: "ট্রান্সমিশন" },
  accidentDeclaration: { en: "Accident declaration", bn: "দুর্ঘটনা ঘোষণা" },
  serviceType: { en: "Service type", bn: "সেবার ধরন" },
  serviceArea: { en: "Service area", bn: "সেবা এলাকা" },
  pricingBasis: { en: "Pricing basis", bn: "মূল্য নির্ধারণ" },
  employmentType: { en: "Employment type", bn: "চাকরির ধরন" },
  workMode: { en: "Work mode", bn: "কাজের ধরন" },
  compensationBasis: { en: "Compensation", bn: "পারিশ্রমিক" },
  noAdvanceFee: { en: "No advance fee", bn: "আগাম ফি নেই" },
  itemType: { en: "Item type", bn: "জিনিসের ধরন" },
  minimumRentalDays: { en: "Minimum rental days", bn: "ন্যূনতম ভাড়ার দিন" },
  depositAmountMinor: { en: "Deposit (minor units)", bn: "জামানত (ক্ষুদ্র একক)" },
  availabilityNote: { en: "Availability", bn: "প্রাপ্যতা" },
};

function display(value: PublicAttributeValue, locale: Locale): string {
  if (typeof value === "boolean")
    return value ? (locale === "bn" ? "হ্যাঁ" : "Yes") : locale === "bn" ? "না" : "No";
  return Array.isArray(value) ? value.join(", ") : String(value);
}

export function AttributeList({
  attributes,
  locale,
}: {
  attributes: Record<string, PublicAttributeValue>;
  locale: Locale;
}) {
  return (
    <dl className="attribute-list">
      {Object.entries(attributes).map(([key, value]) => (
        <div key={key}>
          <dt>{labels[key]?.[locale] ?? key}</dt>
          <dd>{display(value, locale)}</dd>
        </div>
      ))}
    </dl>
  );
}
