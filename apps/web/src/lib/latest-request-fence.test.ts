import { describe, expect, it } from "vitest";

import { createLatestRequestFence } from "./latest-request-fence";

describe("latest request fence", () => {
  it("prevents an older seller-status response from replacing a newer response", () => {
    const fence = createLatestRequestFence();
    const older = fence.begin();
    const newer = fence.begin();

    expect(fence.isCurrent(newer)).toBe(true);
    expect(fence.isCurrent(older)).toBe(false);
    fence.invalidate();
    expect(fence.isCurrent(newer)).toBe(false);
  });
});
