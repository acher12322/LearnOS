const statuses = {
  BAD_REQUEST: 400,
  VALIDATION_ERROR: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  PLAN_LOCKED: 409,
  AI_NOT_CONFIGURED: 501,
  WEBHOOK_FAILED: 502,
} as const;

export class RequestError extends Error {
  constructor(readonly code: keyof typeof statuses, message: string) {
    super(message);
  }

  get status() {
    return statuses[this.code];
  }
}
