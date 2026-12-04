import React, { useEffect, useState, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import {
  Users,
  TrendingUp,
  ArrowDownRight,
  Wallet,
} from "lucide-react";
import { collection, onSnapshot, query, where } from "@/lib/sandboxFirestore";
import { db } from "@/lib/firebase";
import { useBranch } from "@/contexts/BranchContext";
import { matchesBranch, isSedeBranch } from "@/lib/branchUtils";
import { parseFirestoreDate } from "@/lib/dateUtils";
import { MetricCard } from "@/components/common/MetricCard";
import {
  getTodayLocalISO,
  isExpenseTx,
  isIncomeTx,
  isTitheCategory,
  normalizeIsoDate,
  roundCurrency,
} from "@/lib/financialUtils";

interface SummaryCardsProps {
  activeBranch?: string;
  className?: string;
  selectedMonth?: number;
  selectedYear?: number;
}

export function SummaryCards({
  activeBranch: propActiveBranch,
  className = "",
  selectedMonth,
  selectedYear,
}: SummaryCardsProps) {
  const navigate = useNavigate();
  const { activeBranch: contextActiveBranch, branches } = useBranch();
  const activeBranch = propActiveBranch || contextActiveBranch;

  const [members, setMembers] = useState<any[]>([]);
  const [transactions, setTransactions] = useState<any[]>([]);
  const [events, setEvents] = useState<any[]>([]);

  useEffect(() => {
    const unsubs: (() => void)[] = [];
    const isSede = isSedeBranch(activeBranch, branches);
    const shouldFilterBranch = activeBranch && activeBranch !== "all" && !isSede;

    try {
      const membersQuery = shouldFilterBranch
        ? query(collection(db, "members"), where("branchId", "==", activeBranch))
        : collection(db, "members");

      unsubs.push(
        onSnapshot(
          membersQuery,
          (snap) => setMembers(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
          (err) => {
            console.warn("SummaryCards members listener error, falling back to cache:", err);
            try {
              const saved = localStorage.getItem("churchMembers");
              if (saved) setMembers(JSON.parse(saved));
            } catch {}
          }
        )
      );
    } catch {}

    try {
      const transQuery = shouldFilterBranch
        ? query(collection(db, "transactions"), where("branchId", "==", activeBranch))
        : collection(db, "transactions");

      unsubs.push(
        onSnapshot(
          transQuery,
          (snap) => setTransactions(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
          (err) => {
            console.warn("SummaryCards transactions listener error, falling back to cache:", err);
            try {
              const saved = localStorage.getItem("churchTransactions");
              if (saved) setTransactions(JSON.parse(saved));
            } catch {}
          }
        )
      );
    } catch {}

    try {
      const eventsQuery = shouldFilterBranch
        ? query(collection(db, "events"), where("branchId", "==", activeBranch))
        : collection(db, "events");

      unsubs.push(
        onSnapshot(
          eventsQuery,
          (snap) => setEvents(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
          (err) => console.warn("SummaryCards events listener error:", err)
        )
      );
    } catch {}

    return () => unsubs.forEach((u) => u());
  }, [activeBranch, branches]);

  const metrics = useMemo(() => {
    const branchMembers = members.filter((m) => matchesBranch(m, activeBranch, branches));
    const branchTransactions = transactions.filter((t) => matchesBranch(t, activeBranch, branches));
    const branchEvents = events.filter((e) => matchesBranch(e, activeBranch, branches));

    const now = new Date();
    const currentYear = selectedYear ?? now.getFullYear();
    const currentMonth = selectedMonth ?? now.getMonth();
    const currentYearMonth = `${currentYear}-${String(currentMonth + 1).padStart(2, "0")}`;

    const prevMonthDate = new Date(currentYear, currentMonth - 1, 1);
    const prevYearMonth = `${prevMonthDate.getFullYear()}-${String(prevMonthDate.getMonth() + 1).padStart(2, "0")}`;
    const targetDate = new Date(currentYear, currentMonth, 1);
    const monthLabel = targetDate.toLocaleDateString("pt-BR", { month: "short", year: "numeric" });

    // 1. Membros
    const totalMembers = branchMembers.length;
    const activeMembers = branchMembers.filter(
      (m) => (m.status || "ativo").toLowerCase() === "ativo"
    ).length;

    const newMembersThisMonth = branchMembers.filter((m) => {
      if (!m.createdAt) return false;
      try {
        const d = m.createdAt.toDate ? m.createdAt.toDate() : new Date(m.createdAt);
        return d.getFullYear() === currentYear && d.getMonth() === currentMonth;
      } catch {
        return false;
      }
    }).length;

    const memberActiveRatio = totalMembers > 0 ? Math.round((activeMembers / totalMembers) * 100) : 100;

    // 2. Receitas & Despesas do Mês
    const thisMonthTxs = branchTransactions.filter((t) => normalizeIsoDate(t.date).startsWith(currentYearMonth));
    const prevMonthTxs = branchTransactions.filter((t) => normalizeIsoDate(t.date).startsWith(prevYearMonth));

    const revenuesThisMonth = roundCurrency(
      thisMonthTxs
        .filter((t) => isIncomeTx(t))
        .reduce((acc, t) => acc + (Number(t.amount) || 0), 0)
    );

    const revenuesPrevMonth = roundCurrency(
      prevMonthTxs
        .filter((t) => isIncomeTx(t))
        .reduce((acc, t) => acc + (Number(t.amount) || 0), 0)
    );

    const revenueGrowth =
      revenuesPrevMonth > 0
        ? ((revenuesThisMonth - revenuesPrevMonth) / revenuesPrevMonth) * 100
        : 0;

    const expensesThisMonth = roundCurrency(
      thisMonthTxs
        .filter((t) => isExpenseTx(t))
        .reduce((acc, t) => acc + (Number(t.amount) || 0), 0)
    );

    const expensesPrevMonth = roundCurrency(
      prevMonthTxs
        .filter((t) => isExpenseTx(t))
        .reduce((acc, t) => acc + (Number(t.amount) || 0), 0)
    );

    const expenseGrowth =
      expensesPrevMonth > 0
        ? ((expensesThisMonth - expensesPrevMonth) / expensesPrevMonth) * 100
        : 0;

    const dizimosAmount = roundCurrency(
      thisMonthTxs
        .filter((t) => isIncomeTx(t) && isTitheCategory(t.category))
        .reduce((acc, t) => acc + (Number(t.amount) || 0), 0)
    );

    // 3. Pendências
    const pendingBillsToPay = branchTransactions.filter(
      (t) => isExpenseTx(t) && t.status === "Pendente"
    );
    const pendingToPayAmount = roundCurrency(pendingBillsToPay.reduce((acc, t) => acc + (Number(t.amount) || 0), 0));

    const todayStr = getTodayLocalISO();
    const overdueBillsCount = pendingBillsToPay.filter((t) => {
      const dueDate = normalizeIsoDate(t.dueDate || t.date);
      return Boolean(dueDate && dueDate < todayStr);
    }).length;

    // 4. Saldo
    const netMonth = roundCurrency(revenuesThisMonth - expensesThisMonth);
    const totalInAll = roundCurrency(
      branchTransactions
        .filter((t) => isIncomeTx(t))
        .reduce((acc, t) => acc + (Number(t.amount) || 0), 0)
    );
    const totalOutAll = roundCurrency(
      branchTransactions
        .filter((t) => isExpenseTx(t))
        .reduce((acc, t) => acc + (Number(t.amount) || 0), 0)
    );
    const accumulatedBalance = roundCurrency(totalInAll - totalOutAll);

    const commitmentRate =
      revenuesThisMonth > 0
        ? Math.min(100, Math.round((expensesThisMonth / revenuesThisMonth) * 100))
        : expensesThisMonth > 0
        ? 100
        : 0;

    const upcomingEventsCount = branchEvents.filter((e) => {
      const d = parseFirestoreDate(e.start);
      const diffDays = (d.getTime() - now.getTime()) / (1000 * 60 * 60 * 24);
      return diffDays >= 0 && diffDays <= 7;
    }).length;

    return {
      totalMembers,
      activeMembers,
      newMembersThisMonth,
      memberActiveRatio,
      revenuesThisMonth,
      revenueGrowth,
      dizimosAmount,
      expensesThisMonth,
      expenseGrowth,
      pendingBillsToPayCount: pendingBillsToPay.length,
      pendingToPayAmount,
      overdueBillsCount,
      netMonth,
      accumulatedBalance,
      commitmentRate,
      upcomingEventsCount,
      monthLabel,
    };
  }, [members, transactions, events, activeBranch, branches, selectedMonth, selectedYear]);

  const formatCurrency = (val: number) =>
    new Intl.NumberFormat("pt-BR", {
      style: "currency",
      currency: "BRL",
    }).format(val);

  return (
    <div className={`grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 ${className}`}>
      <MetricCard
        title="Membros da Igreja"
        value={metrics.totalMembers}
        subtitle={`${metrics.activeMembers} ativos (${metrics.memberActiveRatio}%)`}
        trend={
          metrics.newMembersThisMonth > 0
            ? { text: `+${metrics.newMembersThisMonth} no mês`, positive: true }
            : undefined
        }
        progress={metrics.memberActiveRatio}
        footerLeft={`${metrics.upcomingEventsCount} culto(s)/eventos próx.`}
        actionLabel="Secretaria"
        icon={Users}
        tone="blue"
        onClick={() => navigate("/secretaria")}
      />

      <MetricCard
        title={`Receitas (${metrics.monthLabel})`}
        value={formatCurrency(metrics.revenuesThisMonth)}
        subtitle={`Dízimos: ${formatCurrency(metrics.dizimosAmount)}`}
        trend={
          metrics.revenueGrowth !== 0
            ? {
                text: `${metrics.revenueGrowth > 0 ? "+" : ""}${metrics.revenueGrowth.toFixed(1)}% vs ant.`,
                positive: metrics.revenueGrowth > 0,
                negative: metrics.revenueGrowth < 0,
              }
            : undefined
        }
        footerLeft="Entradas confirmadas no mês"
        actionLabel="Ver entradas"
        icon={TrendingUp}
        tone="emerald"
        onClick={() => navigate("/financeiro")}
      />

      <MetricCard
        title={`Despesas (${metrics.monthLabel})`}
        value={formatCurrency(metrics.expensesThisMonth)}
        subtitle={
          metrics.pendingBillsToPayCount > 0
            ? `${metrics.pendingBillsToPayCount} pendente(s) · ${formatCurrency(metrics.pendingToPayAmount)}`
            : "Nenhuma conta pendente"
        }
        trend={
          metrics.overdueBillsCount > 0
            ? { text: `${metrics.overdueBillsCount} atrasada(s)`, negative: true }
            : metrics.expenseGrowth !== 0
            ? {
                text: `${metrics.expenseGrowth > 0 ? "+" : ""}${metrics.expenseGrowth.toFixed(1)}% vs ant.`,
                negative: metrics.expenseGrowth > 0,
                positive: metrics.expenseGrowth < 0,
              }
            : undefined
        }
        progress={metrics.commitmentRate}
        footerLeft={`Comprometimento: ${metrics.commitmentRate}%`}
        actionLabel="Gerenciar"
        icon={ArrowDownRight}
        tone={metrics.overdueBillsCount > 0 ? "amber" : "rose"}
        onClick={() => navigate("/financeiro")}
      />

      <MetricCard
        title="Saldo Operacional"
        value={`${metrics.netMonth >= 0 ? "+ " : ""}${formatCurrency(metrics.netMonth)}`}
        subtitle={`Caixa acumulado: ${formatCurrency(metrics.accumulatedBalance)}`}
        trend={{
          text: metrics.netMonth >= 0 ? "Superávit" : "Déficit",
          positive: metrics.netMonth >= 0,
          negative: metrics.netMonth < 0,
        }}
        footerLeft="Resultado líquido do mês"
        actionLabel="Balancete"
        icon={Wallet}
        tone={metrics.netMonth >= 0 ? "violet" : "amber"}
        onClick={() => navigate("/financeiro")}
      />
    </div>
  );
}
