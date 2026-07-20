import { EFFECTIVE_AT } from "./seed-data.js";

type ReviewReasonOutcomeSeed = "NEEDS_REVISION" | "REJECTED" | "APPROVED";
type OperationalRoleSeed = "LISTING_REVIEWER" | "OPERATIONS_LEAD";

interface ReviewReasonSeed {
  id: string;
  code: string;
  version: 1;
  outcome: ReviewReasonOutcomeSeed;
  titleEn: string;
  titleBn: string;
  explanationEn: string;
  explanationBn: string;
  internalNoteRequired: boolean;
  active: true;
  effectiveAt: Date;
}

export const reviewReasonSeeds: ReviewReasonSeed[] = [
  {
    id: "review-reason-incomplete-required-facts-v1",
    code: "INCOMPLETE_REQUIRED_FACTS",
    version: 1,
    outcome: "NEEDS_REVISION",
    titleEn: "Required facts need completion",
    titleBn: "প্রয়োজনীয় তথ্য সম্পূর্ণ করুন",
    explanationEn:
      "Complete the required listing facts, then preview and submit the revised listing again.",
    explanationBn:
      "প্রয়োজনীয় লিস্টিং তথ্য সম্পূর্ণ করে প্রিভিউ দেখুন এবং সংশোধিত লিস্টিং আবার জমা দিন।",
    internalNoteRequired: false,
    active: true,
    effectiveAt: EFFECTIVE_AT,
  },
  {
    id: "review-reason-unclear-price-or-terms-v1",
    code: "UNCLEAR_PRICE_OR_TERMS",
    version: 1,
    outcome: "NEEDS_REVISION",
    titleEn: "Price or terms need clarification",
    titleBn: "মূল্য বা শর্ত পরিষ্কার করুন",
    explanationEn:
      "Clarify the price or applicable terms so public readers can understand the offer.",
    explanationBn: "মূল্য বা প্রযোজ্য শর্ত পরিষ্কার করুন, যাতে পাঠক প্রস্তাবটি বুঝতে পারেন।",
    internalNoteRequired: false,
    active: true,
    effectiveAt: EFFECTIVE_AT,
  },
  {
    id: "review-reason-location-information-mismatch-v1",
    code: "LOCATION_INFORMATION_MISMATCH",
    version: 1,
    outcome: "NEEDS_REVISION",
    titleEn: "Public location information needs correction",
    titleBn: "পাবলিক লোকেশনের তথ্য সংশোধন করুন",
    explanationEn:
      "Choose the public canonical location that matches the listing description before resubmitting.",
    explanationBn:
      "আবার জমা দেওয়ার আগে লিস্টিংয়ের বিবরণের সঙ্গে মিল থাকা পাবলিক লোকেশন নির্বাচন করুন।",
    internalNoteRequired: false,
    active: true,
    effectiveAt: EFFECTIVE_AT,
  },
  {
    id: "review-reason-category-information-mismatch-v1",
    code: "CATEGORY_INFORMATION_MISMATCH",
    version: 1,
    outcome: "NEEDS_REVISION",
    titleEn: "Category information needs correction",
    titleBn: "ক্যাটাগরির তথ্য সংশোধন করুন",
    explanationEn:
      "Revise the listing facts so they are consistent with the selected category before resubmitting.",
    explanationBn:
      "আবার জমা দেওয়ার আগে নির্বাচিত ক্যাটাগরির সঙ্গে সামঞ্জস্য রেখে লিস্টিংয়ের তথ্য সংশোধন করুন।",
    internalNoteRequired: false,
    active: true,
    effectiveAt: EFFECTIVE_AT,
  },
  {
    id: "review-reason-prohibited-content-v1",
    code: "PROHIBITED_CONTENT",
    version: 1,
    outcome: "REJECTED",
    titleEn: "Listing cannot be published under current content rules",
    titleBn: "বর্তমান কনটেন্ট নিয়মে লিস্টিংটি প্রকাশ করা যাবে না",
    explanationEn:
      "The submitted listing falls outside the content allowed for publication in this demonstration environment.",
    explanationBn:
      "জমা দেওয়া লিস্টিংটি এই ডেমোনস্ট্রেশন পরিবেশে প্রকাশযোগ্য কনটেন্টের আওতায় পড়ে না।",
    internalNoteRequired: true,
    active: true,
    effectiveAt: EFFECTIVE_AT,
  },
  {
    id: "review-reason-material-misrepresentation-v1",
    code: "MATERIAL_MISREPRESENTATION",
    version: 1,
    outcome: "REJECTED",
    titleEn: "Material listing information is inconsistent",
    titleBn: "লিস্টিংয়ের গুরুত্বপূর্ণ তথ্যে অসামঞ্জস্য রয়েছে",
    explanationEn:
      "The submitted information contains a material inconsistency and cannot be published in its current form.",
    explanationBn:
      "জমা দেওয়া তথ্যে গুরুত্বপূর্ণ অসামঞ্জস্য রয়েছে এবং বর্তমান অবস্থায় এটি প্রকাশ করা যাবে না।",
    internalNoteRequired: true,
    active: true,
    effectiveAt: EFFECTIVE_AT,
  },
  {
    id: "review-reason-unsupported-listing-v1",
    code: "UNSUPPORTED_LISTING",
    version: 1,
    outcome: "REJECTED",
    titleEn: "This listing is not supported in the current marketplace scope",
    titleBn: "বর্তমান মার্কেটপ্লেসের আওতায় এই লিস্টিং সমর্থিত নয়",
    explanationEn:
      "The submitted listing is outside the categories or listing types supported in this implementation slice.",
    explanationBn:
      "জমা দেওয়া লিস্টিংটি এই বাস্তবায়ন ধাপে সমর্থিত ক্যাটাগরি বা লিস্টিং ধরনের বাইরে।",
    internalNoteRequired: true,
    active: true,
    effectiveAt: EFFECTIVE_AT,
  },
  {
    id: "review-reason-duplicate-or-spam-v1",
    code: "DUPLICATE_OR_SPAM",
    version: 1,
    outcome: "REJECTED",
    titleEn: "Duplicate or spam-like submission",
    titleBn: "ডুপ্লিকেট বা স্প্যাম-সদৃশ জমা",
    explanationEn:
      "The submitted listing duplicates existing submission content or matches the current spam rules.",
    explanationBn:
      "জমা দেওয়া লিস্টিংটি বিদ্যমান জমার অনুরূপ অথবা বর্তমান স্প্যাম নিয়মের সঙ্গে মিলে যায়।",
    internalNoteRequired: true,
    active: true,
    effectiveAt: EFFECTIVE_AT,
  },
  {
    id: "review-reason-checklist-completed-v1",
    code: "REVIEW_CHECKLIST_COMPLETED",
    version: 1,
    outcome: "APPROVED",
    titleEn: "Publication review checklist completed",
    titleBn: "প্রকাশনা পর্যালোচনা যাচাইতালিকা সম্পন্ন",
    explanationEn:
      "The listing passed the defined publication review checklist and is being prepared for public display.",
    explanationBn:
      "লিস্টিংটি নির্ধারিত প্রকাশনা পর্যালোচনা যাচাইতালিকা সম্পন্ন করেছে এবং পাবলিক প্রদর্শনের জন্য প্রস্তুত হচ্ছে।",
    internalNoteRequired: false,
    active: true,
    effectiveAt: EFFECTIVE_AT,
  },
];

