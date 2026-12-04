import { parseLocalDate } from "./financialUtils";

export function parseFirestoreDate(dateField: any): Date {
  const parsed = parseLocalDate(dateField);
  return parsed || new Date();
}
