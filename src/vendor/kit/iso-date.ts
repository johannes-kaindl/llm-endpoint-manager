// vendored from code-kit@0.148.1, src/ts/pure/iso-date.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/** Calendar days as `YYYY-MM-DD` text: read, check, calculate. No `Date`, no time zone, no clock.
 *
 *  A day is not an instant. `new Date("2026-02-31")` rolls over to March, `new Date(y, m, d)` reads a two-digit year as 19xx, and arithmetic on local
 *  `Date`s can lose a day at a clock change. **Today** is a question for the local clock and belongs to `local-stamp` (`localDate(new Date())`);
 *  what comes out of it can be calculated with here.
 *
 *  Origin: finance-ledger `src/core/dates.ts` (the integer arithmetic, `d.m.yy`), health-vitals `src/core/rollup.ts` (ISO week, months clamped to the
 *  month end) and `src/core/sleep-session.ts`, kuro-gamification `src/utils/dateUtils.ts`. Welle 47, 2026-12-13.
 *
 *  Reading functions return `null` (or `false`) for what is not a day of the calendar; calculating functions throw a `RangeError` for it, and for a
 *  result outside the years 0000 to 9999. Proleptic Gregorian. */

/** A day as `YYYY-MM-DD`; sorts as text in calendar order. */
export type IsoDay = string;

export interface DayParts {
  year: number;
  month: number;
  day: number;
}

const ISO_DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_FIRST = /^(\d{1,2})\.(\d{1,2})\.(\d{2}|\d{4})$/;

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/** Days of the month, `month` 1 to 12. */
export function daysInMonth(year: number, month: number): number {
  if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) throw new RangeError(`no month: ${year}-${month}`);
  if (month === 2) return isLeapYear(year) ? 29 : 28;
  return month === 4 || month === 6 || month === 9 || month === 11 ? 30 : 31;
}

function exists(year: number, month: number, day: number): boolean {
  return month >= 1 && month <= 12 && day >= 1 && day <= daysInMonth(year, month);
}

/** The parts of a `YYYY-MM-DD` text, `null` unless it is exactly that form and the day exists. */
export function parseIsoDay(text: string): DayParts | null {
  const m = ISO_DAY.exec(text);
  if (!m) return null;
  const parts = { year: Number(m[1]), month: Number(m[2]), day: Number(m[3]) };
  return exists(parts.year, parts.month, parts.day) ? parts : null;
}

export function isCalendarDay(text: string): boolean {
  return parseIsoDay(text) !== null;
}

function format(year: number, month: number, day: number): IsoDay {
  if (year < 0 || year > 9999) throw new RangeError(`year outside 0000 to 9999: ${year}`);
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** `d.m.yy` or `d.m.yyyy` (as on a German statement) as `YYYY-MM-DD`; a two-digit year is `20yy`. `null` if it is not a day. Outer spaces are ignored. */
export function parseDayFirst(text: string): IsoDay | null {
  const m = DAY_FIRST.exec(text.trim());
  if (!m) return null;
  const [day, month] = [Number(m[1]), Number(m[2])];
  const year = (m[3] ?? "").length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
  return exists(year, month, day) ? format(year, month, day) : null;
}

function read(day: IsoDay): DayParts {
  const parts = parseIsoDay(day);
  if (!parts) throw new RangeError(`no calendar day: ${JSON.stringify(day)}`);
  return parts;
}

// Howard Hinnant's "days from civil" and its inverse: integers only. Day 0 is 1970-01-01.
function dayNumber(parts: DayParts): number {
  const y = parts.month <= 2 ? parts.year - 1 : parts.year;
  const era = Math.floor(y / 400);
  const yoe = y - era * 400;
  const doy = Math.floor((153 * ((parts.month + 9) % 12) + 2) / 5) + parts.day - 1;
  return era * 146097 + yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy - 719468;
}

function fromDayNumber(n: number): DayParts {
  const z = n + 719468;
  const era = Math.floor(z / 146097);
  const doe = z - era * 146097;
  const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365);
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const day = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const month = mp < 10 ? mp + 3 : mp - 9;
  return { year: yoe + era * 400 + (month <= 2 ? 1 : 0), month, day };
}

function whole(n: number): void {
  if (!Number.isInteger(n)) throw new RangeError(`not a whole number: ${n}`);
}

/** `day` plus `days` (negative goes back). */
export function addDays(day: IsoDay, days: number): IsoDay {
  whole(days);
  const p = fromDayNumber(dayNumber(read(day)) + days);
  return format(p.year, p.month, p.day);
}

/** Days from `from` to `to`; negative when `to` is earlier. */
export function daysBetween(from: IsoDay, to: IsoDay): number {
  return dayNumber(read(to)) - dayNumber(read(from));
}

/** `day` plus `months`; a day the target month does not have becomes its last one (31 January + 1 = 28 or 29 February). */
export function addMonths(day: IsoDay, months: number): IsoDay {
  whole(months);
  const p = read(day);
  const total = p.year * 12 + (p.month - 1) + months;
  const year = Math.floor(total / 12);
  const month = total - year * 12 + 1;
  return format(year, month, Math.min(p.day, daysInMonth(year, month)));
}

/** The last day of a month, `month` 1 to 12. */
export function endOfMonth(year: number, month: number): IsoDay {
  return format(year, month, daysInMonth(year, month));
}

/** `YYYY-MM` of a day. */
export function monthKey(day: IsoDay): string {
  read(day);
  return day.slice(0, 7);
}

/** `YYYY-Qn` of a day. */
export function quarterKey(day: IsoDay): string {
  const p = read(day);
  return `${day.slice(0, 4)}-Q${Math.floor((p.month - 1) / 3) + 1}`;
}

/** ISO 8601 week `YYYY-Www`: weeks start on Monday, the year is the one of the week's Thursday. */
export function isoWeekKey(day: IsoDay): string {
  const n = dayNumber(read(day));
  // Day 0 was a Thursday, so (n + 3) mod 7 is 0 on a Monday.
  const thursday = n - ((((n + 3) % 7) + 7) % 7) + 3;
  const { year } = fromDayNumber(thursday);
  const week = Math.floor((thursday - dayNumber({ year, month: 1, day: 1 })) / 7) + 1;
  return `${format(year, 1, 1).slice(0, 4)}-W${String(week).padStart(2, "0")}`;
}