export const operationalAccountSeeds: {
  id: string;
  displayName: string;
  preferredLocale: "EN" | "BN";
  accountPath: "INDIVIDUAL" | "INDIVIDUAL_SELLER";
  onboardingCompletedAt: Date;
  syntheticPhoneE164: string;
  phoneIdentityId: string;
  role: OperationalRoleSeed;
}[] = [
  {
    id: "demo-account-listing-reviewer",
    displayName: "Demonstration listing reviewer",
    preferredLocale: "EN",
    accountPath: "INDIVIDUAL_SELLER",
    onboardingCompletedAt: EFFECTIVE_AT,
    syntheticPhoneE164: "+8801700000301",
    phoneIdentityId: "demo-phone-listing-reviewer",
    role: "LISTING_REVIEWER",
  },
  {
    id: "demo-account-operations-lead",
    displayName: "Demonstration operations lead",
    preferredLocale: "BN",
    accountPath: "INDIVIDUAL",
    onboardingCompletedAt: EFFECTIVE_AT,
    syntheticPhoneE164: "+8801700000302",
    phoneIdentityId: "demo-phone-operations-lead",
    role: "OPERATIONS_LEAD",
  },
];

export const operationalRoleAssignmentSeeds = operationalAccountSeeds.map((account) => ({
  id: `demo-operational-role-${account.role.toLocaleLowerCase("en").replaceAll("_", "-")}`,
  userId: account.id,
  role: account.role,
  status: "ACTIVE" as const,
  assignedAt: EFFECTIVE_AT,
}));
