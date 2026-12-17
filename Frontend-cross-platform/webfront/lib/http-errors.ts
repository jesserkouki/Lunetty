export const CODE_SEND_QUOTA_MESSAGE =
  'Trop de codes ont été envoyés. Réessayez plus tard.';

export const GENERIC_RATE_LIMIT_MESSAGE =
  'Trop de demandes. Réessayez plus tard.';

export function rateLimitMessage(status: number, data: unknown): string | null {
  if (status !== 429) return null;

  const message =
    data && typeof data === 'object' && 'message' in data
      ? (data as { message?: unknown }).message
      : undefined;
  const raw = Array.isArray(message) ? message[0] : message;

  if (typeof raw === 'string' && raw.includes('Trop de codes ont été envoyés')) {
    return CODE_SEND_QUOTA_MESSAGE;
  }
  return GENERIC_RATE_LIMIT_MESSAGE;
}
