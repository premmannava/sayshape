/**
 * Which currency an amount is in. format=money is US dollars; format=EUR is
 * money in euros, and so on for each code here. A spec that shows only one
 * other currency's sign (€ in its titles or its data, and no $) means that
 * one, so its format=money and money(n) read as it: a euro amount never comes
 * out as dollars because the model wrote the usual word.
 */
import type { PropReader } from "./component";

export const CURRENCIES = [
  "USD", "EUR", "GBP", "INR", "JPY", "CNY", "KRW", "AUD", "CAD", "NZD", "CHF", "SEK", "NOK", "DKK", "PLN", "CZK", "HUF", "RON", "TRY",
  "ILS", "AED", "SAR", "QAR", "EGP", "ZAR", "NGN", "KES", "GHS", "BRL", "MXN", "ARS", "CLP", "COP", "PEN", "SGD", "HKD", "TWD", "THB",
  "IDR", "MYR", "PHP", "VND", "PKR", "BDT", "LKR", "NPR", "UAH", "RUB",
] as const;
export type CurrencyCode = (typeof CURRENCIES)[number];

const CODES: ReadonlySet<string> = new Set(CURRENCIES);
export const isCurrency = (s: string): s is CurrencyCode => CODES.has(s);

/** Whether a format shows money: money, or a currency's code. */
export const isMoney = (format: string): boolean => format === "money" || isCurrency(format);
/** The currency a money format is in. */
export const currencyOf = (format: string): CurrencyCode => (isCurrency(format) ? format : "USD");
/** Intl's options for a format's currency: none for a format that isn't money. */
export const currencyOptions = (format: string): Intl.NumberFormatOptions => (isMoney(format) ? { style: "currency", currency: currencyOf(format) } : {});

/** A format= prop: one of the element's own formats, or a currency's code in either case. */
export function readFormat<T extends string>(p: PropReader, values: readonly T[], fallback: T): T | CurrencyCode {
  const code = p.str("format", "").trim().toUpperCase();
  return isCurrency(code) ? code : p.oneOf("format", values, fallback);
}

/** The signs and codes that name a currency in words or amounts. Written as escapes so the packed engine stays ASCII. */
const MARKS: ReadonlyArray<[RegExp, CurrencyCode]> = [
  [/\$|\bUSD\b/, "USD"],
  [/\u20AC|\bEUR\b/, "EUR"],
  [/\u00A3|\bGBP\b/, "GBP"],
  [/\u20B9|\bINR\b|\bRs\.?\s?\d/, "INR"],
  [/\u20A9|\bKRW\b/, "KRW"],
];
const YUAN = /\b(?:CNY|RMB|yuan)\b/i;

/** The one currency a text names, or undefined when it names none or more than one. */
export function currencyIn(text: string): CurrencyCode | undefined {
  const found = MARKS.filter(([mark]) => mark.test(text)).map(([, code]) => code);
  // The yen and the yuan share a sign.
  if (YUAN.test(text)) found.push("CNY");
  else if (/\u00A5|\bJPY\b/.test(text)) found.push("JPY");
  return found.length === 1 ? found[0] : undefined;
}
