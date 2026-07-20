import { Logger, type ArgumentsHost } from "@nestjs/common";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ApiExceptionFilter } from "./api-exception.filter.js";

describe("ApiExceptionFilter", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("does not log secrets embedded in unexpected exception messages", () => {
    const logger = vi.spyOn(Logger.prototype, "error").mockImplementation(() => undefined);
    const response = {
      status: vi.fn().mockReturnThis(),
      setHeader: vi.fn().mockReturnThis(),
      json: vi.fn().mockReturnThis(),
    };
    const host = {
      switchToHttp: () => ({
        getRequest: () => ({
          header: () => undefined,
          method: "POST",
          originalUrl: "/api/v1/auth",
        }),
        getResponse: () => response,
      }),
    } as unknown as ArgumentsHost;

    new ApiExceptionFilter().catch(
      new Error("otp=123456 sessionToken=raw-session privateDraft=full-payload"),
      host,
    );

    expect(logger).toHaveBeenCalledOnce();
    expect(JSON.stringify(logger.mock.calls)).not.toMatch(
      /123456|raw-session|full-payload|sessionToken|privateDraft/iu,
    );
  });
});
