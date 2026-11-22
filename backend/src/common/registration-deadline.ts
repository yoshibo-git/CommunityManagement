export function beforeRegistrationDeadline(startAt: Date, now = Date.now()) {
  const day = 86400000;
  const offset = 7 * 3600000;
  return now < (Math.floor((startAt.getTime() + offset) / day) - 1) * day - offset;
}
