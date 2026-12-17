const DEFAULT_REGISTRATION_DRAFT_TTL_HOURS = 168;

export function registrationDraftExpiryCutoff(now = Date.now()) {
  const configuredHours = process.env.REGISTRATION_DRAFT_TTL_HOURS;
  const hours =
    configuredHours === undefined || configuredHours.trim() === ''
      ? DEFAULT_REGISTRATION_DRAFT_TTL_HOURS
      : Number(configuredHours);
  if (!Number.isSafeInteger(hours) || hours < 1 || hours > 24 * 365) {
    throw new Error(
      'REGISTRATION_DRAFT_TTL_HOURS must be an integer between 1 and 8760.',
    );
  }
  return new Date(now - hours * 60 * 60 * 1000);
}
