import { en, type Dictionary } from "./en";
import { id } from "./id";

export type Locale = "en" | "id";

export const DICTIONARIES: Record<Locale, Dictionary> = { en, id };

export function formatTemplate(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => String(vars[key] ?? ""));
}
