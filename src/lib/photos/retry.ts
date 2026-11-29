// How long to wait before each automatic retry. After the last one the photo
// shows "Tap to retry" instead.
export const RETRY_DELAYS_MS = [2000, 5000, 15000];

// attempt = how many tries have failed so far (1 after the first failure).
export function retryDelay(attempt: number): number | null {
  return attempt >= 1 && attempt <= RETRY_DELAYS_MS.length ? RETRY_DELAYS_MS[attempt - 1] : null;
}

// Failures worth retrying: no connection, timeouts, and server or gateway errors.
// Others (e.g. "you can't add photos here") won't fix themselves.
export function isRetryable(status: number): boolean {
  return status === 0 || status === 408 || status === 429 || status >= 500;
}
