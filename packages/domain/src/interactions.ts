export const interactionRequestTypes = ["CONTACT", "VISIT", "INSPECTION", "RENTAL"] as const;
export type InteractionRequestType = (typeof interactionRequestTypes)[number];

export const interactionRequestStates = [
  "REQUESTED",
  "PROPOSED",
  "ACCEPTED",
  "DECLINED",
  "CANCELLED",
  "EXPIRED",
] as const;
export type InteractionRequestState = (typeof interactionRequestStates)[number];

export const requirementStates = ["DRAFT", "ACTIVE", "PAUSED", "CLOSED", "EXPIRED"] as const;
export type RequirementState = (typeof requirementStates)[number];
export type RequirementVisibility = "PRIVATE" | "MATCHING_SELLERS";

export class InteractionRuleError extends Error {
  constructor(readonly code: string) {
    super(code);
    this.name = "InteractionRuleError";
  }
}

const requestTransitions: Readonly<
  Record<InteractionRequestState, readonly InteractionRequestState[]>
> = {
  REQUESTED: ["PROPOSED", "ACCEPTED", "DECLINED", "CANCELLED", "EXPIRED"],
  PROPOSED: ["ACCEPTED", "DECLINED", "CANCELLED", "EXPIRED"],
  ACCEPTED: [],
  DECLINED: [],
  CANCELLED: [],
  EXPIRED: [],
};

const requirementTransitions: Readonly<Record<RequirementState, readonly RequirementState[]>> = {
  DRAFT: ["ACTIVE"],
  ACTIVE: ["PAUSED", "CLOSED", "EXPIRED"],
  PAUSED: ["ACTIVE", "CLOSED"],
  CLOSED: [],
  EXPIRED: [],
};

export function assertInteractionRequestTransition(
  from: InteractionRequestState,
  to: InteractionRequestState,
): void {
  if (!requestTransitions[from].includes(to)) {
    throw new InteractionRuleError("interaction.request_transition_denied");
  }
}

export function assertRequirementTransition(from: RequirementState, to: RequirementState): void {
  if (!requirementTransitions[from].includes(to)) {
    throw new InteractionRuleError("requirement.transition_denied");
  }
}

export function validateMessageBody(value: unknown, maximumLength = 2_000): string {
  if (typeof value !== "string") throw new InteractionRuleError("message.body_invalid");
  const body = value.trim();
  if (!body) throw new InteractionRuleError("message.body_empty");
  if (body.length > maximumLength) throw new InteractionRuleError("message.body_too_long");
  return body;
}

function optionalDate(value: unknown): Date | null {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string" && !(value instanceof Date)) {
    throw new InteractionRuleError("interaction.requested_time_invalid");
  }
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) {
    throw new InteractionRuleError("interaction.requested_time_invalid");
  }
  return date;
}

export function validateRequestedTime(
  startValue: unknown,
  endValue: unknown,
): { start: Date; end: Date } | null {
  const start = optionalDate(startValue);
  const end = optionalDate(endValue);
  if (!start && !end) return null;
  if (!start || !end || start >= end) {
    throw new InteractionRuleError("interaction.requested_time_invalid");
  }
  return { start, end };
}

export interface RequirementValidationInput {
  budgetMinimumMinor: bigint;
  budgetMaximumMinor: bigint;
  descriptionEn?: string | undefined;
  descriptionBn?: string | undefined;
  expiresAt: string | Date;
  visibility?: RequirementVisibility | undefined;
}

export interface ValidRequirementInput {
  budgetMinimumMinor: bigint;
  budgetMaximumMinor: bigint;
  descriptionEn: string;
  descriptionBn: string;
  expiresAt: Date;
  visibility: RequirementVisibility;
}

export function validateRequirement(
  input: RequirementValidationInput,
  now = new Date(),
): ValidRequirementInput {
  if (
    input.budgetMinimumMinor < 0n ||
    input.budgetMaximumMinor < 0n ||
    input.budgetMinimumMinor > input.budgetMaximumMinor
  ) {
    throw new InteractionRuleError("requirement.budget_invalid");
  }
  const descriptionEn = input.descriptionEn?.trim() ?? "";
  const descriptionBn = input.descriptionBn?.trim() ?? "";
  if (!descriptionEn && !descriptionBn) {
    throw new InteractionRuleError("requirement.description_required");
  }
  if (descriptionEn.length > 2_000 || descriptionBn.length > 2_000) {
    throw new InteractionRuleError("requirement.description_too_long");
  }
  const expiresAt = optionalDate(input.expiresAt);
  const maximum = new Date(now.getTime() + 90 * 24 * 60 * 60 * 1_000);
  if (!expiresAt || expiresAt <= now || expiresAt > maximum) {
    throw new InteractionRuleError("requirement.expiry_invalid");
  }
  if (input.visibility && !["PRIVATE", "MATCHING_SELLERS"].includes(input.visibility)) {
    throw new InteractionRuleError("requirement.visibility_invalid");
  }
  return {
    budgetMinimumMinor: input.budgetMinimumMinor,
    budgetMaximumMinor: input.budgetMaximumMinor,
    descriptionEn,
    descriptionBn,
    expiresAt,
    visibility: input.visibility ?? "PRIVATE",
  };
}

export function sellerPermittedRequestActions(state: InteractionRequestState): string[] {
  return state === "REQUESTED" ? ["ACCEPT", "PROPOSE", "DECLINE"] : [];
}

export function requesterPermittedRequestActions(state: InteractionRequestState): string[] {
  if (state === "REQUESTED") return ["CANCEL"];
  if (state === "PROPOSED") return ["ACCEPT", "DECLINE", "CANCEL"];
  return [];
}
