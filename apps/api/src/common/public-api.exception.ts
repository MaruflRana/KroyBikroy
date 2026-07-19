import { HttpException, type HttpStatus } from "@nestjs/common";

export interface PublicApiErrorDefinition {
  code: string;
  messageKey: string;
  fieldErrors?: { fieldId: string; code: string; messageKey: string }[];
  retryable?: boolean;
  currentVersion?: number;
}

export class PublicApiException extends HttpException {
  constructor(status: HttpStatus, definition: PublicApiErrorDefinition) {
    super(definition, status);
  }
}
