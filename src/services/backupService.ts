import { ref, uploadString, getDownloadURL } from "firebase/storage";
import {
  collection,
  addDoc,
  getDocs,
  doc,
  setDoc,
  getDoc,
  deleteDoc,
  query,
  orderBy,
  limit,
} from "@/lib/sandboxFirestore";
import { db, storage } from "@/lib/firebase";
import { isDemoSession } from "@/lib/demoSandbox";

export interface BackupConfig {
  enabled: boolean;
  frequency: "daily" | "weekly" | "monthly";
  scheduledHour: number; // 0 to 23
  scheduledDayOfWeek?: number; // 0 (Sunday) to 6 (Saturday)
  scheduledDayOfMonth?: number; // 1 to 31
  destination: "firebase_storage" | "google_drive" | "both";
  format: "json" | "csv" | "both";
  includeMembers: boolean;
  includeFinance: boolean;
  includeAssets: boolean;
  includeCategories: boolean;
  lastRunAt?: string;
  nextRunAt?: string;
  lastStatus?: "success" | "failed";
  lastError?: string;
}

export interface SystemBackupRecord {
  id?: string;
  name: string;
  format: "json" | "csv";
  destination: string;
  storageUrl?: string;
  storagePath?: string;
  fileSizeBytes?: number;
  membersCount: number;
  transactionsCount: number;
  type: "manual" | "automatic";
  status: "success" | "failed";
  hasInlineContent?: boolean;
  inlineContent?: string;
  chunkIds?: string[];
  chunkCount?: number;
  isChunk?: boolean;
  createdAt: string;
  createdBy: string;
}

export const DEFAULT_BACKUP_CONFIG: BackupConfig = {
  enabled: true,
  frequency: "weekly",
  scheduledHour: 23,
  scheduledDayOfWeek: 0, // Sunday night
  scheduledDayOfMonth: 1,
  destination: "firebase_storage",
  format: "json",
  includeMembers: true,
  includeFinance: true,
  includeAssets: true,
  includeCategories: true,
};

function splitStringByMaxBytes(str: string, maxBytes: number = 420_000): string[] {
  const encoder = new TextEncoder();
  if (encoder.encode(str).length <= maxBytes) {
    return [str];
  }
  const chunks: string[] = [];
  let start = 0;
  // Safe conservative char step; adjusts down if multi-byte characters expand byte size
  const approxChars = Math.floor(maxBytes * 0.75);
  while (start < str.length) {
    let end = Math.min(str.length, start + approxChars);
    let slice = str.slice(start, end);
    while (encoder.encode(slice).length > maxBytes && end > start + 1) {
      end = start + Math.floor((end - start) * 0.8);
      slice = str.slice(start, end);
    }
    chunks.push(slice);
    start = end;
  }
  return chunks;
}

// Calculate next run ISO string
export function calculateNextRunDate(config: BackupConfig): string {
  const now = new Date();
  const next = new Date(now);
  next.setHours(config.scheduledHour, 0, 0, 0);

  if (config.frequency === "daily") {
    if (next <= now) {
      next.setDate(next.getDate() + 1);
    }
  } else if (config.frequency === "weekly") {
    const targetDay = config.scheduledDayOfWeek ?? 0;
    let daysUntil = (targetDay - now.getDay() + 7) % 7;
    if (daysUntil === 0 && next <= now) {
      daysUntil = 7;
    }
    next.setDate(now.getDate() + daysUntil);
  } else if (config.frequency === "monthly") {
    const targetDay = Math.min(config.scheduledDayOfMonth ?? 1, 28);
    next.setDate(targetDay);
    if (next <= now) {
      next.setMonth(next.getMonth() + 1);
      next.setDate(targetDay);
    }
  }

  return next.toISOString();
}

