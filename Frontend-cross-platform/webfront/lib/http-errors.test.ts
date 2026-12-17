import { describe, expect, it } from 'vitest';
import {
  CODE_SEND_QUOTA_MESSAGE,
  GENERIC_RATE_LIMIT_MESSAGE,
  rateLimitMessage,
} from './http-errors';

describe('429 messages', () => {
  it('shows the code-send quota message for the code quota', () => {
    expect(
      rateLimitMessage(429, {
        message: 'Trop de codes ont été envoyés. Réessayez plus tard.',
      }),
    ).toBe(CODE_SEND_QUOTA_MESSAGE);
  });

  it('uses a safe generic fallback for another 429', () => {
    expect(rateLimitMessage(429, { message: 'Route throttled' })).toBe(
      GENERIC_RATE_LIMIT_MESSAGE,
    );
  });

  it('does not treat non-429 responses as rate limits', () => {
    expect(rateLimitMessage(400, { message: 'Bad request' })).toBeNull();
  });
});
