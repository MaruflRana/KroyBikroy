import { describe, expect, it } from "vitest";

import { reviewQueueSelect } from "./review-dto.mapper.js";

describe("review queue projection", () => {
  it("does not load restricted decision or internal-note data for queue rows", () => {
    expect(reviewQueueSelect).not.toHaveProperty("decision");
    expect(JSON.stringify(reviewQueueSelect)).not.toMatch(/decision|internalNote|reason/iu);
  });
});
