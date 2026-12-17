export type SubmissionGuard = { current: boolean };

export async function runWithSubmissionGuard<T>(
  guard: SubmissionGuard,
  action: () => Promise<T>,
): Promise<T | undefined> {
  if (guard.current) return undefined;

  guard.current = true;
  try {
    return await action();
  } finally {
    guard.current = false;
  }
}
