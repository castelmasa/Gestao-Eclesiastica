export function dateToLocalISO(d: Date): string {
  if (!(d instanceof Date) || isNaN(d.getTime())) return "";
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function getTodayLocalISO(): string {
  return dateToLocalISO(new Date());
}

export function parseLocalDate(val: any): Date | null {
  if (!val) return null;

  if (val instanceof Date) {
    return isNaN(val.getTime()) ? null : val;
  }

  if (typeof val?.toDate === "function") {
    const d = val.toDate();
    return d instanceof Date && !isNaN(d.getTime()) ? d : null;
  }

  if (typeof val === "object" && typeof val.seconds === "number") {
    const d = new Date(val.seconds * 1000);
    return isNaN(d.getTime()) ? null : d;
  }

  if (typeof val === "number") {
    const d = new Date(val);
    return isNaN(d.getTime()) ? null : d;
  }

  if (typeof val === "string") {
    const trimmed = val.trim();
    if (!trimmed) return null;

    // "YYYY-MM-DD" or "YYYY-MM-DDTHH:mm:ss..." when midnight UTC
    const isoDateOnly = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (isoDateOnly) {
      const y = Number(isoDateOnly[1]);
      const m = Number(isoDateOnly[2]);
      const d = Number(isoDateOnly[3]);
      if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
        return new Date(y, m - 1, d, 12, 0, 0);
      }
    }

    const isoMidnightUtc = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})T00:00:00(?:\.\d+)?(?:Z|[+-]00:00)?$/i);
    if (isoMidnightUtc) {
      const y = Number(isoMidnightUtc[1]);
      const m = Number(isoMidnightUtc[2]);
      const d = Number(isoMidnightUtc[3]);
      if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
        return new Date(y, m - 1, d, 12, 0, 0);
      }
    }

    // "DD/MM/YYYY"
    const brDate = trimmed.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
    if (brDate) {
      const d = Number(brDate[1]);
      const m = Number(brDate[2]);
      const y = Number(brDate[3]);
      if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
        return new Date(y, m - 1, d, 12, 0, 0);
      }
    }

    const parsed = new Date(trimmed);
    return isNaN(parsed.getTime()) ? null : parsed;
  }

  return null;
}

export function normalizeIsoDate(val: any): string {
  if (!val) return "";
  if (typeof val === "string") {
    const trimmed = val.trim();
    const isoPrefix = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (isoPrefix) {
      return `${isoPrefix[1]}-${isoPrefix[2]}-${isoPrefix[3]}`;
    }
    const brPrefix = trimmed.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
    if (brPrefix) {
      return `${brPrefix[3]}-${brPrefix[2]}-${brPrefix[1]}`;
    }
  }
  const d = parseLocalDate(val);
  return d ? dateToLocalISO(d) : "";
}

export function formatLocalDateBR(val: any): string {
  const d = parseLocalDate(val);
  if (!d) return "-";
  const day = String(d.getDate()).padStart(2, "0");
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const year = d.getFullYear();
  return `${day}/${month}/${year}`;
}

export function normalizeTxType(type: any): "entrada" | "saida" {
  const t = String(type || "").trim().toLowerCase();
  if (t === "entrada" || t === "income" || t === "receita") return "entrada";
  return "saida";
}

export function isIncomeTx(tx: any): boolean {
  const t = String(tx?.type || "").trim().toLowerCase();
  return t === "entrada" || t === "income" || t === "receita";
}

export function isExpenseTx(tx: any): boolean {
  const t = String(tx?.type || "").trim().toLowerCase();
  return t === "saida" || t === "saída" || t === "expense" || t === "despesa";
}

export function isTitheCategory(category?: string): boolean {
  if (!category) return false;
  const normalized = category
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  return normalized.includes("dizimo");
}

export function roundCurrency(n: number): number {
  return Math.round(((Number(n) || 0) + Number.EPSILON) * 100) / 100;
}

export function parseCurrencyInput(val: any): number {
  if (typeof val === "number") return isNaN(val) ? 0 : val;
  if (!val) return 0;
  let str = String(val).trim().replace(/[^\d.,]/g, "");
  if (!str) return 0;
  if (str.includes(",")) {
    str = str.replace(/\./g, "").replace(",", ".");
  } else if ((str.match(/\./g) || []).length > 1) {
    str = str.replace(/\./g, "");
  } else if (str.includes(".")) {
    const parts = str.split(".");
    if (parts[1].length === 3 && parts[0].length >= 1 && parts[0].length <= 3) {
      str = parts[0] + parts[1];
    }
  }
  const num = parseFloat(str);
  return isNaN(num) ? 0 : num;
}
