const date = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit', year: 'numeric',
});

export function ScheduleDate({ value }: { value: string }) {
  const [day, month, year] = date.format(new Date(value)).split('/');
  return <time className="schedule-date" dateTime={value} aria-label={`Ngày ${day} tháng ${month} năm ${year}`}>
    <strong>{day}</strong><span>{month}/{year}</span>
  </time>;
}
