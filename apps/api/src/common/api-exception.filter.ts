import {
  Catch,
  HttpException,
  HttpStatus,
  Logger,
  type ArgumentsHost,
  type ExceptionFilter,
} from "@nestjs/common";
import type { Request, Response } from "express";
import { randomUUID } from "node:crypto";

import type { ApiErrorEnvelope } from "@kroybikroy/contracts";

import type { PublicApiErrorDefinition } from "./public-api.exception.js";

function isPublicDefinition(value: unknown): value is PublicApiErrorDefinition {
  return (
    typeof value === "object" &&
    value !== null &&
    "code" in value &&
    typeof value.code === "string" &&
    "messageKey" in value &&
    typeof value.messageKey === "string"
  );
}

function safeRequestId(value: string | undefined): string {
  return value && /^[A-Za-z0-9._:-]{1,128}$/u.test(value) ? value : randomUUID();
}

function safeStackFrames(error: Error): string | undefined {
  const frames = (error.stack ?? "")
    .split(/\r?\n/u)
    .slice(1)
    .filter((line) => /^\s*at\s/u.test(line))
    .slice(0, 20)
    .join("\n");
  return frames || undefined;
}

@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(ApiExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const request = http.getRequest<Request>();
    const response = http.getResponse<Response>();
    const requestId = safeRequestId(request.header("x-request-id"));
    const status =
      exception instanceof HttpException ? exception.getStatus() : HttpStatus.INTERNAL_SERVER_ERROR;
    if (status >= 500) {
      const error = exception instanceof Error ? exception : new Error("UnknownError");
      this.logger.error(`Unexpected ${error.name}; requestId=${requestId}`, safeStackFrames(error));
    }
    const source = exception instanceof HttpException ? exception.getResponse() : null;
    const definition: PublicApiErrorDefinition = isPublicDefinition(source)
      ? source
      : {
          code: status === 404 ? "route.not_found" : "request.failed",
          messageKey: status === 404 ? "errors.route.notFound" : "errors.request.failed",
          retryable: status >= 500,
        };
    const body: ApiErrorEnvelope = {
      error: {
        code: definition.code,
        messageKey: definition.messageKey,
        requestId,
        fieldErrors: definition.fieldErrors ?? [],
        retryable: definition.retryable ?? false,
        ...(definition.currentVersion === undefined
          ? {}
          : { currentVersion: definition.currentVersion }),
      },
    };

    response.status(status).setHeader("x-request-id", requestId).json(body);
  }
}
