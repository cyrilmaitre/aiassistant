// Who is free when: the working hours and holidays of each person's site, crossed with the free or busy periods of Outlook.
import { STEP } from './calendar.mjs';
import { inZone, instant, weekDay } from './time.mjs';

const MS = STEP * 60000;
/** Free, or working elsewhere. A tentative meeting counts as busy. */
const FREE = ['0', '4'];

/** The periods (ms) of a working day at a place. */
function workingPeriods(day, place) {
  const [start, end] = [instant(day, place.from, place.zone), instant(day, place.to, place.zone)];
  const periods = [];
  for (let ms = Math.ceil(start / MS) * MS; ms + MS <= end; ms += MS) periods.push(ms);
  return periods;
}

function join(periods, minutes) {
  const slots = [];
  for (const ms of periods) {
    const last = slots.at(-1);
    if (last && last.end === ms) last.end = ms + MS; else slots.push({ start: ms, end: ms + MS });
  }
  return slots.filter((s) => s.end - s.start >= minutes * 60000);
}

/**
 * One day for one person: { state, slots }. States: `off` (not a working day), `holiday` (with its name), `unknown`
 * (Outlook gave nothing), `away` (out of office all day, without a reason), `open`.
 */
export function dayOf(person, day, minutes) {
  const { place, busy } = person;
  if (place.holidays.has(day)) return { state: 'holiday', name: place.holidays.get(day), free: [], slots: [] };
  if (!place.days.includes(weekDay(day))) return { state: 'off', free: [], slots: [] };
  const periods = workingPeriods(day, place);
  const digits = periods.map((ms) => busy?.periods.get(ms));
  if (!busy || busy.error || digits.includes(undefined)) return { state: 'unknown', free: [], slots: [] };
  if (digits.every((d) => d === '3')) return { state: 'away', free: [], slots: [] };
  const free = periods.filter((_, i) => FREE.includes(digits[i]));
  return { state: 'open', free, slots: join(free, minutes) };
}

/** The slots where everybody is free; null when the calendar of somebody is unknown that day. */
export function commonSlots(days, minutes) {
  if (days.some((d) => d.state === 'unknown')) return null;
  const [first, ...others] = days.map((d) => d.free);
  return join((first ?? []).filter((ms) => others.every((list) => list.includes(ms))), minutes);
}

export function slotText({ start, end }, zone) {
  return `${inZone(start, zone).time}-${inZone(end, zone).time}`;
}
