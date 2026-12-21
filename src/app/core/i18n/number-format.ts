/** Formats de nombres par langue, créés une fois (TypeScript pur, sans Angular). */
const cache = new Map<string, Intl.NumberFormat>();

/** `Intl.NumberFormat` pour la langue du site : virgule décimale en fr et it. */
export function numberFormat(
  locale: string,
  options: Intl.NumberFormatOptions = {},
): Intl.NumberFormat {
  const key = `${locale}|${JSON.stringify(options)}`;
  let format = cache.get(key);
  if (!format) {
    format = new Intl.NumberFormat(locale, options);
    cache.set(key, format);
  }
  return format;
}
