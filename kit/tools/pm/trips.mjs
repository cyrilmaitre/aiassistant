// The cards of the sites (time zone, working hours, public holidays) and of the trips of the PO. No calendar is copied there.
import { isIsoDate } from './vocab.mjs';

export const TRIP_STATES = ['proposed', 'confirmed', 'done', 'cancelled'];
const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const HOURS = /^((?:[01]\d|2[0-3]):[0-5]\d)-((?:[01]\d|2[0-3]):[0-5]\d)$/;
const HOLIDAY = /^(\d{4}-\d{2}-\d{2})(?:[ \t]+(.+))?$/;
export const MAX_DAYS = 31;

const listOf = (value) => (Array.isArray(value) ? value : []);
export const isZone = (zone) => { try { new Intl.DateTimeFormat('en', { timeZone: zone }); return true; } catch { return false; } };

/** The site card that a text names (the `site` of a person): its title, file name or alias. */
export function siteOf(cards, text) {
  const wanted = (typeof text === 'string' ? text : '').trim().toLowerCase();
  return cards.find((c) => c.kind === 'site' && wanted !== '' && [c.data.title, c.name, ...listOf(c.data.aliases)].some((n) => String(n).toLowerCase() === wanted)) ?? null;
}
export const peopleOf = (cards, site) => cards.filter((c) => c.kind === 'person' && siteOf(cards, c.data.site) === site);

/** { zone, from, to, days, holidays: Map(day -> name) } of a site card; without a card, the zone given and usual hours. */
export function placeOf(card, zone) {
  const hours = HOURS.exec(card?.data.hours ?? '') ?? [null, '09:00', '18:00'];
  const days = listOf(card?.data.days);
  const holidays = listOf(card?.data.holidays).map((h) => HOLIDAY.exec(h)).filter(Boolean).map((m) => [m[1], m[2] ?? '']);
  return { zone: card?.data.timezone ?? zone, from: hours[1], to: hours[2], days: days.length > 0 ? days : DAYS.slice(0, 5), holidays: new Map(holidays) };
}

/** The trips to come or in progress, the nearest first. */
export const nextTrips = (cards, today) => cards.filter((c) => c.kind === 'trip' && ['proposed', 'confirmed'].includes(c.data.status) && c.data.end >= today).sort((a, b) => String(a.data.start).localeCompare(String(b.data.start)));

export function checkSite(card, problems) {
  const { path, data } = card;
  const error = (key, text) => problems.error(path, card.lineOf[key] ?? 1, text);
  if (typeof data.timezone === 'string' && !isZone(data.timezone)) error('timezone', `unknown time zone (expected a name like Europe/Paris): ${data.timezone}`);
  if (typeof data.hours === 'string') { const m = HOURS.exec(data.hours); if (!m || m[1] >= m[2]) error('hours', `hours must be like 09:00-18:00: ${data.hours}`); }
  for (const d of listOf(data.days)) if (!DAYS.includes(d)) error('days', `a day is one of ${DAYS.join(', ')}: ${d}`);
  for (const h of listOf(data.holidays)) if (!isIsoDate(HOLIDAY.exec(h)?.[1] ?? '')) error('holidays', `a holiday is written "YYYY-MM-DD name": ${h}`);
}

export function checkTrip(card, problems) {
  const { path, data } = card;
  const error = (key, text) => problems.error(path, card.lineOf[key] ?? 1, text);
  if (!TRIP_STATES.includes(data.status)) error('status', `status must be one of ${TRIP_STATES.join(', ')}: ${data.status}`);
  const dates = ['start', 'end'].filter((key) => typeof data[key] === 'string');
  for (const key of dates) if (!isIsoDate(data[key])) error(key, `${key} must be a date YYYY-MM-DD: ${data[key]}`);
  if (dates.length < 2 || !dates.every((key) => isIsoDate(data[key]))) return;
  if (data.end < data.start) error('end', `the end (${data.end}) is before the start (${data.start})`);
  else if ((Date.parse(data.end) - Date.parse(data.start)) / 86400000 >= MAX_DAYS) error('end', `a trip lasts ${MAX_DAYS} days at most`);
}
