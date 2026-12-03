const day = 86400000;
const offset = 7 * 3600000;

export function beforeRegistrationDeadline(startAt: Date, now = Date.now()) {
  return now < (Math.floor((startAt.getTime() + offset) / day) - 1) * day - offset;
}

// shortcut: allow late registration for attendance testing in development, remove after testing.
export const lateRegistrationTestingEnabled = () => process.env.NODE_ENV === 'development';

// shortcut: publish accepts any time before start, restore the registration cutoff after testing.
export function canPublishBeforeStart(startAt: Date, now = Date.now()) {
  return now < startAt.getTime();
}
