export function taskDeadline(activity: { thoi_gian_bat_dau: Date; thoi_gian_ket_thuc: Date }, type: string | null) {
  const day = 86_400_000;
  const offset = 7 * 3_600_000;
  const logistics = type === 'logistics';
  const anchor = logistics ? activity.thoi_gian_bat_dau : activity.thoi_gian_ket_thuc;
  const localDay = Math.floor((anchor.getTime() + offset) / day);
  const dueDay = localDay + (logistics ? -2 : 1);
  const dueMinute = 23 * 60 + 59;
  // Include the entire displayed minute in Vietnam time.
  return new Date(dueDay * day - offset + (dueMinute + 1) * 60_000 - 1);
}
