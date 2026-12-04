import { useState, useEffect, useCallback } from "react";
import { db } from "@/lib/firebase";
import { collection, addDoc, serverTimestamp, query, orderBy, limit, onSnapshot } from "@/lib/sandboxFirestore";
import { useAuth } from "@/contexts/AuthContext";
import { isIncomeTx, normalizeIsoDate, normalizeTxType, roundCurrency } from "@/lib/financialUtils";

export interface FinancialAuditLog {
  id: string;
  date: string;
  action: string;
  details: string;
  user: string;
  status: "success" | "failed";
  isCritical: boolean;
  metadata?: {
    transactionId?: string;
    type?: string;
    amount?: number;
    category?: string;
    documentNumber?: string;
    before?: any;
    after?: any;
    deletedTransaction?: any;
  };
}

function isFinancialAuditAction(action: string): boolean {
  const act = (action || "").toLowerCase();
  return (
    act.includes("financeir") ||
    act.includes("transação") ||
    act.includes("exclusão") ||
    act.includes("edição") ||
    act.includes("baixa") ||
    act.includes("fechamento") ||
    act.includes("destravamento") ||
    act.includes("conciliação")
  );
}

export function useAuditFinanceiro() {
  const { user } = useAuth();
  const [financialAuditLogs, setFinancialAuditLogs] = useState<FinancialAuditLog[]>([]);
  const [isLoadingLogs, setIsLoadingLogs] = useState(true);

  // Escuta logs de auditoria em tempo real
  useEffect(() => {
    let unsubscribe = () => {};

    try {
      if (db) {
        const q = query(collection(db, "audit_logs"), orderBy("createdAt", "desc"), limit(100));
        unsubscribe = onSnapshot(
          q,
          (snapshot) => {
            const list: FinancialAuditLog[] = [];
            snapshot.forEach((docSnap) => {
              const data = docSnap.data();
              const action = data.action || "";
              if (isFinancialAuditAction(action)) {
                list.push({
                  id: docSnap.id,
                  date: data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : data.date || new Date().toISOString(),
                  action: data.action,
                  details: data.details,
                  user: data.user,
                  status: data.status === "failed" ? "failed" : "success",
                  isCritical: !!data.isCritical,
                  metadata: data.metadata || (data.before || data.after ? { before: data.before, after: data.after } : undefined)
                });
              }
            });

            if (list.length > 0) {
              setFinancialAuditLogs(list);
              setIsLoadingLogs(false);
            }
          },
          (error) => {
            console.warn("Firestore audit listener error, fallback to localStorage:", error);
          }
        );
      }
    } catch (e) {
      console.warn("Error setting up firestore audit listener:", e);
    }

    // Sincronização e Fallback com localStorage
    const loadFromLocalStorage = () => {
      try {
        const raw = localStorage.getItem("churchAuditLogs");
        if (raw) {
          const parsed = JSON.parse(raw);
          const financial = (Array.isArray(parsed) ? parsed : [])
            .filter((l: any) => isFinancialAuditAction(l.action || ""))
            .map((l: any) => ({
              ...l,
              status: l.status === "failed" ? "failed" : "success",
              isCritical: l.isCritical ?? (l.action?.includes("Exclusão") || l.action?.includes("Crítica"))
            }));
          setFinancialAuditLogs(financial);
        }
      } catch (err) {
        console.error("Error reading local audit logs:", err);
      } finally {
        setIsLoadingLogs(false);
      }
    };

    loadFromLocalStorage();
    window.addEventListener("churchAuditLogsUpdated", loadFromLocalStorage);

    return () => {
      unsubscribe();
      window.removeEventListener("churchAuditLogsUpdated", loadFromLocalStorage);
    };
  }, []);

  // Gravação centralizada de log de auditoria (somente após operação persistida no banco)
  const recordAuditEntry = useCallback(
    async (
      action: string,
      details: string,
      isCritical: boolean = false,
      metadata?: FinancialAuditLog["metadata"],
      status: "success" | "failed" = "success"
    ) => {
      const userName = user?.name || user?.email || "Administrador / Tesouraria";
      const now = new Date();
      const localEntry: FinancialAuditLog = {
        id: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        date: now.toISOString(),
        action,
        details,
        user: userName,
        status,
        isCritical,
        metadata
      };

      // 1. Salvar no localStorage
      try {
        const existingRaw = localStorage.getItem("churchAuditLogs");
        const logs = existingRaw ? JSON.parse(existingRaw) : [];
        logs.unshift(localEntry);
        if (logs.length > 500) logs.length = 500;
        localStorage.setItem("churchAuditLogs", JSON.stringify(logs));
        window.dispatchEvent(new Event("churchAuditLogsUpdated"));
      } catch (e) {
        console.error("Failed to write audit log to localStorage", e);
      }

      // 2. Salvar no Firestore (não bloqueia operação principal caso falhe)
      try {
        if (db) {
          await addDoc(collection(db, "audit_logs"), {
            action,
            details,
            user: userName,
            status,
            isCritical,
            metadata: metadata || null,
            createdAt: serverTimestamp()
          });
        }
      } catch (e) {
        console.warn("Audit log persisted locally; Firestore audit write skipped:", e);
      }
    },
    [user]
  );

  // 1. Registrar Exclusão Crítica Financeira
  const logCriticalDeletion = useCallback(
    async (transaction: any) => {
      const valorFormatado = Number(transaction.amount || 0).toLocaleString("pt-BR", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
      });
      const tipo = isIncomeTx(transaction) ? "Entrada" : "Saída";
      const docInfo = transaction.documentNumber && transaction.documentNumber !== "-" ? ` | Doc/Cheque: ${transaction.documentNumber}` : "";
      const detalhes = `Exclusão Crítica de ${tipo} no valor de R$ ${valorFormatado} (Desc: "${transaction.description || "-"}", Cat: "${transaction.category || "-"}"${docInfo}). Registro permanente para segurança e controle.`;

      await recordAuditEntry("Exclusão Financeira Crítica", detalhes, true, {
        transactionId: transaction.id,
        type: normalizeTxType(transaction.type),
        amount: Number(transaction.amount || 0),
        category: transaction.category,
        documentNumber: transaction.documentNumber,
        deletedTransaction: transaction
      });
    },
    [recordAuditEntry]
  );

  // 2. Registrar Edição Financeira (com detecção de alterações críticas e todos os campos)
  const logCriticalUpdate = useCallback(
    async (oldTx: any, newTx: any) => {
      const changes: string[] = [];
      let isCritical = false;

      const oldAmount = roundCurrency(Number(oldTx.amount || 0));
      const newAmount = roundCurrency(Number(newTx.amount || 0));
      if (oldAmount !== newAmount) {
        const diff = Math.abs(newAmount - oldAmount);
        changes.push(
          `Valor: R$ ${oldAmount.toLocaleString("pt-BR", { minimumFractionDigits: 2 })} → R$ ${newAmount.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}`
        );
        if (diff >= 500) {
          isCritical = true;
        }
      }

      const oldType = normalizeTxType(oldTx.type);
      const newType = normalizeTxType(newTx.type);
      if (oldType !== newType) {
        changes.push(`Tipo: ${oldType} → ${newType}`);
        isCritical = true;
      }

      const oldDate = normalizeIsoDate(oldTx.date);
      const newDate = normalizeIsoDate(newTx.date);
      if (oldDate !== newDate) {
        changes.push(`Data: ${oldDate || "-"} → ${newDate || "-"}`);
      }

      const oldDue = normalizeIsoDate(oldTx.dueDate || oldTx.date);
      const newDue = normalizeIsoDate(newTx.dueDate || newTx.date);
      if (oldDue !== newDue) {
        changes.push(`Vencimento: ${oldDue || "-"} → ${newDue || "-"}`);
      }

      if ((oldTx.category || "") !== (newTx.category || "")) {
        changes.push(`Categoria: "${oldTx.category || "-"}" → "${newTx.category || "-"}"`);
      }

      if ((oldTx.description || "") !== (newTx.description || "")) {
        changes.push(`Descrição: "${oldTx.description || "-"}" → "${newTx.description || "-"}"`);
      }

      if ((oldTx.status || "Pago") !== (newTx.status || "Pago")) {
        changes.push(`Status: ${oldTx.status || "Pago"} → ${newTx.status || "Pago"}`);
        isCritical = true;
      }

      if ((oldTx.documentNumber || "-") !== (newTx.documentNumber || "-")) {
        changes.push(`Nº Doc/Cheque: ${oldTx.documentNumber || "-"} → ${newTx.documentNumber || "-"}`);
      }

      if ((oldTx.paymentMethod || "") !== (newTx.paymentMethod || "")) {
        changes.push(`Pagamento: ${oldTx.paymentMethod || "-"} → ${newTx.paymentMethod || "-"}`);
      }

      if ((oldTx.supplier || "") !== (newTx.supplier || "")) {
        changes.push(`Fornecedor: ${oldTx.supplier || "-"} → ${newTx.supplier || "-"}`);
      }

      if ((oldTx.costCenter || "") !== (newTx.costCenter || "")) {
        changes.push(`Centro de Custo: ${oldTx.costCenter || "-"} → ${newTx.costCenter || "-"}`);
      }

      if ((oldTx.branchId || "") !== (newTx.branchId || "")) {
        changes.push(`Congregação: ${oldTx.branchId || "-"} → ${newTx.branchId || "-"}`);
      }

      if ((oldTx.historico || "") !== (newTx.historico || "")) {
        changes.push(`Histórico atualizado`);
      }

      const detalhes =
        changes.length > 0
          ? `Alterações em "${newTx.description || oldTx.description}": ${changes.join("; ")}.`
          : `Atualização de dados cadastrais da transação "${newTx.description || oldTx.description}".`;

      const actionTitle = isCritical ? "Edição Financeira Crítica" : "Edição Financeira";

      await recordAuditEntry(actionTitle, detalhes, isCritical, {
        transactionId: newTx.id || oldTx.id,
        before: oldTx,
        after: newTx
      });
    },
    [recordAuditEntry]
  );

  // 3. Registrar Criação Financeira
  const logFinancialCreation = useCallback(
    async (transaction: any) => {
      const valorFormatado = Number(transaction.amount || 0).toLocaleString("pt-BR", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
      });
      const tipo = isIncomeTx(transaction) ? "Entrada" : "Saída";
      const docInfo = transaction.documentNumber && transaction.documentNumber !== "-" ? ` | Doc/Cheque: ${transaction.documentNumber}` : "";
      const isHighValue = Number(transaction.amount || 0) >= 2000;
      const detalhes = `Lançamento de ${tipo} de R$ ${valorFormatado} - "${transaction.description}" (Cat: "${transaction.category}"${docInfo}).`;

      await recordAuditEntry("Criação Financeira", detalhes, isHighValue, {
        transactionId: transaction.id,
        type: normalizeTxType(transaction.type),
        amount: Number(transaction.amount || 0),
        category: transaction.category,
        documentNumber: transaction.documentNumber
      });
    },
    [recordAuditEntry]
  );

  return {
    financialAuditLogs,
    isLoadingLogs,
    logCriticalDeletion,
    logCriticalUpdate,
    logFinancialCreation,
    recordAuditEntry
  };
}
