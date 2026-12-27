// Days, hours and time zones, with the tables of Node.
export const LOCAL_ZONE = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

export function addDays(day, n) {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function daysBetween(from, to) {
  const days = [];
  for (let day = from; day <= to; day = addDays(day, 1)) days.push(day);
  return days;
}

export const WEEK = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
export const weekDay = (day) => WEEK[new Date(`${day}T00:00:00Z`).getUTCDay()];

/** { day, time } of an instant (ms) in a time zone. */
export function inZone(ms, zone) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(ms).map((x) => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
}

/** The instant (ms) of a day and an hour in a time zone. */
export function instant(day, time, zone) {
  const wanted = Date.parse(`${day}T${time}:00Z`);
  let ms = wanted;
  for (let i = 0; i < 2; i += 1) {
    const seen = inZone(ms, zone);
    ms += wanted - Date.parse(`${seen.day}T${seen.time}:00Z`);
  }
  return ms;
}
