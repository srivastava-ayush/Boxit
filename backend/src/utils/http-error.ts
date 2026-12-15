/**
 * Error that carries an HTTP status code. The global error handler turns
 * these into JSON responses and never leaks stack traces or driver errors.
 */
export class HttpError extends Error {
  readonly status: number;
  readonly details?: unknown;

  constructor(status: number, message: string, details?: unknown) {
    super(message);
    this.name = "HttpError";
    this.status = status;
    this.details = details;
  }
}
