export type LogLevel = "debug" | "info" | "warn" | "error";

export type RequestContext = {
  requestId: string;
  correlationId: string;
  organizationId?: string;
  officeId?: string;
};

export function createRequestContext(seed?: Partial<RequestContext>): RequestContext {
  return {
    requestId: seed?.requestId ?? crypto.randomUUID(),
    correlationId: seed?.correlationId ?? crypto.randomUUID(),
    ...(seed?.organizationId ? { organizationId: seed.organizationId } : {}),
    ...(seed?.officeId ? { officeId: seed.officeId } : {})
  };
}

export function log(level: LogLevel, message: string, context: Record<string, unknown> = {}): void {
  const payload = {
    level,
    message,
    timestamp: new Date().toISOString(),
    ...context
  };
  const line = JSON.stringify(payload);
  if (level === "error") {
    console.error(line);
    return;
  }
  console.log(line);
}

export function healthSnapshot() {
  return {
    status: "ok" as const,
    timestamp: new Date().toISOString(),
    uptimeSeconds: Math.round(process.uptime())
  };
}
