const numberFmt = new Intl.NumberFormat('es');

/** 1234 → «1234», 12345 → «12.345» (convención del español). */
export function formatNumber(n: number): string {
  return numberFmt.format(Math.round(n));
}

/** «+25 XP» */
export function formatXpGain(n: number): string {
  return `+${formatNumber(n)} XP`;
}

export function plural(n: number, one: string, many: string): string {
  return `${formatNumber(n)} ${n === 1 ? one : many}`;
}
