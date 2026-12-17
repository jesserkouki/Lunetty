import { describe, expect, it, vi } from 'vitest';
import { runWithSubmissionGuard } from './submission-guard';

describe('submission guard', () => {
  it('blocks a double submission while the first action is in flight', async () => {
    const guard = { current: false };
    let resolveFirst!: () => void;
    const first = new Promise<void>((resolve) => {
      resolveFirst = resolve;
    });
    const action = vi.fn(() => first);

    const inFlight = runWithSubmissionGuard(guard, action);
    const duplicate = await runWithSubmissionGuard(guard, action);

    expect(duplicate).toBeUndefined();
    expect(action).toHaveBeenCalledTimes(1);
    resolveFirst();
    await inFlight;
  });
});
