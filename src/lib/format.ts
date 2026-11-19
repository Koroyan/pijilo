import { site } from "@/config/site";

/**
 * Replaces {key} tokens in a translated string.
 * {count|item|items} picks a plural form by the number in `count`: two forms follow English
 * (one / other), three follow Russian (1 товар / 2 товара / 5 товаров). Georgian needs none.
 */
export function fill(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)((?:\|[^|}]+)*)\}/g, (_, key: string, forms: string) => {
    const value = values[key];
    if (value === undefined) return `{${key}${forms}}`;
    return forms ? plural(value, forms.slice(1).split("|")) : String(value);
  });
}

function plural(value: string | number, forms: string[]) {
  const n = Number(String(value).replace(/\D/g, ""));
  if (!Number.isFinite(n) || forms.length < 2) return forms[forms.length - 1] ?? "";
  if (forms.length === 2) return n === 1 ? forms[0] : forms[1];
  const ten = n % 10, hundred = n % 100;
  if (ten === 1 && hundred !== 11) return forms[0];
  if (ten >= 2 && ten <= 4 && (hundred < 12 || hundred > 14)) return forms[1];
  return forms[2];
}

export const formatPrice = (amount: number) => `${amount} ${site.currency}`;
