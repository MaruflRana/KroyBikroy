import { categorySeeds, EFFECTIVE_AT } from "./seed-data.js";

type InteractionRequestTypeSeed = "CONTACT" | "VISIT" | "INSPECTION" | "RENTAL";

const policyByCategory: Record<
  string,
  { allowed: InteractionRequestTypeSeed[]; requestedTime: InteractionRequestTypeSeed[] }
> = {
  "cat-property-rent": { allowed: ["CONTACT", "VISIT"], requestedTime: ["VISIT"] },
  "cat-property-sale": { allowed: ["CONTACT", "VISIT"], requestedTime: ["VISIT"] },
  "cat-land-plot": { allowed: ["CONTACT", "VISIT"], requestedTime: ["VISIT"] },
  "cat-mobile-electronics": {
    allowed: ["CONTACT", "INSPECTION"],
    requestedTime: ["INSPECTION"],
  },
  "cat-vehicle": { allowed: ["CONTACT", "INSPECTION"], requestedTime: ["INSPECTION"] },
  "cat-service": { allowed: ["CONTACT"], requestedTime: [] },
  "cat-job": { allowed: ["CONTACT"], requestedTime: [] },
  "cat-rental-item": { allowed: ["CONTACT", "RENTAL"], requestedTime: ["RENTAL"] },
};

export const interactionPolicySeeds = categorySeeds.flatMap((category) => {
  const policy = policyByCategory[category.id];
  if (!policy) throw new Error(`Missing interaction policy for ${category.id}.`);
  return [
    {
      id: `interaction-policy-${category.versionId}`,
      categoryId: category.id,
      categoryVersionId: category.versionId,
      policyVersion: 1,
      allowedRequestTypes: policy.allowed,
      requestedTimeTypes: policy.requestedTime,
      active: true,
      effectiveAt: EFFECTIVE_AT,
    },
    {
      id: `interaction-policy-${category.versionId}-governed-v2`,
      categoryId: category.id,
      categoryVersionId: `${category.versionId}-governed-v2`,
      policyVersion: 1,
      allowedRequestTypes: policy.allowed,
      requestedTimeTypes: policy.requestedTime,
      active: true,
      effectiveAt: EFFECTIVE_AT,
    },
  ];
});

export const interactionAccountSeeds = [
  {
    id: "demo-account-individual",
    displayName: "Demonstration individual",
    preferredLocale: "EN" as const,
    accountPath: "INDIVIDUAL" as const,
    onboardingCompletedAt: EFFECTIVE_AT,
    phoneIdentityId: "demo-phone-individual",
    syntheticPhoneE164: "+8801700000201",
  },
  {
    id: "demo-account-seller",
    displayName: "Demonstration seller",
    preferredLocale: "EN" as const,
    accountPath: "INDIVIDUAL_SELLER" as const,
    onboardingCompletedAt: EFFECTIVE_AT,
    phoneIdentityId: "demo-phone-seller",
    syntheticPhoneE164: "+8801700000202",
  },
  {
    id: "demo-account-professional",
    displayName: "Demonstration professional member",
    preferredLocale: "BN" as const,
    accountPath: "PROFESSIONAL" as const,
    onboardingCompletedAt: EFFECTIVE_AT,
    phoneIdentityId: "demo-phone-professional",
    syntheticPhoneE164: "+8801700000203",
  },
] as const;

export const seededListingOwnerAssignments = [
  {
    listingId: "lst-demo-property-rent-uttara",
    ownerUserId: "demo-account-seller",
    ownerOrganizationId: null,
    createdByUserId: "demo-account-seller",
  },
  {
    listingId: "lst-demo-property-sale-gulshan",
    ownerUserId: null,
    ownerOrganizationId: "demo-organization-market",
    createdByUserId: "demo-account-professional",
  },
  {
    listingId: "lst-demo-land-purbachal",
    ownerUserId: null,
    ownerOrganizationId: "demo-organization-market",
    createdByUserId: "demo-account-professional",
  },
  {
    listingId: "lst-demo-mobile-mirpur",
    ownerUserId: "demo-account-seller",
    ownerOrganizationId: null,
    createdByUserId: "demo-account-seller",
  },
  {
    listingId: "lst-demo-vehicle-dhanmondi",
    ownerUserId: null,
    ownerOrganizationId: "demo-organization-market",
    createdByUserId: "demo-account-professional",
  },
  {
    listingId: "lst-demo-service-agrabad",
    ownerUserId: "demo-account-seller",
    ownerOrganizationId: null,
    createdByUserId: "demo-account-seller",
  },
  {
    listingId: "lst-demo-job-gulshan",
    ownerUserId: "demo-account-seller",
    ownerOrganizationId: null,
    createdByUserId: "demo-account-seller",
  },
  {
    listingId: "lst-demo-rental-camera-mirpur",
    ownerUserId: null,
    ownerOrganizationId: "demo-organization-market",
    createdByUserId: "demo-account-professional",
  },
] as const;

export function seededOwnerFor(listingId: string) {
  return seededListingOwnerAssignments.find((assignment) => assignment.listingId === listingId);
}
