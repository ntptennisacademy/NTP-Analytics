const knownMessages: Array<[RegExp, string]> = [
  [/invalid login credentials/i, 'The email or password is incorrect.'],
  [/email not confirmed/i, 'Please confirm your email before signing in.'],
  [/user already registered|already been registered|already exists/i, 'An account already exists for this email. Sign in instead.'],
  [/password.*(?:least|minimum).*8/i, 'Use at least 8 characters for your password.'],
  [/rate limit|too many requests|over_email_send_rate_limit/i, 'Too many attempts. Please wait and try again.'],
  [/failed to fetch|network.*(?:failed|error)|fetch.*failed/i, 'Could not connect. Check your internet connection and try again.'],
  [/free accounts can save one player/i, 'Free accounts can save 1 player profile. Upgrade to save more.'],
  [/free accounts can create one-set matches/i, 'Free accounts can create 1-set matches. Upgrade for other formats.'],
];

/** A message deliberately authored for display to an end user. */
export class PublicAppError extends Error {}

function messageFrom(error: unknown) {
  if (error instanceof Error) return error.message;
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    return typeof message === 'string' ? message : '';
  }
  return '';
}

/** Converts SDK/database failures into a small allowlist of safe user messages. */
export function safeUserError(error: unknown, fallback: string): string {
  if (error instanceof PublicAppError) return error.message;
  const message = messageFrom(error);
  for (const [pattern, replacement] of knownMessages) {
    if (pattern.test(message)) return replacement;
  }
  return fallback;
}