// Retrieve backup configuration from Firestore or localStorage
export async function getBackupConfig(): Promise<BackupConfig> {
  try {
    const docRef = doc(db, "backup_configs", "default");
    const snap = await getDoc(docRef);
    if (snap.exists()) {
      return { ...DEFAULT_BACKUP_CONFIG, ...(snap.data() as BackupConfig) };
    }
  } catch {
    // Fallback to localStorage if Firestore query is not yet created or offline
  }

  const local = localStorage.getItem("church_backup_config");
  if (local) {
    try {
      return { ...DEFAULT_BACKUP_CONFIG, ...JSON.parse(local) };
    } catch {
      // ignore
    }
  }

  return DEFAULT_BACKUP_CONFIG;
}

// Save backup configuration
export async function saveBackupConfig(config: BackupConfig): Promise<void> {
  const nextRunAt = calculateNextRunDate(config);
  const updatedConfig = { ...config, nextRunAt };

  try {
    localStorage.setItem("church_backup_config", JSON.stringify(updatedConfig));
  } catch {
    // ignore
  }

  try {
    const docRef = doc(db, "backup_configs", "default");
    await setDoc(docRef, { ...updatedConfig, updatedAt: new Date().toISOString() }, { merge: true });
  } catch (err) {
    console.warn("Failed to persist backup config to Firestore:", err);
  }
}

// Extract church data from Firestore and localStorage
export async function gatherChurchData(options: {
  includeMembers?: boolean;
  includeFinance?: boolean;
  includeAssets?: boolean;
  includeCategories?: boolean;
}) {
  const data: Record<string, any> = {
    exportedAt: new Date().toISOString(),
    system: "Gestão Eclesiástica - O Brasil Para Cristo",
    version: "2.6.0",
  };

  // 1. Members
  if (options.includeMembers !== false) {
    let members: any[] = [];
    try {
      const snap = await getDocs(collection(db, "members"));
      members = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    } catch {
      // fallback
    }
    if (members.length === 0) {
      members = JSON.parse(localStorage.getItem("churchMembers") || "[]");
    }
    data.members = members;
    data.membersCount = members.length;
  }

  // 2. Transactions
  if (options.includeFinance !== false) {
    let transactions: any[] = [];
    try {
      const snap = await getDocs(collection(db, "transactions"));
      transactions = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    } catch {
      // fallback
    }
    if (transactions.length === 0) {
      transactions = JSON.parse(localStorage.getItem("churchTransactions") || "[]");
    }
    data.transactions = transactions;
    data.transactionsCount = transactions.length;

    try {
      const closingsSnap = await getDocs(collection(db, "cash_closings"));
      data.cashClosings = closingsSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
    } catch {
      // optional
    }

    try {
      const closedMonthsSnap = await getDocs(collection(db, "closed_financial_months"));
      data.closedFinancialMonths = closedMonthsSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
    } catch {
      // optional
    }
  }

  // 3. Categories, Branches & Config
  if (options.includeCategories !== false) {
    let categories: any[] = [];
    try {
      const snap = await getDocs(collection(db, "categories"));
      categories = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    } catch {
      // fallback
    }
    if (categories.length === 0) {
      categories = JSON.parse(localStorage.getItem("churchCategories") || "[]");
    }
    data.categories = categories;

    let branches: any[] = [];
    try {
      const snap = await getDocs(collection(db, "branches"));
      branches = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    } catch {
      // fallback
    }
    if (branches.length === 0) {
      branches = JSON.parse(localStorage.getItem("churchBranches") || "[]");
    }
    data.branches = branches;

    let churchConfigData: any = {};
    try {
      const snap = await getDocs(collection(db, "church_config"));
      if (!snap.empty) {
        churchConfigData = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      }
    } catch {
      // fallback
    }
    if (!Array.isArray(churchConfigData) || churchConfigData.length === 0) {
      churchConfigData = JSON.parse(localStorage.getItem("churchConfig") || "{}");
    }
    data.churchConfig = churchConfigData;
  }

  // 4. Assets
  if (options.includeAssets !== false) {
    let assets: any[] = [];
    try {
      const snap = await getDocs(collection(db, "assets"));
      assets = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    } catch {
      // fallback
    }
    if (assets.length === 0) {
      assets = JSON.parse(localStorage.getItem("churchAssets") || "[]");
    }
    data.assets = assets;
  }

  return data;
}

