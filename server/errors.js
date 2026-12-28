export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function isDuplicateEntry(error) {
  return error?.code === "23505";
}
