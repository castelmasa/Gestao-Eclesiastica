import React, { useMemo } from "react";
import { ArrowRight } from "lucide-react";
import { Link } from "react-router-dom";
import { useBranch } from "@/contexts/BranchContext";
import { matchesBranch } from "@/lib/branchUtils";
import { isExpenseTx, isIncomeTx, isTitheCategory, normalizeIsoDate, roundCurrency } from "@/lib/financialUtils";

interface Transaction {
  id: string;
  description: string;
  amount: number;
  type: "entrada" | "saida" | "income" | "expense";
  status?: string;
  date: string;
  dueDate?: string;
  category?: string;
  branchId?: string;
}

interface FinancialSummaryCardsProps {
  transactions: Transaction[];
  activeBranch?: string;
  selectedMonth?: number;
  selectedYear?: number;
}

export function FinancialSummaryCards({
  transactions,
  activeBranch: propActiveBranch,
  selectedMonth,
  selectedYear,
}: FinancialSummaryCardsProps) {
  const { activeBranch: contextActiveBranch, branches } = useBranch();
  const activeBranch = propActiveBranch || contextActiveBranch;

  const summary = useMemo(() => {
    const now = new Date();
    const targetYear = selectedYear ?? now.getFullYear();
    const targetMonth = selectedMonth ?? now.getMonth();
    const currentYearMonth = `${targetYear}-${String(targetMonth + 1).padStart(2, "0")}`;
    const targetDate = new Date(targetYear, targetMonth, 1);

    const branchFiltered = transactions.filter((t) => matchesBranch(t, activeBranch, branches));
    const thisMonthTxs = branchFiltered.filter((t) => normalizeIsoDate(t.date).startsWith(currentYearMonth));

    const entradas = thisMonthTxs.filter((t) => isIncomeTx(t));
    const totalEntradas = roundCurrency(entradas.reduce((acc, t) => acc + (Number(t.amount) || 0), 0));

    const dizimos = roundCurrency(
      entradas
        .filter((t) => isTitheCategory(t.category))
        .reduce((acc, t) => acc + (Number(t.amount) || 0), 0)
    );
    const ofertas = roundCurrency(Math.max(0, totalEntradas - dizimos));

    const saidas = thisMonthTxs.filter((t) => isExpenseTx(t));
    const totalSaidas = roundCurrency(saidas.reduce((acc, t) => acc + (Number(t.amount) || 0), 0));

    const saidasPagas = roundCurrency(
      saidas
        .filter((t) => t.status === "Pago" || !t.status)
        .reduce((acc, t) => acc + (Number(t.amount) || 0), 0)
    );
    const saidasPendentes = roundCurrency(
      saidas
        .filter((t) => t.status === "Pendente")
        .reduce((acc, t) => acc + (Number(t.amount) || 0), 0)
    );

    const totalMovimentado = totalEntradas + totalSaidas;
    const percentEntradas = totalMovimentado > 0 ? Math.round((totalEntradas / totalMovimentado) * 100) : 50;
    const percentSaidas = totalMovimentado > 0 ? 100 - percentEntradas : 50;

    return {
      totalEntradas,
      dizimos,
      ofertas,
      totalSaidas,
      saidasPagas,
      saidasPendentes,
      percentEntradas,
      percentSaidas,
      monthName: targetDate.toLocaleDateString("pt-BR", { month: "long", year: "numeric" }),
    };
  }, [transactions, activeBranch, branches, selectedMonth, selectedYear]);

  const fmt = (v: number) =>
    v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

  return (
    <div className="rounded-2xl border border-border/80 bg-card p-4 sm:p-5 shadow-2xs space-y-3.5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-sm font-semibold text-foreground">
            Balanço Proporcional do Período
          </span>
          <span className="text-xs text-muted-foreground capitalize">
            · {summary.monthName}
          </span>
        </div>

        <div className="flex items-center gap-4 text-xs tabular-nums">
          <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
            Entradas {summary.percentEntradas}% ({fmt(summary.totalEntradas)})
          </span>
          <span className="text-rose-700 dark:text-rose-400 font-semibold">
            Saídas {summary.percentSaidas}% ({fmt(summary.totalSaidas)})
          </span>
        </div>
      </div>

      {/* Multi-segment progress bar */}
      <div className="w-full h-2.5 rounded-full bg-muted overflow-hidden flex">
        <div
          className="h-full bg-emerald-500 transition-all duration-500"
          style={{ width: `${summary.percentEntradas}%` }}
        />
        <div
          className="h-full bg-rose-500 transition-all duration-500"
          style={{ width: `${summary.percentSaidas}%` }}
        />
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1 text-xs text-muted-foreground">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 tabular-nums">
          <span>
            Dízimos: <strong className="text-foreground">{fmt(summary.dizimos)}</strong>
          </span>
          <span>
            Ofertas & Doações: <strong className="text-foreground">{fmt(summary.ofertas)}</strong>
          </span>
          <span>
            Pagas: <strong className="text-foreground">{fmt(summary.saidasPagas)}</strong>
          </span>
          {summary.saidasPendentes > 0 && (
            <span>
              Pendentes: <strong className="text-amber-600 dark:text-amber-400">{fmt(summary.saidasPendentes)}</strong>
            </span>
          )}
        </div>

        <Link
          to="/financeiro"
          className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline whitespace-nowrap shrink-0"
        >
          Ver Relatório Detalhado
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>
    </div>
  );
}
