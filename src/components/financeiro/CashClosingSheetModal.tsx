import React, { useEffect, useMemo, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Banknote,
  Coins,
  CheckCircle2,
  AlertTriangle,
  TrendingUp,
  Printer,
  FileSpreadsheet,
  FileText,
  Save,
  RotateCcw,
  History,
  Trash2,
  FolderOpen,
  Plus,
  Minus,
  Building2,
  Calendar,
  Loader2,
} from "lucide-react";
import { toast } from "sonner";
import * as XLSX from "xlsx";
import { saveAs } from "file-saver";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { db } from "@/lib/firebase";
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
} from "@/lib/sandboxFirestore";
import { useBranch } from "@/contexts/BranchContext";
import {
  drawFinancialReportSignatures,
  drawSafeChurchReportHeader,
  getRegisteredChurchLogo,
  isFallbackDefaultLogo,
} from "@/lib/churchLogoHelper";
import { getResolvedReportChurchConfig } from "@/lib/churchConfigHelper";
import {
  formatLocalDateBR,
  getTodayLocalISO,
  parseCurrencyInput,
  roundCurrency,
} from "@/lib/financialUtils";
import { formatYearMonthDisplay } from "@/lib/closedMonthsHelper";
import { printDocument } from "@/lib/printUtils";
import { logAction } from "@/lib/audit";
import { isDemoSession } from "@/lib/demoSandbox";

interface DenominationSpec {
  key: string;
  label: string;
  cents: number;
  kind: "nota" | "moeda";
}

const BILL_DENOMINATIONS: DenominationSpec[] = [
  { key: "20000", label: "R$ 200,00", cents: 20000, kind: "nota" },
  { key: "10000", label: "R$ 100,00", cents: 10000, kind: "nota" },
  { key: "5000", label: "R$ 50,00", cents: 5000, kind: "nota" },
  { key: "2000", label: "R$ 20,00", cents: 2000, kind: "nota" },
  { key: "1000", label: "R$ 10,00", cents: 1000, kind: "nota" },
  { key: "500", label: "R$ 5,00", cents: 500, kind: "nota" },
  { key: "200", label: "R$ 2,00", cents: 200, kind: "nota" },
];

const COIN_DENOMINATIONS: DenominationSpec[] = [
  { key: "100", label: "R$ 1,00", cents: 100, kind: "moeda" },
  { key: "50", label: "R$ 0,50", cents: 50, kind: "moeda" },
  { key: "25", label: "R$ 0,25", cents: 25, kind: "moeda" },
  { key: "10", label: "R$ 0,10", cents: 10, kind: "moeda" },
  { key: "5", label: "R$ 0,05", cents: 5, kind: "moeda" },
  { key: "1", label: "R$ 0,01", cents: 1, kind: "moeda" },
];

const ALL_DENOMINATIONS: DenominationSpec[] = [
  ...BILL_DENOMINATIONS,
  ...COIN_DENOMINATIONS,
];

const LOCAL_CACHE_KEY = "church_cash_closings_v1";

export interface SavedCashClosing {
  id: string;
  date: string;
  yearMonth: string;
  label: string;
  branchId: string;
  branchName: string;
  responsibleName: string;
  counts: Record<string, number>;
  notesTotal: number;
  coinsTotal: number;
  otherCashTotal: number;
  expectedMode: "system" | "manual";
  bankBalanceDeducted: number;
  manualExpectedBalance: number;
  systemCashBalance: number;
  totalCounted: number;
  expectedCashBalance: number;
  difference: number;
  status: "conferido" | "sobra" | "falta";
  observations: string;
  createdBy: string;
  createdAtIso: string;
  localOnly?: boolean;
}

export interface CashClosingSheetModalProps {
  isOpen: boolean;
  onClose: () => void;
  branchId: string;
  branchName: string;
  yearMonth: string;
  systemCashBalance: number;
  totalEntradas: number;
  totalSaidas: number;
  saldoAnterior: number;
  userName?: string;
  userEmail?: string;
}

const formatBRL = (value: number): string =>
  value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const createEmptyCounts = (): Record<string, number> => {
  const initial: Record<string, number> = {};
  for (const d of ALL_DENOMINATIONS) {
    initial[d.key] = 0;
  }
  return initial;
};

