import React, { useMemo, useState, useEffect } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ArrowDownLeft, ArrowRight, Filter, Layers, Search, X } from "lucide-react";
import { Link } from "react-router-dom";
import { useBranch } from "@/contexts/BranchContext";
import { matchesBranch } from "@/lib/branchUtils";
import {
  formatLocalDateBR,
  isIncomeTx,
  normalizeIsoDate,
  parseLocalDate,
  roundCurrency,
} from "@/lib/financialUtils";

interface Transaction {
  id: string;
  description?: string;
  historico?: string;
  amount: number;
  type: string;
  status?: string;
  date: any;
  category?: string;
  paymentMethod?: string;
  documentNumber?: string;
  supplier?: string;
  branchId?: string;
}

interface DashboardEntradasCategoryCardProps {
  transactions: Transaction[];
  activeBranch?: string;
  selectedMonth?: number;
  selectedYear?: number;
}

const MONTH_NAMES = [
  "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
  "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro",
];

const formatBRL = (val: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(val || 0);

export function DashboardEntradasCategoryCard({
  transactions,
  activeBranch: propActiveBranch,
  selectedMonth,
  selectedYear,
}: DashboardEntradasCategoryCardProps) {
  const { activeBranch: contextActiveBranch, branches } = useBranch();
  const activeBranch = propActiveBranch || contextActiveBranch;

  const now = new Date();
  const targetMonth = selectedMonth ?? now.getMonth();
  const targetYear = selectedYear ?? now.getFullYear();

  const [periodScope, setPeriodScope] = useState<"month" | "year">("month");
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");

  const periodIncomeTransactions = useMemo(() => {
    const branchTxs = transactions.filter((t) => matchesBranch(t, activeBranch, branches));
    return branchTxs
      .filter((t) => {
        if (!isIncomeTx(t)) return false;
        const d = parseLocalDate(t.date);
        if (!d) return false;
        if (periodScope === "year") {
          return d.getFullYear() === targetYear;
        }
        return d.getMonth() === targetMonth && d.getFullYear() === targetYear;
      })
      .sort((a, b) => normalizeIsoDate(b.date).localeCompare(normalizeIsoDate(a.date)));
  }, [transactions, activeBranch, branches, periodScope, targetMonth, targetYear]);

  const categorySummary = useMemo(() => {
    const map: Record<string, { category: string; total: number; count: number }> = {};
    let grandTotal = 0;

    periodIncomeTransactions.forEach((t) => {
      const cat = (t.category || "").trim() || "Sem Categoria";
      const amt = roundCurrency(Number(t.amount) || 0);
      if (!map[cat]) {
        map[cat] = { category: cat, total: 0, count: 0 };
      }
      map[cat].total = roundCurrency(map[cat].total + amt);
      map[cat].count += 1;
      grandTotal = roundCurrency(grandTotal + amt);
    });

    const items = Object.values(map)
      .sort((a, b) => b.total - a.total || a.category.localeCompare(b.category, "pt-BR"))
      .map((item) => ({
        ...item,
        percentage: grandTotal > 0 ? Math.round((item.total / grandTotal) * 1000) / 10 : 0,
      }));

    return { items, grandTotal };
  }, [periodIncomeTransactions]);

  // Reset selected category if it no longer exists in the active period/branch
  useEffect(() => {
    if (
      selectedCategory !== "all" &&
      !categorySummary.items.some((c) => c.category === selectedCategory)
    ) {
      setSelectedCategory("all");
    }
  }, [categorySummary.items, selectedCategory]);

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return periodIncomeTransactions.filter((t) => {
      const cat = (t.category || "").trim() || "Sem Categoria";
      if (selectedCategory !== "all" && cat !== selectedCategory) return false;
      if (!q) return true;
      return (
        cat.toLowerCase().includes(q) ||
        (t.description || "").toLowerCase().includes(q) ||
        (t.historico || "").toLowerCase().includes(q) ||
        (t.documentNumber || "").toLowerCase().includes(q) ||
        (t.paymentMethod || "").toLowerCase().includes(q) ||
        (t.supplier || "").toLowerCase().includes(q)
      );
    });
  }, [periodIncomeTransactions, selectedCategory, searchQuery]);

  const filteredSubtotal = useMemo(() => {
    return roundCurrency(filteredEntries.reduce((acc, t) => acc + (Number(t.amount) || 0), 0));
  }, [filteredEntries]);

  const periodLabel =
    periodScope === "year"
      ? `Ano de ${targetYear}`
      : `${MONTH_NAMES[targetMonth]} de ${targetYear}`;

  return (
    <Card className="shadow-sm border-border/80 dark:border-border/60 rounded-2xl overflow-hidden w-full min-w-0">
      <CardHeader className="p-4 sm:p-5 pb-3 border-b border-border/50 bg-emerald-50/30 dark:bg-emerald-950/10">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="min-w-0">
            <CardTitle className="text-base sm:text-lg font-semibold flex items-center gap-2 text-foreground">
              <Layers className="w-5 h-5 text-emerald-600 shrink-0" />
              <span>Entradas por Categoria</span>
              <Badge
                variant="outline"
                className="ml-1 text-[11px] font-semibold bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/30"
              >
                {categorySummary.items.length} categoria(s)
              </Badge>
            </CardTitle>
            <CardDescription className="text-xs mt-0.5">
              Consulte as entradas de <strong>{periodLabel}</strong> filtrando por categoria ({periodIncomeTransactions.length} lançamento(s) · Total: {formatBRL(categorySummary.grandTotal)})
            </CardDescription>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-xl border border-border bg-background p-0.5">
              <button
                type="button"
                onClick={() => setPeriodScope("month")}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors ${
                  periodScope === "month"
                    ? "bg-emerald-600 text-white shadow-2xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Mês ({MONTH_NAMES[targetMonth]?.slice(0, 3)})
              </button>
              <button
                type="button"
                onClick={() => setPeriodScope("year")}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors ${
                  periodScope === "year"
                    ? "bg-emerald-600 text-white shadow-2xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Ano ({targetYear})
              </button>
            </div>

            <Link
              to="/financeiro"
              className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline px-2.5 py-1.5 rounded-lg bg-primary/10 hover:bg-primary/15 transition-colors"
            >
              Abrir Financeiro <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>
      </CardHeader>

      <CardContent className="p-4 sm:p-5 space-y-4">
        {/* Filtros de Consulta por Categoria */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-5 space-y-1">
            <label className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground flex items-center gap-1.5">
              <Filter className="w-3.5 h-3.5 text-emerald-600" /> Consultar por Categoria
            </label>
            <Select value={selectedCategory} onValueChange={setSelectedCategory}>
              <SelectTrigger className="h-9 rounded-xl text-xs sm:text-sm bg-background">
                <SelectValue placeholder="Selecione uma categoria de entrada" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">
                  Todas as Categorias ({periodIncomeTransactions.length}) — {formatBRL(categorySummary.grandTotal)}
                </SelectItem>
                {categorySummary.items.map((cat) => (
                  <SelectItem key={cat.category} value={cat.category}>
                    {cat.category} ({cat.count}) — {formatBRL(cat.total)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="md:col-span-5 space-y-1">
            <label className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground flex items-center gap-1.5">
              <Search className="w-3.5 h-3.5 text-muted-foreground" /> Buscar lançamento / documento / forma
            </label>
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Ex: Dízimo, Oferta, Pix, Culto..."
              className="h-9 rounded-xl text-xs sm:text-sm bg-background"
            />
          </div>

          <div className="md:col-span-2 flex justify-end">
            {(selectedCategory !== "all" || searchQuery.trim() !== "") && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setSelectedCategory("all");
                  setSearchQuery("");
                }}
                className="h-9 w-full rounded-xl text-xs font-medium"
              >
                <X className="w-3.5 h-3.5 mr-1" /> Limpar
              </Button>
            )}
          </div>
        </div>

        {/* Grade Resumo das Categorias de Entrada */}
        {categorySummary.items.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {categorySummary.items.map((item) => {
              const isSelected = selectedCategory === item.category;
              return (
                <button
                  key={item.category}
                  type="button"
                  onClick={() =>
                    setSelectedCategory((prev) => (prev === item.category ? "all" : item.category))
                  }
                  className={`text-left p-3 rounded-xl border transition-all ${
                    isSelected
                      ? "border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/30 ring-1 ring-emerald-500/40"
                      : "border-border/70 bg-muted/25 hover:bg-muted/50"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-xs font-semibold text-foreground truncate" title={item.category}>
                      {item.category}
                    </span>
                    <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 shrink-0">
                      {item.percentage.toFixed(1)}%
                    </span>
                  </div>
                  <div className="mt-1.5 flex items-baseline justify-between gap-2">
                    <span className="text-sm font-bold text-foreground font-mono">
                      {formatBRL(item.total)}
                    </span>
                    <span className="text-[11px] text-muted-foreground">
                      {item.count} {item.count === 1 ? "entrada" : "entradas"}
                    </span>
                  </div>
                  <div className="mt-2 h-1.5 w-full rounded-full bg-muted overflow-hidden">
                    <div
                      className="h-full rounded-full bg-emerald-500 transition-all"
                      style={{ width: `${Math.max(4, Math.min(100, item.percentage))}%` }}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
            Nenhuma entrada financeira registrada para <strong>{periodLabel}</strong>.
          </div>
        )}

        {/* Lista / Tabela Detalhada com Coluna Categoria */}
        {periodIncomeTransactions.length > 0 && (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-muted/40 border border-border/60 text-xs">
              <div className="flex items-center gap-2 text-muted-foreground">
                <ArrowDownLeft className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>
                  Exibindo <strong className="text-foreground">{filteredEntries.length}</strong>{" "}
                  {filteredEntries.length === 1 ? "entrada" : "entradas"}
                  {selectedCategory !== "all" && (
                    <>
                      {" "}na categoria <strong className="text-emerald-700 dark:text-emerald-400">{selectedCategory}</strong>
                    </>
                  )}
                </span>
              </div>
              <div className="font-semibold text-foreground">
                Subtotal consultado:{" "}
                <span className="text-emerald-700 dark:text-emerald-400 font-mono">
                  {formatBRL(filteredSubtotal)}
                </span>
              </div>
            </div>

            <div className="border border-border/70 rounded-xl overflow-hidden">
              <div className="max-h-[300px] overflow-y-auto overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="sticky top-0 bg-muted/90 backdrop-blur-xs border-b border-border z-10">
                    <tr>
                      <th className="py-2.5 px-3 font-semibold text-muted-foreground whitespace-nowrap">Data</th>
                      <th className="py-2.5 px-3 font-semibold text-muted-foreground whitespace-nowrap">Categoria</th>
                      <th className="py-2.5 px-3 font-semibold text-muted-foreground">Descrição / Detalhes</th>
                      <th className="py-2.5 px-3 font-semibold text-muted-foreground whitespace-nowrap hidden sm:table-cell">Pagamento</th>
                      <th className="py-2.5 px-3 font-semibold text-muted-foreground text-right whitespace-nowrap">Valor</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/50 bg-card">
                    {filteredEntries.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-6 text-center text-muted-foreground">
                          Nenhuma entrada encontrada para os filtros aplicados.
                        </td>
                      </tr>
                    ) : (
                      filteredEntries.map((t) => {
                        const cat = (t.category || "").trim() || "Sem Categoria";
                        return (
                          <tr key={t.id} className="hover:bg-muted/30 transition-colors">
                            <td className="py-2.5 px-3 font-mono text-muted-foreground whitespace-nowrap">
                              {formatLocalDateBR(t.date)}
                            </td>
                            <td className="py-2.5 px-3 whitespace-nowrap">
                              <Badge
                                variant="secondary"
                                className="bg-emerald-500/12 text-emerald-800 dark:text-emerald-300 border border-emerald-500/25 font-medium text-[11px] cursor-pointer"
                                onClick={() => setSelectedCategory(cat)}
                                title="Clique para filtrar por esta categoria"
                              >
                                {cat}
                              </Badge>
                            </td>
                            <td className="py-2.5 px-3 min-w-[180px]">
                              <div className="font-medium text-foreground truncate max-w-[320px]">
                                {t.description || t.historico || "-"}
                              </div>
                              {(t.documentNumber || t.supplier) && (
                                <div className="text-[11px] text-muted-foreground truncate max-w-[320px]">
                                  {t.documentNumber ? `Doc: ${t.documentNumber}` : ""}
                                  {t.documentNumber && t.supplier ? " · " : ""}
                                  {t.supplier ? t.supplier : ""}
                                </div>
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-muted-foreground whitespace-nowrap hidden sm:table-cell">
                              {t.paymentMethod || "-"}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono font-semibold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                              + {formatBRL(Number(t.amount) || 0)}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
