export class IntegrationProviderError extends Error {
  readonly provider: string;
  readonly operation: string;
  readonly statusCode: number | undefined;
  readonly details: Record<string, unknown> | undefined;

  constructor(input: {
    provider: string;
    operation: string;
    message: string;
    statusCode?: number;
    details?: Record<string, unknown>;
    cause?: unknown;
  }) {
    super(input.message, input.cause ? { cause: input.cause } : undefined);
    this.name = "IntegrationProviderError";
    this.provider = input.provider;
    this.operation = input.operation;
    this.statusCode = input.statusCode;
    this.details = input.details;
  }
}