function readLocalCashClosings(): SavedCashClosing[] {
  try {
    const raw = localStorage.getItem(LOCAL_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalCashClosings(items: SavedCashClosing[]): void {
  try {
    localStorage.setItem(LOCAL_CACHE_KEY, JSON.stringify(items.slice(0, 60)));
  } catch {
    // ignore storage quota errors
  }
}

export function CashClosingSheetModal({
  isOpen,
  onClose,
  branchId,
  branchName,
  yearMonth,
  systemCashBalance,
  totalEntradas,
  totalSaidas,
  saldoAnterior,
  userName,
  userEmail,
}: CashClosingSheetModalProps) {
  const { branches } = useBranch();
  const churchConfig = useMemo(
    () => getResolvedReportChurchConfig(branchId, branches),
    [branchId, branches]
  );

  const [activeTab, setActiveTab] = useState<"planilha" | "historico">("planilha");
  const [counts, setCounts] = useState<Record<string, number>>(() => createEmptyCounts());
  const [closingDate, setClosingDate] = useState<string>(() => getTodayLocalISO());
  const [closingLabel, setClosingLabel] = useState<string>(
    () => `Fechamento de Caixa — ${formatYearMonthDisplay(yearMonth)}`
  );
  const [responsibleName, setResponsibleName] = useState<string>(
    () => churchConfig?.tesoureiro1?.trim() || userName || "Tesouraria"
  );
  const [otherCashInput, setOtherCashInput] = useState<string>("0,00");
  const [expectedMode, setExpectedMode] = useState<"system" | "manual">("system");
  const [bankDeductedInput, setBankDeductedInput] = useState<string>("0,00");
  const [manualExpectedInput, setManualExpectedInput] = useState<string>(() =>
    systemCashBalance.toFixed(2).replace(".", ",")
  );
  const [observations, setObservations] = useState<string>("");

  const [savedClosings, setSavedClosings] = useState<SavedCashClosing[]>([]);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  // Atualiza campos contextuais ao abrir ou trocar de mês/congregação
  useEffect(() => {
    if (!isOpen) return;
    setClosingLabel(`Fechamento de Caixa — ${formatYearMonthDisplay(yearMonth)}`);
    setResponsibleName((prev) => {
      if (prev && prev !== "Tesouraria") return prev;
      return churchConfig?.tesoureiro1?.trim() || userName || "Tesouraria";
    });
    setManualExpectedInput(systemCashBalance.toFixed(2).replace(".", ","));
  }, [isOpen, yearMonth, systemCashBalance, churchConfig?.tesoureiro1, userName]);

  // Cálculos em centavos inteiros para evitar imprecisão decimal
  const calculations = useMemo(() => {
    let billsCents = 0;
    let billsQty = 0;
    for (const bill of BILL_DENOMINATIONS) {
      const q = Math.max(0, Math.floor(Number(counts[bill.key]) || 0));
      billsQty += q;
      billsCents += q * bill.cents;
    }

    let coinsCents = 0;
    let coinsQty = 0;
    for (const coin of COIN_DENOMINATIONS) {
      const q = Math.max(0, Math.floor(Number(counts[coin.key]) || 0));
      coinsQty += q;
      coinsCents += q * coin.cents;
    }

    const notesTotal = roundCurrency(billsCents / 100);
    const coinsTotal = roundCurrency(coinsCents / 100);
    const cashSpeciesTotal = roundCurrency((billsCents + coinsCents) / 100);
    const otherCashTotal = roundCurrency(Math.max(0, parseCurrencyInput(otherCashInput)));
    const totalCounted = roundCurrency(cashSpeciesTotal + otherCashTotal);

    const bankBalanceDeducted = roundCurrency(Math.max(0, parseCurrencyInput(bankDeductedInput)));
    const manualExpectedBalance = roundCurrency(parseCurrencyInput(manualExpectedInput));

    const expectedCashBalance =
      expectedMode === "system"
        ? roundCurrency(systemCashBalance - bankBalanceDeducted)
        : manualExpectedBalance;

    const difference = roundCurrency(totalCounted - expectedCashBalance);
    const status: "conferido" | "sobra" | "falta" =
      Math.abs(difference) < 0.005
        ? "conferido"
        : difference > 0
        ? "sobra"
        : "falta";

    return {
      billsQty,
      coinsQty,
      notesTotal,
      coinsTotal,
      cashSpeciesTotal,
      otherCashTotal,
      totalCounted,
      bankBalanceDeducted,
      manualExpectedBalance,
      expectedCashBalance,
      difference,
      status,
    };
  }, [
    counts,
    otherCashInput,
    bankDeductedInput,
    manualExpectedInput,
    expectedMode,
    systemCashBalance,
  ]);

  const loadHistory = async () => {
    setIsLoadingHistory(true);
    const localItems = readLocalCashClosings();
    try {
      const q = query(
        collection(db, "cash_closings"),
        orderBy("createdAt", "desc"),
        limit(50)
      );
      const snap = await getDocs(q);
      const remoteItems: SavedCashClosing[] = snap.docs.map((d) => {
        const data = d.data() as any;
        return {
          id: d.id,
          date: data.date || "",
          yearMonth: data.yearMonth || yearMonth,
          label: data.label || "Conferência de Caixa",
          branchId: data.branchId || "sede",
          branchName: data.branchName || "Sede",
          responsibleName: data.responsibleName || "Tesouraria",
          counts: data.counts && typeof data.counts === "object" ? data.counts : createEmptyCounts(),
          notesTotal: Number(data.notesTotal) || 0,
          coinsTotal: Number(data.coinsTotal) || 0,
          otherCashTotal: Number(data.otherCashTotal) || 0,
          expectedMode: data.expectedMode === "manual" ? "manual" : "system",
          bankBalanceDeducted: Number(data.bankBalanceDeducted) || 0,
          manualExpectedBalance: Number(data.manualExpectedBalance) || 0,
          systemCashBalance: Number(data.systemCashBalance) || 0,
          totalCounted: Number(data.totalCounted) || 0,
          expectedCashBalance: Number(data.expectedCashBalance) || 0,
          difference: Number(data.difference) || 0,
          status:
            data.status === "sobra" || data.status === "falta"
              ? data.status
              : "conferido",
          observations: data.observations || "",
          createdBy: data.createdBy || "",
          createdAtIso: data.createdAtIso || "",
        };
      });

      const mergedMap = new Map<string, SavedCashClosing>();
      for (const item of remoteItems) mergedMap.set(item.id, item);
      for (const item of localItems) {
        if (!mergedMap.has(item.id)) mergedMap.set(item.id, item);
      }

      const filtered = Array.from(mergedMap.values())
        .filter((item) => branchId === "all" || item.branchId === branchId)
        .sort((a, b) => (b.createdAtIso || b.date).localeCompare(a.createdAtIso || a.date));

      setSavedClosings(filtered);
    } catch (err) {
      console.warn("Aviso ao carregar histórico de conferências do Firestore:", err);
      const filteredLocal = localItems
        .filter((item) => branchId === "all" || item.branchId === branchId)
        .sort((a, b) => (b.createdAtIso || b.date).localeCompare(a.createdAtIso || a.date));
      setSavedClosings(filteredLocal);
    } finally {
      setIsLoadingHistory(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      loadHistory();
    }
  }, [isOpen, branchId]);

  const setDenominationQty = (key: string, nextValue: number) => {
    const sanitized = Math.max(0, Math.min(999999, Math.floor(Number(nextValue) || 0)));
    setCounts((prev) => ({ ...prev, [key]: sanitized }));
  };

  const adjustDenominationQty = (key: string, delta: number) => {
    setCounts((prev) => {
      const current = Math.max(0, Math.floor(Number(prev[key]) || 0));
      const next = Math.max(0, Math.min(999999, current + delta));
      return { ...prev, [key]: next };
    });
  };

  const handleResetCounts = () => {
    setCounts(createEmptyCounts());
    setOtherCashInput("0,00");
    setBankDeductedInput("0,00");
    setObservations("");
    toast.info("Quantidades da planilha zeradas.");
  };

  const handleSaveClosing = async () => {
    if (isSaving) return;
    setIsSaving(true);
    const nowIso = new Date().toISOString();
    const recordPayload = {
      date: closingDate || getTodayLocalISO(),
      yearMonth,
      label: (closingLabel || "Conferência de Caixa").trim().slice(0, 160),
      branchId: branchId || "sede",
      branchName: branchName || "Sede",
      responsibleName: (responsibleName || userName || "Tesouraria").trim().slice(0, 150),
      counts,
      notesTotal: calculations.notesTotal,
      coinsTotal: calculations.coinsTotal,
      otherCashTotal: calculations.otherCashTotal,
      expectedMode,
      bankBalanceDeducted: calculations.bankBalanceDeducted,
      manualExpectedBalance: calculations.manualExpectedBalance,
      systemCashBalance,
      totalCounted: calculations.totalCounted,
      expectedCashBalance: calculations.expectedCashBalance,
      difference: calculations.difference,
      status: calculations.status,
      observations: (observations || "").trim().slice(0, 1000),
      createdBy: userName || userEmail || "Tesouraria",
      createdAtIso: nowIso,
    };

    try {
      const docRef = await addDoc(collection(db, "cash_closings"), {
        ...recordPayload,
        createdAt: serverTimestamp(),
      });
      const savedItem: SavedCashClosing = {
        id: docRef.id,
        ...recordPayload,
      };
      const existingLocal = readLocalCashClosings().filter((i) => i.id !== savedItem.id);
      writeLocalCashClosings([savedItem, ...existingLocal]);
      setSavedClosings((prev) => [savedItem, ...prev.filter((i) => i.id !== savedItem.id)]);

      if (!isDemoSession()) {
        await logAction(
          "Conferência de Caixa",
          `Planilha "${recordPayload.label}" salva (${branchName}): Apurado ${formatBRL(
            recordPayload.totalCounted
          )} | Esperado ${formatBRL(recordPayload.expectedCashBalance)} | Diferença ${formatBRL(
            recordPayload.difference
          )}`,
          userName || userEmail || "Tesouraria"
        );
      }

      toast.success("Planilha de fechamento de caixa salva com sucesso!");
    } catch (err: any) {
      console.warn("Erro ao salvar no Firestore, mantendo cópia local:", err);
      const localId = `local_cc_${Date.now().toString(36)}`;
      const localItem: SavedCashClosing = {
        id: localId,
        ...recordPayload,
        localOnly: true,
      };
      const existingLocal = readLocalCashClosings();
      writeLocalCashClosings([localItem, ...existingLocal]);
      setSavedClosings((prev) => [localItem, ...prev]);
      toast.warning(
        "Conferência salva localmente neste dispositivo (sem escrita em nuvem no momento)."
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleLoadClosing = (item: SavedCashClosing) => {
    setCounts({ ...createEmptyCounts(), ...(item.counts || {}) });
    setClosingDate(item.date || getTodayLocalISO());
    setClosingLabel(item.label || "Conferência de Caixa");
    setResponsibleName(item.responsibleName || "Tesouraria");
    setOtherCashInput((item.otherCashTotal || 0).toFixed(2).replace(".", ","));
    setExpectedMode(item.expectedMode === "manual" ? "manual" : "system");
    setBankDeductedInput((item.bankBalanceDeducted || 0).toFixed(2).replace(".", ","));
    setManualExpectedInput((item.manualExpectedBalance || item.expectedCashBalance || 0).toFixed(2).replace(".", ","));
    setObservations(item.observations || "");
    setActiveTab("planilha");
    toast.success(`Conferência "${item.label}" carregada na planilha.`);
  };

  const handleDeleteClosing = async (item: SavedCashClosing) => {
    try {
      if (!item.localOnly && !item.id.startsWith("local_cc_")) {
        await deleteDoc(doc(db, "cash_closings", item.id));
      }
      const nextLocal = readLocalCashClosings().filter((i) => i.id !== item.id);
      writeLocalCashClosings(nextLocal);
      setSavedClosings((prev) => prev.filter((i) => i.id !== item.id));
      toast.success("Registro de conferência excluído.");
    } catch (err) {
      console.error("Erro ao excluir conferência:", err);
      toast.error("Não foi possível excluir o registro no banco de dados.");
    }
  };

  const buildPdfDocument = (snapshot?: SavedCashClosing) => {
    const targetCounts = snapshot ? snapshot.counts : counts;
    const targetDate = snapshot ? snapshot.date : closingDate;
    const targetLabel = snapshot ? snapshot.label : closingLabel;
    const targetBranchName = snapshot ? snapshot.branchName : branchName;
    const targetBranchId = snapshot ? snapshot.branchId : branchId;
    const targetResponsible = snapshot ? snapshot.responsibleName : responsibleName;
    const targetNotesTotal = snapshot ? snapshot.notesTotal : calculations.notesTotal;
    const targetCoinsTotal = snapshot ? snapshot.coinsTotal : calculations.coinsTotal;
    const targetOtherCash = snapshot ? snapshot.otherCashTotal : calculations.otherCashTotal;
    const targetTotalCounted = snapshot ? snapshot.totalCounted : calculations.totalCounted;
    const targetSystemBal = snapshot ? snapshot.systemCashBalance : systemCashBalance;
    const targetBankDeducted = snapshot ? snapshot.bankBalanceDeducted : calculations.bankBalanceDeducted;
    const targetExpected = snapshot ? snapshot.expectedCashBalance : calculations.expectedCashBalance;
    const targetDiff = snapshot ? snapshot.difference : calculations.difference;
    const targetStatus = snapshot ? snapshot.status : calculations.status;
    const targetObs = snapshot ? snapshot.observations : observations;
    const targetYearMonth = snapshot ? snapshot.yearMonth : yearMonth;

    const resolvedCfg = getResolvedReportChurchConfig(targetBranchId, branches);
    const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });

    const { nextY } = drawSafeChurchReportHeader(pdf, {
      title: "PLANILHA DE CONFERÊNCIA DE FECHAMENTO DE CAIXA",
      subtitle: `${targetLabel} | Data: ${formatLocalDateBR(targetDate)} | Competência: ${formatYearMonthDisplay(
        targetYearMonth
      )} | Responsável: ${targetResponsible}`,
      churchData: resolvedCfg,
      activeBranchId: targetBranchId,
      activeBranchName: targetBranchName,
    });

    const billRows = BILL_DENOMINATIONS.map((b) => {
      const q = Math.max(0, Math.floor(Number(targetCounts[b.key]) || 0));
      const sub = roundCurrency((q * b.cents) / 100);
      return [b.label, String(q), formatBRL(sub)];
    });
    billRows.push(["SUBTOTAL EM CÉDULAS", String(BILL_DENOMINATIONS.reduce((a, b) => a + (Math.max(0, Math.floor(Number(targetCounts[b.key]) || 0))), 0)), formatBRL(targetNotesTotal)]);

    const coinRows = COIN_DENOMINATIONS.map((c) => {
      const q = Math.max(0, Math.floor(Number(targetCounts[c.key]) || 0));
      const sub = roundCurrency((q * c.cents) / 100);
      return [c.label, String(q), formatBRL(sub)];
    });
    coinRows.push(["SUBTOTAL EM MOEDAS", String(COIN_DENOMINATIONS.reduce((a, c) => a + (Math.max(0, Math.floor(Number(targetCounts[c.key]) || 0))), 0)), formatBRL(targetCoinsTotal)]);

    // Tabela lado a lado: Cédulas (esquerda) e Moedas (direita)
    autoTable(pdf, {
      startY: nextY,
      margin: { left: 14, right: 110 },
      head: [["Cédulas (Notas)", "Qtd.", "Subtotal"]],
      body: billRows,
      theme: "grid",
      styles: { fontSize: 8.5, cellPadding: 2.2 },
      headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontStyle: "bold" },
      columnStyles: {
        0: { cellWidth: 30 },
        1: { cellWidth: 20, halign: "center" },
        2: { cellWidth: 36, halign: "right" },
      },
      didParseCell: (data) => {
        if (data.row.index === billRows.length - 1 && data.section === "body") {
          data.cell.styles.fontStyle = "bold";
          data.cell.styles.fillColor = [241, 245, 249];
        }
      },
    });
    const billsEndY = (pdf as any).lastAutoTable.finalY || nextY + 60;

    autoTable(pdf, {
      startY: nextY,
      margin: { left: 108, right: 14 },
      head: [["Moedas", "Qtd.", "Subtotal"]],
      body: coinRows,
      theme: "grid",
      styles: { fontSize: 8.5, cellPadding: 2.2 },
      headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontStyle: "bold" },
      columnStyles: {
        0: { cellWidth: 30 },
        1: { cellWidth: 20, halign: "center" },
        2: { cellWidth: 38, halign: "right" },
      },
      didParseCell: (data) => {
        if (data.row.index === coinRows.length - 1 && data.section === "body") {
          data.cell.styles.fontStyle = "bold";
          data.cell.styles.fillColor = [241, 245, 249];
        }
      },
    });
    const coinsEndY = (pdf as any).lastAutoTable.finalY || nextY + 55;

    const summaryStartY = Math.max(billsEndY, coinsEndY) + 7;
    const statusText =
      targetStatus === "conferido"
        ? "CONFERIDO EXATO (SEM DIFERENÇA)"
        : targetStatus === "sobra"
        ? `SOBRA DE CAIXA (+ ${formatBRL(targetDiff)})`
        : `FALTA DE CAIXA (${formatBRL(targetDiff)})`;

    const summaryRows: string[][] = [
      ["Total em Cédulas (Notas)", formatBRL(targetNotesTotal)],
      ["Total em Moedas", formatBRL(targetCoinsTotal)],
      ["Outros Valores Físicos (Cheques / Vales / Fundo)", formatBRL(targetOtherCash)],
      ["TOTAL APURADO NO CAIXA FÍSICO", formatBRL(targetTotalCounted)],
      ["Saldo Geral no Sistema (" + formatYearMonthDisplay(targetYearMonth) + ")", formatBRL(targetSystemBal)],
    ];

    if (expectedMode === "system" && targetBankDeducted > 0) {
      summaryRows.push(["(-) Saldo em Conta Bancária / Pix (não físico)", formatBRL(targetBankDeducted)]);
    }

    summaryRows.push(["SALDO ESPERADO EM ESPÉCIE", formatBRL(targetExpected)]);
    summaryRows.push(["RESULTADO DA CONFERÊNCIA (DIFERENÇA)", `${formatBRL(targetDiff)} — ${statusText}`]);

    autoTable(pdf, {
      startY: summaryStartY,
      margin: { left: 14, right: 14 },
      head: [["Apuramento e Conciliação de Caixa", "Valor / Situação"]],
      body: summaryRows,
      theme: "grid",
      styles: { fontSize: 9, cellPadding: 2.6 },
      headStyles: { fillColor: [30, 41, 59], textColor: [255, 255, 255], fontStyle: "bold" },
      columnStyles: {
        0: { cellWidth: 112 },
        1: { cellWidth: 70, halign: "right", fontStyle: "bold" },
      },
      didParseCell: (data) => {
        if (data.section !== "body") return;
        if (data.row.index === 3 || data.row.index === summaryRows.length - 2) {
          data.cell.styles.fontStyle = "bold";
          data.cell.styles.fillColor = [241, 245, 249];
        }
        if (data.row.index === summaryRows.length - 1) {
          data.cell.styles.fontStyle = "bold";
          if (targetStatus === "conferido") {
            data.cell.styles.fillColor = [220, 252, 231];
            data.cell.styles.textColor = [22, 101, 52];
          } else if (targetStatus === "sobra") {
            data.cell.styles.fillColor = [254, 243, 199];
            data.cell.styles.textColor = [146, 64, 14];
          } else {
            data.cell.styles.fillColor = [254, 226, 226];
            data.cell.styles.textColor = [153, 27, 27];
          }
        }
      },
    });

    let afterSummaryY = ((pdf as any).lastAutoTable.finalY || summaryStartY + 50) + 6;
    if (targetObs && targetObs.trim()) {
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(8.5);
      pdf.setTextColor(30, 41, 59);
      pdf.text("Observações:", 14, afterSummaryY);
      pdf.setFont("helvetica", "normal");
      const obsLines = pdf.splitTextToSize(targetObs.trim(), 182);
      pdf.text(obsLines, 14, afterSummaryY + 4.5);
      afterSummaryY += 6 + obsLines.length * 4;
    }

    drawFinancialReportSignatures(pdf, resolvedCfg, Math.max(afterSummaryY + 6, 225), {
      closingDate: formatLocalDateBR(targetDate),
      showClosingDate: true,
      branchId: targetBranchId,
    });

    return pdf;
  };

  const handleExportPdf = (snapshot?: SavedCashClosing) => {
    try {
      const pdf = buildPdfDocument(snapshot);
      const safeDate = (snapshot?.date || closingDate || getTodayLocalISO()).replace(/[^\d-]/g, "");
      pdf.save(`conferencia_fechamento_caixa_${safeDate}.pdf`);
      toast.success("PDF A4 da conferência de caixa gerado com sucesso!");
    } catch (err) {
      console.error("Erro ao gerar PDF da conferência de caixa:", err);
      toast.error("Não foi possível gerar o PDF da conferência.");
    }
  };

  const handleExportExcel = () => {
    try {
      const wb = XLSX.utils.book_new();
      const sheetRows: any[][] = [
        [churchConfig?.nome || "IGREJA", "", "", ""],
        ["PLANILHA DE CONFERÊNCIA DE FECHAMENTO DE CAIXA", "", "", ""],
        [`Congregação: ${branchName}`, `Competência: ${formatYearMonthDisplay(yearMonth)}`, `Data: ${formatLocalDateBR(closingDate)}`, `Responsável: ${responsibleName}`],
        [],
        ["TIPO", "DENOMINAÇÃO", "QUANTIDADE", "SUBTOTAL (R$)"],
        ...BILL_DENOMINATIONS.map((b) => {
          const q = Math.max(0, Math.floor(Number(counts[b.key]) || 0));
          return ["Cédula", b.label, q, roundCurrency((q * b.cents) / 100)];
        }),
        ["SUBTOTAL CÉDULAS", "", calculations.billsQty, calculations.notesTotal],
        [],
        ...COIN_DENOMINATIONS.map((c) => {
          const q = Math.max(0, Math.floor(Number(counts[c.key]) || 0));
          return ["Moeda", c.label, q, roundCurrency((q * c.cents) / 100)];
        }),
        ["SUBTOTAL MOEDAS", "", calculations.coinsQty, calculations.coinsTotal],
        [],
        ["APURAMENTO DO CAIXA", "", "", "VALOR (R$)"],
        ["Total em Cédulas (Notas)", "", "", calculations.notesTotal],
        ["Total em Moedas", "", "", calculations.coinsTotal],
        ["Outros Valores Físicos (Cheques / Vales / Fundo)", "", "", calculations.otherCashTotal],
        ["TOTAL APURADO EM CAIXA", "", "", calculations.totalCounted],
        ["Saldo Geral no Sistema", "", "", systemCashBalance],
        ["(-) Valor em Banco / Pix (se deduzido)", "", "", expectedMode === "system" ? calculations.bankBalanceDeducted : 0],
        ["SALDO ESPERADO EM ESPÉCIE", "", "", calculations.expectedCashBalance],
        ["DIFERENÇA (APURADO - ESPERADO)", "", calculations.status.toUpperCase(), calculations.difference],
      ];

      if (observations.trim()) {
        sheetRows.push([], ["Observações", observations.trim()]);
      }

      const ws = XLSX.utils.aoa_to_sheet(sheetRows);
      ws["!cols"] = [{ wch: 36 }, { wch: 24 }, { wch: 16 }, { wch: 18 }];
      XLSX.utils.book_append_sheet(wb, ws, "Fechamento de Caixa");
      const wbout = XLSX.write(wb, { bookType: "xlsx", type: "array" });
      const blob = new Blob([wbout], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });
      saveAs(blob, `planilha_fechamento_caixa_${closingDate || getTodayLocalISO()}.xlsx`);
      toast.success("Planilha Excel (.xlsx) exportada com sucesso!");
    } catch (err) {
      console.error("Erro ao exportar Excel:", err);
      toast.error("Não foi possível exportar a planilha Excel.");
    }
  };

  const handlePrintSheet = () => {
    const ok = printDocument({
      elementId: "cash-closing-print-sheet",
      title: `Conferência de Fechamento de Caixa — ${branchName}`,
      orientation: "portrait",
    });
    if (ok) {
      toast.success("Diálogo de impressão aberto!");
    }
  };

  const churchLogoUrl = useMemo(() => {
    const explicit = churchConfig?.logoDataUrl;
    if (explicit && !isFallbackDefaultLogo(explicit)) return explicit;
    return getRegisteredChurchLogo(branchId);
  }, [churchConfig?.logoDataUrl, branchId]);

  const statusText =
    calculations.status === "conferido"
      ? "Conferido Exato (Sem Diferença)"
      : calculations.status === "sobra"
      ? `Sobra de Caixa (+ ${formatBRL(calculations.difference)})`
      : `Falta de Caixa (${formatBRL(calculations.difference)})`;

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="w-[96vw] max-w-6xl max-h-[92vh] overflow-y-auto p-4 sm:p-6 rounded-2xl">
        <DialogHeader className="border-b border-border pb-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <DialogTitle className="text-lg sm:text-xl font-bold flex items-center gap-2 text-foreground">
                <Banknote className="h-5 w-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                Planilha de Conferência de Fechamento de Caixa
              </DialogTitle>
              <DialogDescription className="text-xs sm:text-sm text-muted-foreground mt-0.5 flex flex-wrap items-center gap-x-2">
                <span className="inline-flex items-center gap-1 font-medium text-foreground/90">
                  <Building2 className="h-3.5 w-3.5" /> {branchName}
                </span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1">
                  <Calendar className="h-3.5 w-3.5" /> Competência: {formatYearMonthDisplay(yearMonth)}
                </span>
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <Tabs
          value={activeTab}
          onValueChange={(v) => setActiveTab(v as "planilha" | "historico")}
          className="w-full mt-1"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
            <TabsList className="grid grid-cols-2 w-full sm:w-auto sm:min-w-[340px]">
              <TabsTrigger value="planilha" className="text-xs sm:text-sm font-medium gap-1.5">
                <Banknote className="h-4 w-4" />
                Planilha de Contagem
              </TabsTrigger>
              <TabsTrigger value="historico" className="text-xs sm:text-sm font-medium gap-1.5">
                <History className="h-4 w-4" />
                Histórico Salvo ({savedClosings.length})
              </TabsTrigger>
            </TabsList>

            {activeTab === "planilha" && (
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleResetCounts}
                  className="h-8 text-xs"
                >
                  <RotateCcw className="h-3.5 w-3.5 mr-1.5" />
                  Zerar Contagem
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleExportExcel}
                  className="h-8 text-xs"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5 mr-1.5 text-emerald-600" />
                  Excel (.xlsx)
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handlePrintSheet}
                  className="h-8 text-xs"
                >
                  <Printer className="h-3.5 w-3.5 mr-1.5" />
                  Imprimir
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => handleExportPdf()}
                  className="h-8 text-xs"
                >
                  <FileText className="h-3.5 w-3.5 mr-1.5 text-primary" />
                  PDF A4
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={handleSaveClosing}
                  disabled={isSaving}
                  className="h-8 text-xs bg-emerald-600 hover:bg-emerald-700 text-white"
                >
                  {isSaving ? (
                    <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                  ) : (
                    <Save className="h-3.5 w-3.5 mr-1.5" />
                  )}
                  Salvar Conferência
                </Button>
              </div>
            )}
          </div>

          <TabsContent value="planilha" className="space-y-4 mt-0">
            {/* Cabeçalho de Identificação da Conferência */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 p-3 rounded-xl border border-border bg-muted/30">
              <div className="sm:col-span-2 space-y-1">
                <Label htmlFor="cc-label" className="text-xs font-medium text-muted-foreground">
                  Identificação do Fechamento / Culto
                </Label>
                <Input
                  id="cc-label"
                  value={closingLabel}
                  onChange={(e) => setClosingLabel(e.target.value)}
                  placeholder="Ex: Fechamento de Caixa — Culto Domingo Noite"
                  className="h-9 text-xs sm:text-sm bg-background"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="cc-date" className="text-xs font-medium text-muted-foreground">
                  Data da Conferência
                </Label>
                <Input
                  id="cc-date"
                  type="date"
                  value={closingDate}
                  onChange={(e) => setClosingDate(e.target.value)}
                  className="h-9 text-xs sm:text-sm bg-background"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="cc-resp" className="text-xs font-medium text-muted-foreground">
                  Responsável / Tesoureiro
                </Label>
                <Input
                  id="cc-resp"
                  value={responsibleName}
                  onChange={(e) => setResponsibleName(e.target.value)}
                  placeholder="Nome do tesoureiro"
                  className="h-9 text-xs sm:text-sm bg-background"
                />
              </div>
            </div>

            {/* Grade de Planilhas Lado a Lado: Cédulas & Moedas */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Planilha de Cédulas */}
              <div className="rounded-xl border border-border overflow-hidden bg-card">
                <div className="flex items-center justify-between px-3.5 py-2.5 bg-muted/50 border-b border-border">
                  <div className="flex items-center gap-2">
                    <Banknote className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                    <h3 className="text-sm font-semibold text-foreground">
                      Cédulas (Notas)
                    </h3>
                  </div>
                  <span className="text-xs font-mono tabular-nums text-muted-foreground">
                    {calculations.billsQty} un. ·{" "}
                    <strong className="text-foreground">{formatBRL(calculations.notesTotal)}</strong>
                  </span>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-xs sm:text-sm border-collapse">
                    <thead>
                      <tr className="border-b border-border bg-muted/20 text-[11px] uppercase tracking-wide text-muted-foreground">
                        <th className="text-left py-2 px-3 font-semibold">Cédula</th>
                        <th className="text-center py-2 px-2 font-semibold">Quantidade</th>
                        <th className="text-right py-2 px-3 font-semibold">Subtotal</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/70">
                      {BILL_DENOMINATIONS.map((bill) => {
                        const qty = Math.max(0, Math.floor(Number(counts[bill.key]) || 0));
                        const subtotal = roundCurrency((qty * bill.cents) / 100);
                        return (
                          <tr
                            key={bill.key}
                            className="hover:bg-muted/30 transition-colors"
                          >
                            <td className="py-1.5 px-3 font-medium font-mono tabular-nums text-foreground whitespace-nowrap">
                              {bill.label}
                            </td>
                            <td className="py-1.5 px-2">
                              <div className="flex items-center justify-center gap-1">
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="icon"
                                  onClick={() => adjustDenominationQty(bill.key, -1)}
                                  className="h-7 w-7 shrink-0"
                                  aria-label={`Diminuir 1 nota de ${bill.label}`}
                                >
                                  <Minus className="h-3 w-3" />
                                </Button>
                                <Input
                                  type="number"
                                  min={0}
                                  step={1}
                                  inputMode="numeric"
                                  value={qty === 0 ? "" : qty}
                                  placeholder="0"
                                  onChange={(e) =>
                                    setDenominationQty(bill.key, Number(e.target.value))
                                  }
                                  aria-label={`Quantidade de cédulas de ${bill.label}`}
                                  className="h-7 w-16 text-center font-mono tabular-nums text-xs px-1.5 bg-background"
                                />
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="icon"
                                  onClick={() => adjustDenominationQty(bill.key, 1)}
                                  className="h-7 w-7 shrink-0"
                                  aria-label={`Adicionar 1 nota de ${bill.label}`}
                                >
                                  <Plus className="h-3 w-3" />
                                </Button>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => adjustDenominationQty(bill.key, 5)}
                                  className="h-7 px-1.5 text-[11px] font-mono text-muted-foreground hover:text-foreground hidden sm:inline-flex"
                                  title="Somar +5"
                                >
                                  +5
                                </Button>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => adjustDenominationQty(bill.key, 10)}
                                  className="h-7 px-1.5 text-[11px] font-mono text-muted-foreground hover:text-foreground hidden sm:inline-flex"
                                  title="Somar +10"
                                >
                                  +10
                                </Button>
                              </div>
                            </td>
                            <td className="py-1.5 px-3 text-right font-mono tabular-nums font-medium text-foreground whitespace-nowrap">
                              {formatBRL(subtotal)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                    <tfoot>
                      <tr className="border-t border-border bg-muted/40 font-semibold">
                        <td className="py-2 px-3 text-xs uppercase tracking-wide text-foreground">
                          Total em Cédulas
                        </td>
                        <td className="py-2 px-2 text-center font-mono tabular-nums text-xs text-muted-foreground">
                          {calculations.billsQty} notas
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                          {formatBRL(calculations.notesTotal)}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>

              {/* Planilha de Moedas */}
              <div className="rounded-xl border border-border overflow-hidden bg-card flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between px-3.5 py-2.5 bg-muted/50 border-b border-border">
                    <div className="flex items-center gap-2">
                      <Coins className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                      <h3 className="text-sm font-semibold text-foreground">Moedas</h3>
                    </div>
                    <span className="text-xs font-mono tabular-nums text-muted-foreground">
                      {calculations.coinsQty} un. ·{" "}
                      <strong className="text-foreground">{formatBRL(calculations.coinsTotal)}</strong>
                    </span>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-xs sm:text-sm border-collapse">
                      <thead>
                        <tr className="border-b border-border bg-muted/20 text-[11px] uppercase tracking-wide text-muted-foreground">
                          <th className="text-left py-2 px-3 font-semibold">Moeda</th>
                          <th className="text-center py-2 px-2 font-semibold">Quantidade</th>
                          <th className="text-right py-2 px-3 font-semibold">Subtotal</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/70">
                        {COIN_DENOMINATIONS.map((coin) => {
                          const qty = Math.max(0, Math.floor(Number(counts[coin.key]) || 0));
                          const subtotal = roundCurrency((qty * coin.cents) / 100);
                          return (
                            <tr
                              key={coin.key}
                              className="hover:bg-muted/30 transition-colors"
                            >
                              <td className="py-1.5 px-3 font-medium font-mono tabular-nums text-foreground whitespace-nowrap">
                                {coin.label}
                              </td>
                              <td className="py-1.5 px-2">
                                <div className="flex items-center justify-center gap-1">
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="icon"
                                    onClick={() => adjustDenominationQty(coin.key, -1)}
                                    className="h-7 w-7 shrink-0"
                                    aria-label={`Diminuir 1 moeda de ${coin.label}`}
                                  >
                                    <Minus className="h-3 w-3" />
                                  </Button>
                                  <Input
                                    type="number"
                                    min={0}
                                    step={1}
                                    inputMode="numeric"
                                    value={qty === 0 ? "" : qty}
                                    placeholder="0"
                                    onChange={(e) =>
                                      setDenominationQty(coin.key, Number(e.target.value))
                                    }
                                    aria-label={`Quantidade de moedas de ${coin.label}`}
                                    className="h-7 w-16 text-center font-mono tabular-nums text-xs px-1.5 bg-background"
                                  />
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="icon"
                                    onClick={() => adjustDenominationQty(coin.key, 1)}
                                    className="h-7 w-7 shrink-0"
                                    aria-label={`Adicionar 1 moeda de ${coin.label}`}
                                  >
                                    <Plus className="h-3 w-3" />
                                  </Button>
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => adjustDenominationQty(coin.key, 5)}
                                    className="h-7 px-1.5 text-[11px] font-mono text-muted-foreground hover:text-foreground hidden sm:inline-flex"
                                    title="Somar +5"
                                  >
                                    +5
                                  </Button>
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => adjustDenominationQty(coin.key, 10)}
                                    className="h-7 px-1.5 text-[11px] font-mono text-muted-foreground hover:text-foreground hidden sm:inline-flex"
                                    title="Somar +10"
                                  >
                                    +10
                                  </Button>
                                </div>
                              </td>
                              <td className="py-1.5 px-3 text-right font-mono tabular-nums font-medium text-foreground whitespace-nowrap">
                                {formatBRL(subtotal)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="border-t border-border bg-muted/40 px-3 py-2 flex items-center justify-between font-semibold text-xs sm:text-sm">
                  <span className="uppercase tracking-wide text-xs text-foreground">
                    Total em Moedas
                  </span>
                  <span className="font-mono tabular-nums text-xs text-muted-foreground">
                    {calculations.coinsQty} moedas
                  </span>
                  <span className="font-mono tabular-nums text-amber-700 dark:text-amber-400">
                    {formatBRL(calculations.coinsTotal)}
                  </span>
                </div>
              </div>
            </div>

            {/* Apuramento e Conciliação do Saldo do Caixa */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              {/* Ajustes e Parâmetros da Conferência */}
              <div className="lg:col-span-5 rounded-xl border border-border bg-card p-3.5 space-y-3">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Ajustes de Conciliação
                </h3>

                <div className="space-y-1">
                  <Label htmlFor="cc-other-cash" className="text-xs font-medium">
                    Outros Valores Físicos no Caixa (Cheques / Vales / Troco R$)
                  </Label>
                  <Input
                    id="cc-other-cash"
                    value={otherCashInput}
                    onChange={(e) => setOtherCashInput(e.target.value)}
                    placeholder="0,00"
                    className="h-9 font-mono tabular-nums text-sm"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-medium">Base do Saldo Esperado</Label>
                  <div className="grid grid-cols-2 gap-2">
                    <Button
                      type="button"
                      variant={expectedMode === "system" ? "default" : "outline"}
                      size="sm"
                      onClick={() => setExpectedMode("system")}
                      className="h-8 text-xs"
                    >
                      Saldo do Sistema
                    </Button>
                    <Button
                      type="button"
                      variant={expectedMode === "manual" ? "default" : "outline"}
                      size="sm"
                      onClick={() => setExpectedMode("manual")}
                      className="h-8 text-xs"
                    >
                      Informar Manualmente
                    </Button>
                  </div>
                </div>

                {expectedMode === "system" ? (
                  <div className="space-y-1">
                    <Label htmlFor="cc-bank-deduct" className="text-xs font-medium">
                      (-) Saldo em Conta Bancária / Pix (a deduzir do sistema)
                    </Label>
                    <Input
                      id="cc-bank-deduct"
                      value={bankDeductedInput}
                      onChange={(e) => setBankDeductedInput(e.target.value)}
                      placeholder="0,00"
                      className="h-9 font-mono tabular-nums text-sm"
                    />
                    <p className="text-[11px] text-muted-foreground">
                      Útil quando parte do saldo do mês ({formatBRL(systemCashBalance)}) está em banco/Pix e não em dinheiro físico.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-1">
                    <Label htmlFor="cc-manual-expected" className="text-xs font-medium">
                      Saldo Esperado em Espécie (R$)
                    </Label>
                    <Input
                      id="cc-manual-expected"
                      value={manualExpectedInput}
                      onChange={(e) => setManualExpectedInput(e.target.value)}
                      placeholder="0,00"
                      className="h-9 font-mono tabular-nums text-sm"
                    />
                    <p className="text-[11px] text-muted-foreground">
                      Ex.: total em dinheiro arrecadado no culto ou saldo físico esperado no cofre.
                    </p>
                  </div>
                )}

                <div className="space-y-1">
                  <Label htmlFor="cc-obs" className="text-xs font-medium">
                    Observações / Justificativa de Diferença
                  </Label>
                  <Textarea
                    id="cc-obs"
                    value={observations}
                    onChange={(e) => setObservations(e.target.value)}
                    rows={2}
                    placeholder="Anote detalhes de moedas separadas, sangrias ou justificativas..."
                    className="text-xs resize-none"
                  />
                </div>
              </div>

              {/* Quadro Resumo de Apuramento */}
              <div className="lg:col-span-7 rounded-xl border border-border overflow-hidden bg-card flex flex-col justify-between">
                <div>
                  <div className="px-4 py-2.5 bg-muted/50 border-b border-border flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-foreground">
                      Apuramento Final do Saldo do Caixa
                    </h3>
                    <span className="text-xs text-muted-foreground font-mono tabular-nums">
                      Ant.: {formatBRL(saldoAnterior)} · Ent.: {formatBRL(totalEntradas)} · Saídas: {formatBRL(totalSaidas)}
                    </span>
                  </div>

                  <table className="w-full text-xs sm:text-sm border-collapse">
                    <tbody className="divide-y divide-border/70">
                      <tr>
                        <td className="py-2.5 px-4 text-muted-foreground">
                          Subtotal em Cédulas ({calculations.billsQty} notas)
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums font-medium text-foreground">
                          {formatBRL(calculations.notesTotal)}
                        </td>
                      </tr>
                      <tr>
                        <td className="py-2.5 px-4 text-muted-foreground">
                          Subtotal em Moedas ({calculations.coinsQty} moedas)
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums font-medium text-foreground">
                          {formatBRL(calculations.coinsTotal)}
                        </td>
                      </tr>
                      <tr>
                        <td className="py-2.5 px-4 text-muted-foreground">
                          Outros Valores Físicos (Cheques / Vales / Fundo)
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums font-medium text-foreground">
                          {formatBRL(calculations.otherCashTotal)}
                        </td>
                      </tr>
                      <tr className="bg-muted/30 font-semibold">
                        <td className="py-2.5 px-4 text-foreground">
                          Total Apurado no Caixa Físico
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-base text-foreground">
                          {formatBRL(calculations.totalCounted)}
                        </td>
                      </tr>
                      <tr>
                        <td className="py-2.5 px-4 text-muted-foreground">
                          {expectedMode === "system"
                            ? `Saldo Esperado (${formatBRL(systemCashBalance)} sistema${
                                calculations.bankBalanceDeducted > 0
                                  ? ` - ${formatBRL(calculations.bankBalanceDeducted)} banco`
                                  : ""
                              })`
                            : "Saldo Esperado Informado Manualmente"}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums font-medium text-foreground">
                          {formatBRL(calculations.expectedCashBalance)}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                {/* Barra de Resultado (Diferença) com ícone + texto explícito */}
                <div
                  className={
                    calculations.status === "conferido"
                      ? "px-4 py-3.5 border-t border-emerald-200 dark:border-emerald-900 bg-emerald-50/80 dark:bg-emerald-950/40 flex flex-wrap items-center justify-between gap-2"
                      : calculations.status === "sobra"
                      ? "px-4 py-3.5 border-t border-amber-200 dark:border-amber-900 bg-amber-50/80 dark:bg-amber-950/40 flex flex-wrap items-center justify-between gap-2"
                      : "px-4 py-3.5 border-t border-red-200 dark:border-red-900 bg-red-50/80 dark:bg-red-950/40 flex flex-wrap items-center justify-between gap-2"
                  }
                >
                  <div className="flex items-center gap-2.5">
                    {calculations.status === "conferido" ? (
                      <CheckCircle2 className="h-5 w-5 text-emerald-700 dark:text-emerald-400 shrink-0" />
                    ) : calculations.status === "sobra" ? (
                      <TrendingUp className="h-5 w-5 text-amber-700 dark:text-amber-400 shrink-0" />
                    ) : (
                      <AlertTriangle className="h-5 w-5 text-red-700 dark:text-red-400 shrink-0" />
                    )}
                    <div>
                      <p className="text-[11px] uppercase tracking-wide font-semibold text-muted-foreground">
                        Resultado da Conferência
                      </p>
                      <p
                        className={
                          calculations.status === "conferido"
                            ? "text-sm font-bold text-emerald-800 dark:text-emerald-300"
                            : calculations.status === "sobra"
                            ? "text-sm font-bold text-amber-800 dark:text-amber-300"
                            : "text-sm font-bold text-red-800 dark:text-red-300"
                        }
                      >
                        {statusText}
                      </p>
                    </div>
                  </div>

                  <div className="text-right">
                    <p className="text-[11px] uppercase tracking-wide font-semibold text-muted-foreground">
                      Diferença
                    </p>
                    <p
                      className={
                        calculations.status === "conferido"
                          ? "text-lg font-bold font-mono tabular-nums text-emerald-800 dark:text-emerald-300"
                          : calculations.status === "sobra"
                          ? "text-lg font-bold font-mono tabular-nums text-amber-800 dark:text-amber-300"
                          : "text-lg font-bold font-mono tabular-nums text-red-800 dark:text-red-300"
                      }
                    >
                      {calculations.difference > 0 ? "+" : ""}
                      {formatBRL(calculations.difference)}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </TabsContent>

          <TabsContent value="historico" className="mt-0">
            <div className="rounded-xl border border-border overflow-hidden bg-card">
              <div className="flex items-center justify-between px-4 py-2.5 bg-muted/40 border-b border-border">
                <h3 className="text-sm font-semibold text-foreground">
                  Conferências de Caixa Registradas
                </h3>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={loadHistory}
                  disabled={isLoadingHistory}
                  className="h-7 text-xs"
                >
                  {isLoadingHistory ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" />
                  ) : null}
                  Atualizar Lista
                </Button>
              </div>

              {isLoadingHistory ? (
                <div className="p-8 text-center text-sm text-muted-foreground">
                  Carregando conferências salvas...
                </div>
              ) : savedClosings.length === 0 ? (
                <div className="p-8 text-center space-y-2">
                  <p className="text-sm font-medium text-foreground">
                    Nenhuma conferência de caixa salva ainda para esta congregação.
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Preencha as quantidades de cédulas e moedas na planilha e clique em "Salvar Conferência".
                  </p>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setActiveTab("planilha")}
                    className="mt-2 text-xs"
                  >
                    Voltar para a Planilha
                  </Button>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs sm:text-sm border-collapse">
                    <thead>
                      <tr className="border-b border-border bg-muted/20 text-[11px] uppercase tracking-wide text-muted-foreground">
                        <th className="text-left py-2.5 px-3 font-semibold">Data</th>
                        <th className="text-left py-2.5 px-3 font-semibold">Identificação</th>
                        <th className="text-left py-2.5 px-3 font-semibold">Responsável</th>
                        <th className="text-right py-2.5 px-3 font-semibold">Apurado</th>
                        <th className="text-right py-2.5 px-3 font-semibold">Esperado</th>
                        <th className="text-right py-2.5 px-3 font-semibold">Situação</th>
                        <th className="text-right py-2.5 px-3 font-semibold">Ações</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/70">
                      {savedClosings.map((item) => (
                        <tr key={item.id} className="hover:bg-muted/30 transition-colors">
                          <td className="py-2.5 px-3 font-mono tabular-nums whitespace-nowrap">
                            {formatLocalDateBR(item.date)}
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="font-medium text-foreground">{item.label}</div>
                            <div className="text-[11px] text-muted-foreground">
                              {item.branchName} · Cédulas {formatBRL(item.notesTotal)} · Moedas{" "}
                              {formatBRL(item.coinsTotal)}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-muted-foreground">
                            {item.responsibleName}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-foreground whitespace-nowrap">
                            {formatBRL(item.totalCounted)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-muted-foreground whitespace-nowrap">
                            {formatBRL(item.expectedCashBalance)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                            <span
                              className={
                                item.status === "conferido"
                                  ? "font-semibold text-emerald-700 dark:text-emerald-400"
                                  : item.status === "sobra"
                                  ? "font-semibold text-amber-700 dark:text-amber-400"
                                  : "font-semibold text-red-700 dark:text-red-400"
                              }
                            >
                              {item.status === "conferido"
                                ? "Conferido"
                                : item.status === "sobra"
                                ? `Sobra +${formatBRL(item.difference)}`
                                : `Falta ${formatBRL(item.difference)}`}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => handleLoadClosing(item)}
                                className="h-7 px-2 text-xs"
                                title="Abrir na planilha"
                              >
                                <FolderOpen className="h-3.5 w-3.5 mr-1" />
                                Abrir
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => handleExportPdf(item)}
                                className="h-7 px-2 text-xs"
                                title="Baixar PDF A4"
                              >
                                <FileText className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => handleDeleteClosing(item)}
                                className="h-7 px-2 text-xs text-destructive hover:text-destructive"
                                title="Excluir registro"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </TabsContent>
        </Tabs>

        {/* Área oculta formatada para impressão nativa A4 via printDocument */}
        <div className="hidden">
          <div id="cash-closing-print-sheet" className="print-page bg-white text-slate-900 p-8">
            <div className="space-y-4">
              <div className="flex items-center gap-4 border-b-2 border-slate-900 pb-3">
                {churchLogoUrl && (
                  <img
                    src={churchLogoUrl}
                    alt="Logo da Igreja"
                    className="h-14 w-14 object-contain shrink-0"
                  />
                )}
                <div className="min-w-0 flex-1">
                  <h1 className="text-base font-bold uppercase text-slate-900">
                    {churchConfig?.nome || "IGREJA"} — {branchName}
                  </h1>
                  <p className="text-xs text-slate-600">
                    {churchConfig?.endereco ? `${churchConfig.endereco} · ` : ""}
                    {churchConfig?.cidade || ""}
                    {churchConfig?.cnpj ? ` · CNPJ: ${churchConfig.cnpj}` : ""}
                  </p>
                  <p className="text-xs font-bold uppercase text-slate-800 mt-1">
                    Planilha de Conferência de Fechamento de Caixa
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 text-xs border border-slate-300 rounded p-2.5 bg-slate-50">
                <div>
                  <strong>Identificação:</strong> {closingLabel}
                </div>
                <div>
                  <strong>Data:</strong> {formatLocalDateBR(closingDate)} ({formatYearMonthDisplay(yearMonth)})
                </div>
                <div>
                  <strong>Responsável:</strong> {responsibleName}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <table className="w-full text-xs border-collapse border border-slate-300">
                  <thead>
                    <tr className="bg-slate-900 text-white">
                      <th className="text-left p-1.5 border border-slate-300">Cédula</th>
                      <th className="text-center p-1.5 border border-slate-300">Qtd.</th>
                      <th className="text-right p-1.5 border border-slate-300">Subtotal</th>
                    </tr>
                  </thead>
                  <tbody>
                    {BILL_DENOMINATIONS.map((b) => {
                      const q = Math.max(0, Math.floor(Number(counts[b.key]) || 0));
                      return (
                        <tr key={b.key}>
                          <td className="p-1.5 border border-slate-300 font-mono">{b.label}</td>
                          <td className="p-1.5 border border-slate-300 text-center font-mono">{q}</td>
                          <td className="p-1.5 border border-slate-300 text-right font-mono">
                            {formatBRL(roundCurrency((q * b.cents) / 100))}
                          </td>
                        </tr>
                      );
                    })}
                    <tr className="bg-slate-100 font-bold">
                      <td className="p-1.5 border border-slate-300">SUBTOTAL CÉDULAS</td>
                      <td className="p-1.5 border border-slate-300 text-center font-mono">
                        {calculations.billsQty}
                      </td>
                      <td className="p-1.5 border border-slate-300 text-right font-mono">
                        {formatBRL(calculations.notesTotal)}
                      </td>
                    </tr>
                  </tbody>
                </table>

                <table className="w-full text-xs border-collapse border border-slate-300">
                  <thead>
                    <tr className="bg-slate-900 text-white">
                      <th className="text-left p-1.5 border border-slate-300">Moeda</th>
                      <th className="text-center p-1.5 border border-slate-300">Qtd.</th>
                      <th className="text-right p-1.5 border border-slate-300">Subtotal</th>
                    </tr>
                  </thead>
                  <tbody>
                    {COIN_DENOMINATIONS.map((c) => {
                      const q = Math.max(0, Math.floor(Number(counts[c.key]) || 0));
                      return (
                        <tr key={c.key}>
                          <td className="p-1.5 border border-slate-300 font-mono">{c.label}</td>
                          <td className="p-1.5 border border-slate-300 text-center font-mono">{q}</td>
                          <td className="p-1.5 border border-slate-300 text-right font-mono">
                            {formatBRL(roundCurrency((q * c.cents) / 100))}
                          </td>
                        </tr>
                      );
                    })}
                    <tr className="bg-slate-100 font-bold">
                      <td className="p-1.5 border border-slate-300">SUBTOTAL MOEDAS</td>
                      <td className="p-1.5 border border-slate-300 text-center font-mono">
                        {calculations.coinsQty}
                      </td>
                      <td className="p-1.5 border border-slate-300 text-right font-mono">
                        {formatBRL(calculations.coinsTotal)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <table className="w-full text-xs border-collapse border border-slate-300">
                <thead>
                  <tr className="bg-slate-800 text-white">
                    <th className="text-left p-2 border border-slate-300">Resumo do Apuramento</th>
                    <th className="text-right p-2 border border-slate-300">Valor</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td className="p-1.5 border border-slate-300">Total em Cédulas + Moedas</td>
                    <td className="p-1.5 border border-slate-300 text-right font-mono">
                      {formatBRL(calculations.cashSpeciesTotal)}
                    </td>
                  </tr>
                  <tr>
                    <td className="p-1.5 border border-slate-300">Outros Valores Físicos (Cheques / Vales / Fundo)</td>
                    <td className="p-1.5 border border-slate-300 text-right font-mono">
                      {formatBRL(calculations.otherCashTotal)}
                    </td>
                  </tr>
                  <tr className="bg-slate-100 font-bold">
                    <td className="p-1.5 border border-slate-300">TOTAL APURADO EM CAIXA</td>
                    <td className="p-1.5 border border-slate-300 text-right font-mono">
                      {formatBRL(calculations.totalCounted)}
                    </td>
                  </tr>
                  <tr>
                    <td className="p-1.5 border border-slate-300">Saldo Esperado em Espécie</td>
                    <td className="p-1.5 border border-slate-300 text-right font-mono">
                      {formatBRL(calculations.expectedCashBalance)}
                    </td>
                  </tr>
                  <tr className="bg-slate-100 font-bold">
                    <td className="p-2 border border-slate-300">RESULTADO DA CONFERÊNCIA</td>
                    <td className="p-2 border border-slate-300 text-right font-mono">
                      {formatBRL(calculations.difference)} — {statusText}
                    </td>
                  </tr>
                </tbody>
              </table>

              {observations.trim() && (
                <div className="text-xs border border-slate-300 rounded p-2">
                  <strong>Observações:</strong> {observations.trim()}
                </div>
              )}
            </div>

            <div className="pt-8 mt-6 grid grid-cols-2 gap-12 text-center text-xs">
              <div>
                {churchConfig?.pastorSignatureUrl && (
                  <img
                    src={churchConfig.pastorSignatureUrl}
                    alt="Assinatura Pastor"
                    className="h-10 mx-auto mb-1 object-contain"
                  />
                )}
                <div className="border-t border-slate-800 pt-1 font-bold uppercase">
                  {churchConfig?.pastorTitular || "Pastor Presidente / Titular"}
                </div>
                <div className="text-[11px] text-slate-600">Pastor Presidente / Titular</div>
              </div>
              <div>
                {churchConfig?.tesoureiro1SignatureUrl && (
                  <img
                    src={churchConfig.tesoureiro1SignatureUrl}
                    alt="Assinatura Tesoureiro"
                    className="h-10 mx-auto mb-1 object-contain"
                  />
                )}
                <div className="border-t border-slate-800 pt-1 font-bold uppercase">
                  {churchConfig?.tesoureiro1 || "1º Tesoureiro(a) Geral"}
                </div>
                <div className="text-[11px] text-slate-600">1º Tesoureiro(a) Geral</div>
              </div>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
