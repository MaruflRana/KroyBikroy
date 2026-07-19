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

@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(ApiExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const request = http.getRequest<Request>();
    const response = http.getResponse<Response>();
    const status =
      exception instanceof HttpException ? exception.getStatus() : HttpStatus.INTERNAL_SERVER_ERROR;
    if (status >= 500) {
      const errorName = exception instanceof Error ? exception.name : "UnknownError";
      const errorMessage =
        exception instanceof Error ? exception.message : "Unhandled non-error value";
      this.logger.error(`${errorName}: ${errorMessage}`);
    }
    const source = exception instanceof HttpException ? exception.getResponse() : null;
    const definition: PublicApiErrorDefinition = isPublicDefinition(source)
      ? source
      : {
          code: status === 404 ? "route.not_found" : "request.failed",
          messageKey: status === 404 ? "errors.route.notFound" : "errors.request.failed",
          retryable: status >= 500,
        };
    const incomingRequestId = request.header("x-request-id");
    const requestIdCandidate = incomingRequestId?.slice(0, 128);
    const requestId = requestIdCandidate ?? randomUUID();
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