// Convert data to formatted CSV string with UTF-8 BOM
export function generateMembersCSV(members: any[]): string {
  const headers = [
    "ID",
    "Nome",
    "CPF",
    "Email",
    "Telefone",
    "Cargo / Ministério",
    "Status",
    "Data de Nascimento",
    "Congregação",
    "Data de Cadastro",
  ];

  const rows = members.map((m) => [
    `"${String(m.id || "").replace(/"/g, '""')}"`,
    `"${String(m.nome || m.name || "").replace(/"/g, '""')}"`,
    `"${String(m.cpf || "").replace(/"/g, '""')}"`,
    `"${String(m.email || "").replace(/"/g, '""')}"`,
    `"${String(m.telefone || m.phone || "").replace(/"/g, '""')}"`,
    `"${String(m.cargo || m.role || "Membro").replace(/"/g, '""')}"`,
    `"${String(m.status || "Ativo").replace(/"/g, '""')}"`,
    `"${String(m.dataNascimento || m.birthDate || "").replace(/"/g, '""')}"`,
    `"${String(m.branchName || m.branchId || "Sede").replace(/"/g, '""')}"`,
    `"${String(m.createdAt || "").replace(/"/g, '""')}"`,
  ]);

  return "\uFEFF" + [headers.join(";"), ...rows.map((r) => r.join(";"))].join("\r\n");
}

export function generateTransactionsCSV(transactions: any[]): string {
  const headers = [
    "ID",
    "Data",
    "Tipo",
    "Categoria",
    "Valor (R$)",
    "Descrição",
    "Histórico",
    "Forma de Pagamento",
    "Status",
    "Congregação",
    "Nº Documento",
    "Data de Vencimento",
  ];

  const rows = transactions.map((t) => [
    `"${String(t.id || "").replace(/"/g, '""')}"`,
    `"${String(t.date || "").replace(/"/g, '""')}"`,
    `"${t.type === "entrada" ? "Receita / Entrada" : "Despesa / Saída"}"`,
    `"${String(t.category || "Outros").replace(/"/g, '""')}"`,
    Number(t.amount || 0).toFixed(2).replace(".", ","),
    `"${String(t.description || "").replace(/"/g, '""')}"`,
    `"${String(t.historico || "").replace(/"/g, '""')}"`,
    `"${String(t.paymentMethod || "Dinheiro").replace(/"/g, '""')}"`,
    `"${String(t.status || "Pago").replace(/"/g, '""')}"`,
    `"${String(t.branchId || "Sede").replace(/"/g, '""')}"`,
    `"${String(t.documentNumber || "").replace(/"/g, '""')}"`,
    `"${String(t.dueDate || "").replace(/"/g, '""')}"`,
  ]);

  return "\uFEFF" + [headers.join(";"), ...rows.map((r) => r.join(";"))].join("\r\n");
}

