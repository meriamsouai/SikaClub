export function formatPoints(value: number, locale: "fr" = "fr"): string {
  return new Intl.NumberFormat(locale).format(value);
}

export function formatTnd(value: number, locale: "fr" = "fr"): string {
  return `${new Intl.NumberFormat(locale).format(value)} TND`;
}
