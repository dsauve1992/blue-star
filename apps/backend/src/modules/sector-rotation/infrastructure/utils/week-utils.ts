export class WeekUtils {
  static getWeekKey(date: Date): string {
    const { isoYear, week } = WeekUtils.getIsoWeek(date);
    return `${isoYear}-W${week.toString().padStart(2, '0')}`;
  }

  static getWeekNumber(date: Date): number {
    return WeekUtils.getIsoWeek(date).week;
  }

  private static getIsoWeek(date: Date): { isoYear: number; week: number } {
    const d = new Date(
      Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()),
    );
    const dayNum = d.getUTCDay() || 7;
    d.setUTCDate(d.getUTCDate() + 4 - dayNum);
    const isoYear = d.getUTCFullYear();
    const yearStart = new Date(Date.UTC(isoYear, 0, 1));
    const week = Math.ceil(
      ((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7,
    );
    return { isoYear, week };
  }

  static getMondayOfWeek(date: Date): Date {
    const d = new Date(date);
    const dayOfWeek = d.getDay();
    const daysToMonday = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
    d.setDate(d.getDate() - daysToMonday);
    d.setHours(0, 0, 0, 0);
    return d;
  }

  static isMonday(date: Date): boolean {
    return date.getDay() === 1;
  }
}