// Download file directly in browser
export function triggerBrowserDownload(
  content: string,
  filename: string,
  mimeType: string = "application/json"
) {
  const blob = new Blob([content], { type: `${mimeType};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function saveLocalBackupFallback(record: SystemBackupRecord, content: string): SystemBackupRecord {
  const localId = record.id || `local_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const savedRecord: SystemBackupRecord = { ...record, id: localId };
  try {
    const existing = JSON.parse(localStorage.getItem("church_system_backups") || "[]");
    existing.unshift(savedRecord);
    localStorage.setItem("church_system_backups", JSON.stringify(existing.slice(0, 40)));
    if (new Blob([content]).size <= 450_000) {
      localStorage.setItem(`church_backup_blob_${localId}`, content);
    }
  } catch {
    // ignore localStorage quota overflow
  }
  return savedRecord;
}

async function tryUploadToStorageWithTimeout(
  storagePath: string,
  content: string,
  contentType: string,
  timeoutMs: number = 8000
): Promise<string> {
  const fileRef = ref(storage, storagePath);
  const uploadPromise = (async () => {
    await uploadString(fileRef, content, "raw", { contentType });
    try {
      return await getDownloadURL(fileRef);
    } catch {
      return "";
    }
  })();

  const timeoutPromise = new Promise<never>((_, reject) =>
    setTimeout(() => reject(new Error("Firebase Storage upload timeout")), timeoutMs)
  );

  return Promise.race([uploadPromise, timeoutPromise]);
}

// Upload backup to Firebase Storage with automatic Firestore Cloud & local fallback
export async function uploadBackupToFirebaseStorage(
  content: string,
  filename: string,
  format: "json" | "csv",
  metadata: {
    membersCount: number;
    transactionsCount: number;
    type: "manual" | "automatic";
    userName?: string;
  }
): Promise<SystemBackupRecord> {
  const nowIso = new Date().toISOString();
  const timestamp = nowIso.replace(/[:.]/g, "-");
  const storagePath = `backups/${timestamp}_${filename}`;
  const fileSizeBytes = new Blob([content]).size;

  if (isDemoSession()) {
    const demoRecord: SystemBackupRecord = {
      name: filename,
      format,
      destination: "Navegador (Modo Demonstração)",
      storageUrl: "",
      storagePath,
      fileSizeBytes,
      membersCount: metadata.membersCount,
      transactionsCount: metadata.transactionsCount,
      type: metadata.type,
      status: "success",
      hasInlineContent: true,
      createdAt: nowIso,
      createdBy: metadata.userName || "Testador Demonstração",
    };

    try {
      const backupsCol = collection(db, "system_backups");
      const demoPayload: SystemBackupRecord = { ...demoRecord };
      if (fileSizeBytes <= 450_000) {
        demoPayload.inlineContent = content;
      }
      const docAdded = await addDoc(backupsCol, demoPayload);
      demoRecord.id = docAdded.id;
    } catch {
      return saveLocalBackupFallback(demoRecord, content);
    }
    return demoRecord;
  }

  const contentType = format === "json" ? "application/json" : "text/csv;charset=utf-8";

  // 1. Tenta enviar para o Firebase Storage primeiro
  try {
    const downloadUrl = await tryUploadToStorageWithTimeout(storagePath, content, contentType);
    const storageRecord: SystemBackupRecord = {
      name: filename,
      format,
      destination: "Firebase Storage",
      storageUrl: downloadUrl,
      storagePath,
      fileSizeBytes,
      membersCount: metadata.membersCount,
      transactionsCount: metadata.transactionsCount,
      type: metadata.type,
      status: "success",
      createdAt: nowIso,
      createdBy: metadata.userName || "Administrador",
    };

    try {
      const backupsCol = collection(db, "system_backups");
      const docAdded = await addDoc(backupsCol, storageRecord);
      storageRecord.id = docAdded.id;
    } catch (fsErr) {
      console.warn("Backup salvo no Storage, registrando metadados localmente:", fsErr);
      return saveLocalBackupFallback(storageRecord, content);
    }
    return storageRecord;
  } catch (storageErr) {
    console.warn(
      "Firebase Storage indisponível (usando Nuvem Firestore como destino seguro):",
      storageErr
    );
  }

  // 2. Fallback automático em Nuvem via Firestore (system_backups)
  const backupsCol = collection(db, "system_backups");
  try {
    const chunks = splitStringByMaxBytes(content, 420_000);
    if (chunks.length === 1) {
      const firestoreRecord: SystemBackupRecord = {
        name: filename,
        format,
        destination: "Nuvem Firestore",
        storageUrl: "",
        storagePath,
        fileSizeBytes,
        membersCount: metadata.membersCount,
        transactionsCount: metadata.transactionsCount,
        type: metadata.type,
        status: "success",
        hasInlineContent: true,
        inlineContent: chunks[0],
        createdAt: nowIso,
        createdBy: metadata.userName || "Administrador",
      };
      const docAdded = await addDoc(backupsCol, firestoreRecord);
      firestoreRecord.id = docAdded.id;
      return firestoreRecord;
    } else {
      const chunkIds: string[] = [];
      for (let i = 0; i < chunks.length; i++) {
        const chunkRef = await addDoc(backupsCol, {
          name: `${filename} (parte ${i + 1}/${chunks.length})`,
          format,
          destination: "Nuvem Firestore",
          isChunk: true,
          chunkIndex: i,
          parentName: filename,
          chunkData: chunks[i],
          createdAt: nowIso,
          createdBy: metadata.userName || "Administrador",
        });
        chunkIds.push(chunkRef.id);
      }

      const manifestRecord: SystemBackupRecord = {
        name: filename,
        format,
        destination: "Nuvem Firestore",
        storageUrl: "",
        storagePath,
        fileSizeBytes,
        membersCount: metadata.membersCount,
        transactionsCount: metadata.transactionsCount,
        type: metadata.type,
        status: "success",
        hasInlineContent: true,
        chunkIds,
        chunkCount: chunks.length,
        createdAt: nowIso,
        createdBy: metadata.userName || "Administrador",
      };
      const docAdded = await addDoc(backupsCol, manifestRecord);
      manifestRecord.id = docAdded.id;
      return manifestRecord;
    }
  } catch (firestoreErr) {
    console.warn("Firestore indisponível para backup em nuvem, realizando download local:", firestoreErr);
  }

  // 3. Fallback final: Download direto no computador + registro no histórico local
  const mime = format === "json" ? "application/json" : "text/csv";
  triggerBrowserDownload(content, filename, mime);

  const localRecord: SystemBackupRecord = {
    name: filename,
    format,
    destination: "Download Local (Fallback)",
    storageUrl: "",
    storagePath,
    fileSizeBytes,
    membersCount: metadata.membersCount,
    transactionsCount: metadata.transactionsCount,
    type: metadata.type,
    status: "success",
    hasInlineContent: fileSizeBytes <= 450_000,
    createdAt: nowIso,
    createdBy: metadata.userName || "Administrador",
  };
  return saveLocalBackupFallback(localRecord, content);
}

// Download backup content from Storage URL, Firestore inline/chunks, or local cache
export async function downloadBackupRecordContent(record: SystemBackupRecord): Promise<void> {
  const mimeType = record.format === "json" ? "application/json" : "text/csv";

  if (record.storageUrl) {
    window.open(record.storageUrl, "_blank", "noopener,noreferrer");
    return;
  }

  if (record.inlineContent) {
    triggerBrowserDownload(record.inlineContent, record.name, mimeType);
    return;
  }

  if (record.id && !record.id.startsWith("local_") && !record.id.startsWith("demo_")) {
    try {
      const snap = await getDoc(doc(db, "system_backups", record.id));
      if (snap.exists()) {
        const data = snap.data() as any;
        if (typeof data.inlineContent === "string" && data.inlineContent.length > 0) {
          triggerBrowserDownload(data.inlineContent, record.name, mimeType);
          return;
        }
        if (Array.isArray(data.chunkIds) && data.chunkIds.length > 0) {
          const parts: string[] = [];
          for (const cid of data.chunkIds) {
            const cSnap = await getDoc(doc(db, "system_backups", cid));
            if (cSnap.exists()) {
              parts.push(String((cSnap.data() as any).chunkData || ""));
            }
          }
          const fullText = parts.join("");
          if (fullText.length > 0) {
            triggerBrowserDownload(fullText, record.name, mimeType);
            return;
          }
        }
      }
    } catch (err) {
      console.warn("Erro ao recuperar conteúdo do backup no Firestore:", err);
    }
  }

  if (record.id) {
    const cached = localStorage.getItem(`church_backup_blob_${record.id}`);
    if (cached) {
      triggerBrowserDownload(cached, record.name, mimeType);
      return;
    }
  }

  throw new Error("Conteúdo deste snapshot não está mais armazenado em nuvem ou cache local.");
}

// Fetch backup history from Firestore and localStorage
export async function getBackupHistory(): Promise<SystemBackupRecord[]> {
  const records: SystemBackupRecord[] = [];

  try {
    const backupsCol = collection(db, "system_backups");
    const q = query(backupsCol, orderBy("createdAt", "desc"), limit(50));
    const snap = await getDocs(q);
    snap.forEach((d) => {
      const data = d.data() as SystemBackupRecord;
      if (data.isChunk) return;
      // Omit large inlineContent from memory list; downloadBackupRecordContent fetches on demand
      const { inlineContent: _omit, ...rest } = data;
      records.push({
        id: d.id,
        ...rest,
        hasInlineContent: Boolean(data.hasInlineContent || data.inlineContent || (data.chunkIds && data.chunkIds.length > 0)),
      });
    });
  } catch (err) {
    console.warn("Could not query system_backups from Firestore, checking localStorage:", err);
  }

  // Merge with local storage backups if any
  try {
    const localList: SystemBackupRecord[] = JSON.parse(localStorage.getItem("church_system_backups") || "[]");
    localList.forEach((localItem) => {
      if (localItem.isChunk) return;
      if (!records.some((r) => r.storagePath === localItem.storagePath || (r.id && r.id === localItem.id))) {
        records.push(localItem);
      }
    });
  } catch {
    // ignore
  }

  return records.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

// Delete backup record
export async function deleteBackupRecord(recordId: string, chunkIds?: string[]): Promise<void> {
  try {
    if (Array.isArray(chunkIds)) {
      for (const cid of chunkIds) {
        try {
          await deleteDoc(doc(db, "system_backups", cid));
        } catch {
          // ignore individual chunk cleanup failure
        }
      }
    }
    await deleteDoc(doc(db, "system_backups", recordId));
  } catch (err) {
    console.warn("Error deleting Firestore backup record:", err);
  }

  try {
    localStorage.removeItem(`church_backup_blob_${recordId}`);
    const localList: SystemBackupRecord[] = JSON.parse(localStorage.getItem("church_system_backups") || "[]");
    const filtered = localList.filter((item) => item.id !== recordId);
    localStorage.setItem("church_system_backups", JSON.stringify(filtered));
  } catch {
    // ignore
  }
}

// Check if scheduled auto-backup should run now
export function shouldRunAutoBackup(config: BackupConfig): boolean {
  if (!config.enabled) return false;

  const now = new Date();
  if (!config.lastRunAt) {
    return true;
  }

  const lastRun = new Date(config.lastRunAt);
  const diffHours = (now.getTime() - lastRun.getTime()) / (1000 * 60 * 60);

  if (config.frequency === "daily" && diffHours >= 23) {
    return true;
  }
  if (config.frequency === "weekly" && diffHours >= 24 * 6) {
    return true;
  }
  if (config.frequency === "monthly" && diffHours >= 24 * 27) {
    return true;
  }

  if (config.nextRunAt) {
    const nextRun = new Date(config.nextRunAt);
    if (now >= nextRun) {
      return true;
    }
  }

  return false;
}

// Full automated backup execution
export async function runScheduledBackup(user?: { name?: string; role?: string }): Promise<SystemBackupRecord> {
  const config = await getBackupConfig();
  const churchData = await gatherChurchData({
    includeMembers: config.includeMembers,
    includeFinance: config.includeFinance,
    includeAssets: config.includeAssets,
    includeCategories: config.includeCategories,
  });

  const now = new Date();
  const dateStr = now.toISOString().split("T")[0];
  const filename = `auto_backup_${dateStr}.json`;
  const jsonContent = JSON.stringify(churchData, null, 2);

  const record = await uploadBackupToFirebaseStorage(jsonContent, filename, "json", {
    membersCount: churchData.membersCount || 0,
    transactionsCount: churchData.transactionsCount || 0,
    type: "automatic",
    userName: user?.name || "Sistema Automático",
  });

  const updatedConfig: BackupConfig = {
    ...config,
    lastRunAt: now.toISOString(),
    nextRunAt: calculateNextRunDate(config),
    lastStatus: "success",
  };
  await saveBackupConfig(updatedConfig);

  return record;
}
