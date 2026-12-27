// The calendars, read only: the appointments of the PO, and the free, busy or away periods of other people. Nothing is kept.
// It uses the settings of the mails (`mail` in aiassistant.json). `folder`: <folder>/calendar.json, for the tests.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runOutlook } from '../mail/outlook.mjs';
import { addDays } from './time.mjs';

const SCRIPT = fileURLToPath(new URL('./outlook.ps1', import.meta.url));
export const STEP = 30;
const PER_DAY = (24 * 60) / STEP;
const CHUNK_DAYS = 28;

const midnight = (day) => { const [y, m, d] = day.split('-').map(Number); return new Date(y, m - 1, d); };

/** The days Outlook is asked from: a new one after a clock change, so that a digit always stands for the same hour. */
export function startsOf(days) {
  const starts = [];
  days.forEach((day, i) => {
    const last = starts.at(-1);
    if (!last || i - days.indexOf(last) >= CHUNK_DAYS || midnight(day).getTimezoneOffset() !== midnight(last).getTimezoneOffset()) starts.push(day);
  });
  return starts;
}

/** Map of "time of the start of a period (ms)" -> digit, from the answers of Outlook. A period it does not give is absent. */
function periodsOf(days, starts, parts) {
  const periods = new Map();
  starts.forEach((start, k) => {
    const until = starts[k + 1] ? days.indexOf(starts[k + 1]) : days.length;
    const count = (until - days.indexOf(start)) * PER_DAY;
    const [y, m, d] = start.split('-').map(Number);
    for (let i = 0; i < Math.min(count, (parts[k] ?? '').length); i += 1) periods.set(new Date(y, m - 1, d, 0, i * STEP).getTime(), parts[k][i]);
  });
  return periods;
}

function folderCalendar(folder) {
  const load = () => JSON.parse(readFileSync(join(folder, 'calendar.json'), 'utf8'));
  const minutes = (text) => Number(text.slice(0, 2)) * 60 + Number(text.slice(3));
  return {
    own: ({ from, to }) => ({ appointments: load().own.filter((a) => a.start.slice(0, 10) <= to && a.end.slice(0, 10) >= from) }),
    busy: ({ addresses, starts }) => ({
      people: addresses.map((address) => {
        const person = load().people[address];
        if (!person) return { address, error: 'unknown address', parts: [] };
        return { address, error: '', parts: starts.map((start) => {
          let text = '';
          for (let day = start, n = 0; n < 31; day = addDays(day, 1), n += 1) {
            for (let i = 0; i < PER_DAY; i += 1) text += String((person[day] ?? []).find(([a, b]) => i * STEP < minutes(b) && (i + 1) * STEP > minutes(a))?.[2] ?? 0);
          }
          return text;
        }) };
      }),
    }),
  };
}

/** { own({ from, to }), busy(addresses, days) }: busy gives a Map of address -> { error, periods }. */
export function openCalendar(mail, tmp) {
  const source = mail.transport === 'folder' ? folderCalendar(mail.folder)
    : { own: (input) => runOutlook(SCRIPT, 'own', input, tmp), busy: (input) => runOutlook(SCRIPT, 'busy', input, tmp) };
  return {
    own: (range) => source.own(range).appointments,
    busy(addresses, days) {
      // The day before and the day after: the working day of another time zone may begin or end there.
      const wide = [addDays(days[0], -1), ...days, addDays(days.at(-1), 1)];
      const starts = startsOf(wide);
      const { people } = source.busy({ addresses, starts, minutes: STEP });
      return new Map(people.map((p) => [p.address, { error: p.error, periods: periodsOf(wide, starts, p.parts) }]));
    },
  };
}
