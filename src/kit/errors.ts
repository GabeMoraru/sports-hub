/* Reading errors from services (Firebase and its test stand-in carry a string `code`, e.g. 'permission-denied'). */

/** the code an error carries, '' when it has none */
export const errorCode = (error: unknown): string => {
  const code = (error as {code?: unknown} | null | undefined)?.code;
  return typeof code === 'string' ? code : '';
};

// Firestore with no connection or a slow one, and Firebase Auth's network failure
const CONNECTION_ERROR_CODES = ['unavailable', 'deadline-exceeded', 'auth/network-request-failed'];
/** the connection failed, not the request: the same call may work later */
export const isConnectionError = (error: unknown): boolean => CONNECTION_ERROR_CODES.includes(errorCode(error));

/** For background work no screen waits on: a connection failure is retried later anyway; anything else is a bug or a
    refusal worth seeing in the console. */
export function reportUnlessConnectionError(whatFailed: string, error: unknown) {
  if (!isConnectionError(error)) console.error(whatFailed, error);
}
