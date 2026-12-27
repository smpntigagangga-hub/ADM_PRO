import type { KalenderEvent, MingguKalender, Semester } from '../types/domain';

function parseIsoDate(dateStr: string): Date {
  const parts = dateStr.split('-').map((p) => Number.parseInt(p, 10));
  const year = parts[0] ?? 2026;
  const month = (parts[1] ?? 1) - 1;
  const day = parts[2] ?? 1;
  return new Date(Date.UTC(year, month, day));
}

function formatIsoDate(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function addDays(date: Date, days: number): Date {
  const copy = new Date(date.getTime());
  copy.setUTCDate(copy.getUTCDate() + days);
  return copy;
}

export function isValidIsoDate(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = parseIsoDate(value);
  return formatIsoDate(d) === value;
}

/**
 * Menghasilkan daftar minggu_kalender otomatis untuk sebuah semester
 * (versi browser-safe tanpa node:crypto, ID stabil berbasis semester.id + urutan minggu).
 */
export function generateMingguKalenderForSemester(
  semester: Semester,
  events: readonly KalenderEvent[]
): MingguKalender[] {
  if (!isValidIsoDate(semester.tanggal_mulai) || !isValidIsoDate(semester.tanggal_selesai)) {
    return [];
  }

  const semStart = parseIsoDate(semester.tanggal_mulai);
  const semEnd = parseIsoDate(semester.tanggal_selesai);
  if (semEnd.getTime() < semStart.getTime()) return [];

  const nonEffectiveEvents = events.filter(
    (ev) => ev.semester_id === semester.id && !ev.is_efektif
  );

  const startDay = semStart.getUTCDay();
  const offsetToMonday = startDay === 0 ? -6 : 1 - startDay;
  let cursor = addDays(semStart, offsetToMonday);

  const monthWeekCounter = new Map<string, number>();
  const weeks: MingguKalender[] = [];
  let semesterWeekIndex = 1;

  while (cursor.getTime() <= semEnd.getTime() && semesterWeekIndex <= 32) {
    const weekStartRaw = cursor;
    const weekEndRaw = addDays(cursor, 6);

    const clippedStart = weekStartRaw.getTime() < semStart.getTime() ? semStart : weekStartRaw;
    const clippedEnd = weekEndRaw.getTime() > semEnd.getTime() ? semEnd : weekEndRaw;

    const schoolDays: Date[] = [];
    for (let i = 0; i < 5; i += 1) {
      const day = addDays(weekStartRaw, i);
      if (day.getTime() >= semStart.getTime() && day.getTime() <= semEnd.getTime()) {
        schoolDays.push(day);
      }
    }

    if (schoolDays.length > 0) {
      const monthCounts = new Map<string, number>();
      for (const day of schoolDays) {
        const key = `${day.getUTCFullYear()}-${day.getUTCMonth() + 1}`;
        monthCounts.set(key, (monthCounts.get(key) ?? 0) + 1);
      }
      let dominantKey = `${clippedStart.getUTCFullYear()}-${clippedStart.getUTCMonth() + 1}`;
      let maxCount = -1;
      for (const [k, count] of monthCounts.entries()) {
        if (count > maxCount) {
          maxCount = count;
          dominantKey = k;
        }
      }
      const [yearStr, monthStr] = dominantKey.split('-');
      const tahun = Number.parseInt(yearStr ?? '2026', 10);
      const bulan = Number.parseInt(monthStr ?? '1', 10);

      const weekInMonth = (monthWeekCounter.get(dominantKey) ?? 0) + 1;
      monthWeekCounter.set(dominantKey, weekInMonth);

      let nonEffectiveDayCount = 0;
      const reasonSet = new Set<string>();

      for (const day of schoolDays) {
        const dayMs = day.getTime();
        let dayBlocked = false;
        for (const ev of nonEffectiveEvents) {
          const evStart = parseIsoDate(ev.tanggal_mulai).getTime();
          const evEnd = parseIsoDate(ev.tanggal_selesai).getTime();
          if (dayMs >= evStart && dayMs <= evEnd) {
            dayBlocked = true;
            reasonSet.add(ev.judul);
          }
        }
        if (dayBlocked) {
          nonEffectiveDayCount += 1;
        }
      }

      const effectiveDays = Math.max(0, schoolDays.length - nonEffectiveDayCount);
      const isEffective = nonEffectiveDayCount < 3 && effectiveDays > 0;
      const reasons = Array.from(reasonSet);
      const shortHolidayCount = isEffective ? nonEffectiveDayCount : 0;

      const safeSemId = semester.id.replace(/[^a-zA-Z0-9_-]/g, '');
      weeks.push({
        id: `wk_${safeSemId}_${semesterWeekIndex}`,
        semester_id: semester.id,
        bulan,
        tahun,
        minggu_ke_bulan: weekInMonth,
        minggu_ke_semester: semesterWeekIndex,
        tanggal_mulai: formatIsoDate(clippedStart),
        tanggal_selesai: formatIsoDate(clippedEnd),
        hari_sekolah_efektif: effectiveDays,
        hari_libur_singkat: shortHolidayCount,
        is_efektif: isEffective,
        keterangan_tidak_efektif: reasons.length > 0 ? reasons.join(', ') : null,
      });

      semesterWeekIndex += 1;
    }

    cursor = addDays(cursor, 7);
  }

  return weeks;
}
