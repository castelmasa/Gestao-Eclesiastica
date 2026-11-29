import { Timestamp } from "firebase/firestore";

export const DEMO_SESSION_FLAG_KEY = "church_demo_sandbox_active";
export const DEMO_PROD_VAULT_KEY = "demo_prod_storage_vault_v1";
export const DEMO_WS_PREFIX = "demo_ws_v1_";
export const DEMO_DB_PREFIX = "demo_db_v1_";
export const DEMO_MODE_CHANGED_EVENT = "demo:sandbox-changed";
export const DEMO_DATA_UPDATED_EVENT = "demo:sandbox-data-updated";

type StoreCollectionMap = Record<string, Record<string, any>>;

const memoryDbCache: Record<string, StoreCollectionMap> = {};
const collectionListeners: Map<string, Set<() => void>> = new Map();

// Chaves operacionais que pertencem ao ambiente da igreja (devem ser isoladas entre Produção e Demo)
const EXACT_OPERATIONAL_KEYS = new Set([
  "churchConfig",
  "churchBranches",
  "churchActiveBranch",
  "churchMembers",
  "churchTransactions",
  "churchAssets",
  "churchEvents",
  "churchCategories",
  "churchLogos",
  "churchLogoDataUrl",
  "church_logo",
  "churchLogo",
  "church_closed_financial_months",
  "church_backup_config",
  "church_system_backups",
  "churchDocumentHistory",
  "churchAutomations",
  "churchAuditLogs",
  "church_secretaria_files",
  "lastCheckedNotifs",
  "churchCurrentUser",
  "church_patrimonio_custom_categories",
  "church_financeiro_categories",
  "church_fornecedores",
  "church_service_orders",
  "church_social_records",
  "church_pastoral_records",
  "church_prayer_requests",
  "church_users_cache",
]);

const PREFIX_OPERATIONAL_KEYS = [
  "churchConfig_",
  "church_ai_credits_",
  "bday_auto_",
  "inactive_tither_",
  "vencimento_",
  "carne_dizimo_",
  "church_finance_",
  "church_sec_",
  "church_scale_",
  "church_daily_auto_",
];

export function isOperationalStorageKey(key: string): boolean {
  if (!key) return false;
  if (EXACT_OPERATIONAL_KEYS.has(key)) return true;
  return PREFIX_OPERATIONAL_KEYS.some((p) => key.startsWith(p));
}

export function getDemoUser(): any | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem("church_session_user");
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (
      parsed &&
      (parsed.role === "Demonstração / Testador" ||
        (typeof parsed.id === "string" && parsed.id.startsWith("tester_")))
    ) {
      return parsed;
    }
  } catch {
    // ignore
  }
  return null;
}

export function isDemoSession(): boolean {
  if (typeof window === "undefined") return false;
  try {
    if (localStorage.getItem(DEMO_SESSION_FLAG_KEY) === "true") {
      return true;
    }
    return getDemoUser() !== null;
  } catch {
    return false;
  }
}

export function getDemoNamespace(): string {
  const u = getDemoUser();
  if (u?.id && typeof u.id === "string") {
    return u.id.replace(/[^a-zA-Z0-9_-]/g, "_");
  }
  return "tester_default";
}

export function getDemoChurchName(): string {
  const u = getDemoUser();
  const custom = typeof u?.church === "string" ? u.church.trim() : "";
  return custom || "Igreja Modelo (Demonstração)";
}

function getAllOperationalKeysFromStorage(): Record<string, string> {
  const snapshot: Record<string, string> = {};
  if (typeof window === "undefined") return snapshot;
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key && isOperationalStorageKey(key)) {
      const val = localStorage.getItem(key);
      if (val !== null) {
        snapshot[key] = val;
      }
    }
  }
  return snapshot;
}

function clearAllOperationalKeysFromStorage(): void {
  if (typeof window === "undefined") return;
  const keysToDelete: string[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key && isOperationalStorageKey(key)) {
      keysToDelete.push(key);
    }
  }
  keysToDelete.forEach((k) => localStorage.removeItem(k));
}

function applyStorageSnapshot(snapshot: Record<string, string>): void {
  if (typeof window === "undefined") return;
  for (const [k, v] of Object.entries(snapshot)) {
    try {
      localStorage.setItem(k, v);
    } catch {
      // ignore quota errors
    }
  }
}

function initializeEmptyDemoLocalStorage(churchName: string): void {
  if (typeof window === "undefined") return;
  const initialBranches = [
    {
      id: "sede",
      name: churchName,
      type: "sede",
      address: "",
    },
  ];
  const emptyConfig = {
    nome: churchName,
    cnpj: "",
    endereco: "",
    bairro: "",
    cidade: "",
    cep: "",
    pastorTitular: "",
    pastorSignatureUrl: "",
    secretario1: "",
    secretario1SignatureUrl: "",
    tesoureiro1: "",
    tesoureiro1SignatureUrl: "",
    tesoureiro2: "",
    tesoureiro2SignatureUrl: "",
    usarConselhoFiscal: true,
    conselhoFiscal1: "",
    conselhoFiscal2: "",
    conselhoFiscal3: "",
    logoDataUrl: "",
  };
  try {
    localStorage.setItem("churchBranches", JSON.stringify(initialBranches));
    localStorage.setItem("churchActiveBranch", "sede");
    localStorage.setItem("churchConfig", JSON.stringify(emptyConfig));
  } catch {
    // ignore
  }
}

// ---------- Serialização / Hidratação de Timestamps ----------

export function serializeDemoValue(val: any): any {
  if (val === null || val === undefined) return val;
  if (val instanceof Timestamp) {
    return {
      __demoTimestamp: true,
      seconds: val.seconds,
      nanoseconds: val.nanoseconds,
    };
  }
  if (val instanceof Date) {
    const ts = Timestamp.fromDate(val);
    return {
      __demoTimestamp: true,
      seconds: ts.seconds,
      nanoseconds: ts.nanoseconds,
    };
  }
  if (typeof val === "object" && val.__isDemoServerTimestamp) {
    const ts = Timestamp.now();
    return {
      __demoTimestamp: true,
      seconds: ts.seconds,
      nanoseconds: ts.nanoseconds,
    };
  }
  // Suporte caso algum código passe serverTimestamp() real do Firebase por engano
  if (
    typeof val === "object" &&
    val !== null &&
    ("_methodName" in val || "type" in val) &&
    (val._methodName === "serverTimestamp" || val.type === "serverTimestamp")
  ) {
    const ts = Timestamp.now();
    return {
      __demoTimestamp: true,
      seconds: ts.seconds,
      nanoseconds: ts.nanoseconds,
    };
  }
  if (Array.isArray(val)) {
    return val.map(serializeDemoValue);
  }
  if (typeof val === "object") {
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(val)) {
      if (v !== undefined) {
        out[k] = serializeDemoValue(v);
      }
    }
    return out;
  }
  return val;
}

export function hydrateDemoValue(val: any): any {
  if (val === null || val === undefined) return val;
  if (typeof val === "object" && val.__demoTimestamp === true) {
    return new Timestamp(val.seconds || 0, val.nanoseconds || 0);
  }
  if (Array.isArray(val)) {
    return val.map(hydrateDemoValue);
  }
  if (typeof val === "object") {
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(val)) {
      out[k] = hydrateDemoValue(v);
    }
    return out;
  }
  return val;
}

// ---------- Banco Sandbox em Memória + LocalStorage ----------

function getDefaultBranchesCollection(churchName: string): Record<string, any> {
  return {
    sede: {
      name: churchName,
      type: "sede",
      address: "",
      createdAt: serializeDemoValue(Timestamp.now()),
    },
  };
}

export function getDemoStore(namespace = getDemoNamespace()): StoreCollectionMap {
  if (memoryDbCache[namespace]) {
    return memoryDbCache[namespace];
  }

  let loaded: StoreCollectionMap = {};
  if (typeof window !== "undefined") {
    try {
      const raw = localStorage.getItem(`${DEMO_DB_PREFIX}${namespace}`);
      if (raw) {
        loaded = JSON.parse(raw) || {};
      }
    } catch {
      loaded = {};
    }
  }

  if (!loaded.branches) {
    loaded.branches = getDefaultBranchesCollection(getDemoChurchName());
  }

  memoryDbCache[namespace] = loaded;
  return loaded;
}

export function persistDemoStore(namespace = getDemoNamespace()): void {
  const store = getDemoStore(namespace);
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(`${DEMO_DB_PREFIX}${namespace}`, JSON.stringify(store));
    } catch (e) {
      console.warn("[DemoSandbox] Aviso ao gravar sandbox no localStorage:", e);
    }
  }
}

export function subscribeDemoCollection(
  collectionPath: string,
  listener: () => void
): () => void {
  let set = collectionListeners.get(collectionPath);
  if (!set) {
    set = new Set();
    collectionListeners.set(collectionPath, set);
  }
  set.add(listener);
  return () => {
    set?.delete(listener);
  };
}

export function notifyDemoCollection(collectionPath: string): void {
  const set = collectionListeners.get(collectionPath);
  if (set) {
    set.forEach((cb) => {
      try {
        cb();
      } catch (err) {
        console.error("[DemoSandbox] Erro ao notificar listener:", err);
      }
    });
  }
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent(DEMO_DATA_UPDATED_EVENT, { detail: { collectionPath } })
    );
  }
}

export function notifyAllDemoCollections(): void {
  collectionListeners.forEach((set) => {
    set.forEach((cb) => {
      try {
        cb();
      } catch (err) {
        console.error("[DemoSandbox] Erro ao notificar listener:", err);
      }
    });
  });
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(DEMO_DATA_UPDATED_EVENT, { detail: { all: true } }));
  }
}

// ---------- Ciclo de Vida do Sandbox ----------

export function enterDemoSandbox(testerUser?: {
  id: string;
  name: string;
  email: string;
  church?: string;
}): void {
  if (typeof window === "undefined") return;

  // 1. Faz vault dos dados operacionais de Produção caso ainda não exista vault salvo
  try {
    if (!localStorage.getItem(DEMO_PROD_VAULT_KEY)) {
      const prodSnapshot = getAllOperationalKeysFromStorage();
      localStorage.setItem(DEMO_PROD_VAULT_KEY, JSON.stringify(prodSnapshot));
    }
  } catch {
    // ignore
  }

  // 2. Marca flag de sessão demo ativa
  try {
    localStorage.setItem(DEMO_SESSION_FLAG_KEY, "true");
  } catch {}

  const ns = testerUser?.id
    ? testerUser.id.replace(/[^a-zA-Z0-9_-]/g, "_")
    : getDemoNamespace();
  const churchName =
    (testerUser?.church && testerUser.church.trim()) ||
    getDemoChurchName();

  // 3. Limpa localStorage operacional para evitar vazamento de produção
  clearAllOperationalKeysFromStorage();

  // 4. Restaura workspace demo anterior deste testador (se houver) ou inicia vazio
  let restoredWs = false;
  try {
    const savedWs = localStorage.getItem(`${DEMO_WS_PREFIX}${ns}`);
    if (savedWs) {
      const parsed = JSON.parse(savedWs);
      if (parsed && typeof parsed === "object" && Object.keys(parsed).length > 0) {
        applyStorageSnapshot(parsed);
        restoredWs = true;
      }
    }
  } catch {
    restoredWs = false;
  }

  if (!restoredWs) {
    initializeEmptyDemoLocalStorage(churchName);
  }

  // 5. Inicializa banco em memória/localStorage do sandbox (vazio por padrão)
  delete memoryDbCache[ns];
  const store = getDemoStore(ns);
  if (!store.branches || Object.keys(store.branches).length === 0) {
    store.branches = getDefaultBranchesCollection(churchName);
  }
  persistDemoStore(ns);

  notifyAllDemoCollections();
  window.dispatchEvent(new Event(DEMO_MODE_CHANGED_EVENT));
  window.dispatchEvent(new Event("churchConfigUpdated"));
  window.dispatchEvent(new Event("storage"));
}

export function exitDemoSandbox(): void {
  if (typeof window === "undefined") return;

  const wasDemo = isDemoSession();
  const ns = getDemoNamespace();

  // 1. Salva estado local atual da demonstração no namespace do testador
  if (wasDemo) {
    try {
      const demoWsSnapshot = getAllOperationalKeysFromStorage();
      localStorage.setItem(`${DEMO_WS_PREFIX}${ns}`, JSON.stringify(demoWsSnapshot));
    } catch {}
  }

  // 2. Remove flag demo e chaves operacionais da demonstração
  localStorage.removeItem(DEMO_SESSION_FLAG_KEY);
  clearAllOperationalKeysFromStorage();

  // 3. Restaura cache operacional de Produção do vault (se existir)
  try {
    const vaultRaw = localStorage.getItem(DEMO_PROD_VAULT_KEY);
    if (vaultRaw) {
      const vault = JSON.parse(vaultRaw);
      if (vault && typeof vault === "object") {
        applyStorageSnapshot(vault);
      }
      localStorage.removeItem(DEMO_PROD_VAULT_KEY);
    }
  } catch {
    // ignore
  }

  notifyAllDemoCollections();
  window.dispatchEvent(new Event(DEMO_MODE_CHANGED_EVENT));
  window.dispatchEvent(new Event("churchConfigUpdated"));
  window.dispatchEvent(new Event("storage"));
}

export function resetDemoSandboxData(): void {
  if (typeof window === "undefined") return;
  const ns = getDemoNamespace();
  const churchName = getDemoChurchName();

  // Zera banco sandbox mantendo apenas 1 sede genérica vazia
  const emptyStore: StoreCollectionMap = {
    branches: getDefaultBranchesCollection(churchName),
  };
  memoryDbCache[ns] = emptyStore;
  try {
    localStorage.setItem(`${DEMO_DB_PREFIX}${ns}`, JSON.stringify(emptyStore));
    localStorage.removeItem(`${DEMO_WS_PREFIX}${ns}`);
  } catch {}

  clearAllOperationalKeysFromStorage();
  initializeEmptyDemoLocalStorage(churchName);

  notifyAllDemoCollections();
  window.dispatchEvent(new Event(DEMO_MODE_CHANGED_EVENT));
  window.dispatchEvent(new Event("churchConfigUpdated"));
  window.dispatchEvent(new Event("storage"));
}

export function seedDemoSampleData(): void {
  if (typeof window === "undefined") return;
  const ns = getDemoNamespace();
  const churchName = getDemoChurchName();
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const prevDate = new Date(yyyy, now.getMonth() - 1, 15);
  const prevYyyy = prevDate.getFullYear();
  const prevMm = String(prevDate.getMonth() + 1).padStart(2, "0");
  const todayDay = String(now.getDate()).padStart(2, "0");

  const nextWeek = new Date(now.getTime() + 5 * 86400000);
  const nextWeekIso = nextWeek.toISOString().split("T")[0];
  const nextMonth = new Date(now.getTime() + 12 * 86400000);
  const nextMonthIso = nextMonth.toISOString().split("T")[0];

  const demoBranches: Record<string, any> = {
    sede: {
      name: churchName,
      type: "sede",
      address: "Rua das Flores, 100 - Centro (Endereço Fictício)",
      pastor: "Pr. Marcos Exemplo",
      createdAt: serializeDemoValue(Timestamp.now()),
    },
    filial_exemplo: {
      name: "Congregação Bairro Esperança (Exemplo)",
      type: "filial",
      address: "Av. Central, 450 - Bairro Esperança (Endereço Fictício)",
      pastor: "Ev. Paulo Modelo",
      createdAt: serializeDemoValue(Timestamp.now()),
    },
  };

  const demoMembers: Record<string, any> = {
    demo_mem_1: {
      name: "João Pedro Exemplo",
      email: "joao.exemplo@igrejamodelo.demo",
      phone: "(11) 99999-1001",
      role: "Pastor Titular",
      cargo: "Pastor Titular",
      status: "ativo",
      birthDate: `${yyyy - 42}-${mm}-${todayDay}`,
      dataNascimento: `${todayDay}/${mm}/${yyyy - 42}`,
      branchId: "sede",
      cpf: "000.000.000-01",
      endereco: "Rua Exemplo A, 10",
      bairro: "Centro",
      cidade: "Cidade Modelo - SP",
      createdAt: serializeDemoValue(Timestamp.now()),
    },
    demo_mem_2: {
      name: "Maria Clara Modelo",
      email: "maria.modelo@igrejamodelo.demo",
      phone: "(11) 99999-1002",
      role: "Tesoureira",
      cargo: "Tesoureira",
      status: "ativo",
      birthDate: `1988-05-14`,
      dataNascimento: "14/05/1988",
      branchId: "sede",
      cpf: "000.000.000-02",
      endereco: "Av. Exemplo B, 200",
      bairro: "Jardim Sul",
      cidade: "Cidade Modelo - SP",
      createdAt: serializeDemoValue(Timestamp.now()),
    },
    demo_mem_3: {
      name: "Lucas Gabriel Fictício",
      email: "lucas.ficticio@igrejamodelo.demo",
      phone: "(11) 99999-1003",
      role: "Diácono",
      cargo: "Diácono",
      status: "ativo",
      birthDate: `1992-${mm}-20`,
      dataNascimento: `20/${mm}/1992`,
      branchId: "sede",
      endereco: "Rua das Acácias, 45",
      bairro: "Centro",
      cidade: "Cidade Modelo - SP",
      createdAt: serializeDemoValue(Timestamp.now()),
    },
    demo_mem_4: {
      name: "Ana Beatriz Amostra",
      email: "ana.amostra@igrejamodelo.demo",
      phone: "(11) 99999-1004",
      role: "Secretária",
      cargo: "Secretária",
      status: "ativo",
      birthDate: `1995-09-08`,
      dataNascimento: "08/09/1995",
      branchId: "filial_exemplo",
      endereco: "Av. Central, 310",
      bairro: "Esperança",
      cidade: "Cidade Modelo - SP",
      createdAt: serializeDemoValue(Timestamp.now()),
    },
    demo_mem_5: {
      name: "Rafael Costa Demonstração",
      email: "rafael.demo@igrejamodelo.demo",
      phone: "(11) 99999-1005",
      role: "Membro",
      cargo: "Membro",
      status: "ativo",
      birthDate: `2000-11-22`,
      dataNascimento: "22/11/2000",
      branchId: "filial_exemplo",
      endereco: "Rua da Paz, 88",
      bairro: "Esperança",
      cidade: "Cidade Modelo - SP",
      createdAt: serializeDemoValue(Timestamp.now()),
    },
  };

  const demoTransactions: Record<string, any> = {
    demo_tx_1: {
      type: "entrada",
      category: "Dízimos",
      description: "Dízimo Fictício - Culto de Domingo",
      amount: 3250.0,
      date: `${yyyy}-${mm}-05`,
      paymentMethod: "Pix",
      status: "Pago",
      branchId: "sede",
      memberId: "demo_mem_1",
      memberName: "João Pedro Exemplo",
      createdAt: serializeDemoValue(Timestamp.now()),
    },
    demo_tx_2: {
      type: "entrada",
      category: "Ofertas",
      description: "Ofertas Voluntárias - Culto de Quarta (Exemplo)",
      amount: 1480.5,
      date: `${yyyy}-${mm}-10`,
      paymentMethod: "Dinheiro",
      status: "Pago",
      branchId: "sede",
      createdAt: serializeDemoValue(Timestamp.now()),
    },
    demo_tx_3: {
      type: "entrada",
      category: "Dízimos",
      description: "Dízimos da Congregação Bairro Esperança (Exemplo)",
      amount: 1620.0,
      date: `${yyyy}-${mm}-12`,
      paymentMethod: "Transferência",
      status: "Pago",
      branchId: "filial_exemplo",
      createdAt: serializeDemoValue(Timestamp.now()),
    },
    demo_tx_4: {
      type: "saida",
      category: "Energia e Água",
      description: "Conta de Energia Elétrica - Sede (Fictícia)",
      amount: 485.9,
      date: `${yyyy}-${mm}-08`,
      paymentMethod: "Boleto",
      status: "Pago",
      branchId: "sede",
      createdAt: serializeDemoValue(Timestamp.now()),
    },
    demo_tx_5: {
      type: "saida",
      category: "Ação Social e Missões",
      description: "Cestas Básicas - Assistência Social (Exemplo)",
      amount: 650.0,
      date: `${yyyy}-${mm}-14`,
      paymentMethod: "Cartão de Débito",
      status: "Pago",
      branchId: "sede",
      createdAt: serializeDemoValue(Timestamp.now()),
    },
    demo_tx_6: {
      type: "entrada",
      category: "Dízimos",
      description: "Receita Consolidada Mês Anterior (Exemplo)",
      amount: 4900.0,
      date: `${prevYyyy}-${prevMm}-15`,
      paymentMethod: "Pix",
      status: "Pago",
      branchId: "sede",
      createdAt: serializeDemoValue(Timestamp.now()),
    },
    demo_tx_7: {
      type: "saida",
      category: "Manutenção",
      description: "Material de Limpeza e Manutenção (Exemplo)",
      amount: 820.0,
      date: `${prevYyyy}-${prevMm}-20`,
      paymentMethod: "Dinheiro",
      status: "Pago",
      branchId: "sede",
      createdAt: serializeDemoValue(Timestamp.now()),
    },
  };

  const demoEvents: Record<string, any> = {
    demo_ev_1: {
      title: "Culto de Celebração e Família (Exemplo)",
      start: `${nextWeekIso}T19:30`,
      end: `${nextWeekIso}T21:30`,
      date: nextWeekIso,
      type: "Culto",
      location: "Templo Sede Modelo",
      description: "Evento fictício de demonstração na agenda da igreja.",
      branchId: "sede",
      createdAt: serializeDemoValue(Timestamp.now()),
    },
    demo_ev_2: {
      title: "Reunião de Liderança e Tesouraria (Exemplo)",
      start: `${nextMonthIso}T19:00`,
      end: `${nextMonthIso}T20:30`,
      date: nextMonthIso,
      type: "Reunião",
      location: "Sala Anexo",
      description: "Reunião fictícia para alinhamento mensal.",
      branchId: "filial_exemplo",
      createdAt: serializeDemoValue(Timestamp.now()),
    },
  };

  const demoAssets: Record<string, any> = {
    demo_asset_1: {
      name: "Mesa de Som Digital 16 Canais (Exemplo)",
      tag: "PAT-DEMO-001",
      category: "Som e Áudio",
      location: "Templo Sede",
      branchId: "sede",
      value: 4500.0,
      status: "Ativo",
      purchaseDate: `${yyyy}-01-15`,
      createdAt: serializeDemoValue(Timestamp.now()),
    },
    demo_asset_2: {
      name: "Projetor Multimídia HD (Exemplo)",
      tag: "PAT-DEMO-002",
      category: "Multimídia",
      location: "Auditório Principal",
      branchId: "sede",
      value: 2800.0,
      status: "Ativo",
      purchaseDate: `${yyyy}-03-10`,
      createdAt: serializeDemoValue(Timestamp.now()),
    },
    demo_asset_3: {
      name: "Conjunto de 40 Cadeiras Estofadas (Exemplo)",
      tag: "PAT-DEMO-003",
      category: "Mobiliário",
      location: "Congregação Bairro Esperança",
      branchId: "filial_exemplo",
      value: 6200.0,
      status: "Ativo",
      purchaseDate: `${yyyy}-02-05`,
      createdAt: serializeDemoValue(Timestamp.now()),
    },
  };

  const demoFornecedores: Record<string, any> = {
    demo_forn_1: {
      name: "Distribuidora Energia Modelo Ltda (Exemplo)",
      cnpj: "00.000.000/0001-00",
      category: "Utilidades",
      phone: "(11) 3000-0001",
      email: "contato@energiamodelo.demo",
      createdAt: serializeDemoValue(Timestamp.now()),
    },
    demo_forn_2: {
      name: "Papelaria & Suprimentos Esperança (Exemplo)",
      cnpj: "00.000.000/0002-00",
      category: "Escritório",
      phone: "(11) 3000-0002",
      email: "vendas@papelariaexemplo.demo",
      createdAt: serializeDemoValue(Timestamp.now()),
    },
  };

  const demoNotifications: Record<string, any> = {
    demo_notif_1: {
      title: "Dados Fictícios Carregados",
      message:
        "Dados de exemplo foram carregados apenas neste navegador para você explorar gráficos, relatórios e carnês.",
      link: "/",
      read: false,
      createdAt: serializeDemoValue(Timestamp.now()),
    },
  };

  const store: StoreCollectionMap = {
    branches: demoBranches,
    members: demoMembers,
    transactions: demoTransactions,
    events: demoEvents,
    assets: demoAssets,
    fornecedores: demoFornecedores,
    notifications: demoNotifications,
  };

  memoryDbCache[ns] = store;
  persistDemoStore(ns);

  const demoBranchList = Object.entries(demoBranches).map(([id, b]) => ({
    id,
    name: b.name,
    type: b.type,
    address: b.address,
    pastor: b.pastor,
  }));

  const demoConfig = {
    nome: churchName,
    cnpj: "00.000.000/0001-00",
    endereco: "Rua das Flores, 100",
    bairro: "Centro",
    cidade: "Cidade Modelo - SP",
    cep: "00000-000",
    pastorTitular: "Pr. Marcos Exemplo",
    tesoureiro1: "Maria Clara Modelo",
    secretario1: "Ana Beatriz Amostra",
    usarConselhoFiscal: true,
    conselhoFiscal1: "1º Conselheiro Exemplo",
    conselhoFiscal2: "2º Conselheiro Exemplo",
    conselhoFiscal3: "3º Conselheiro Exemplo",
    logoDataUrl: "",
  };

  try {
    localStorage.setItem("churchBranches", JSON.stringify(demoBranchList));
    localStorage.setItem("churchActiveBranch", "all");
    localStorage.setItem("churchConfig", JSON.stringify(demoConfig));
    localStorage.setItem(
      "churchMembers",
      JSON.stringify(Object.entries(demoMembers).map(([id, d]) => ({ id, ...hydrateDemoValue(d) })))
    );
    localStorage.setItem(
      "churchTransactions",
      JSON.stringify(Object.entries(demoTransactions).map(([id, d]) => ({ id, ...hydrateDemoValue(d) })))
    );
    localStorage.setItem(
      "churchAssets",
      JSON.stringify(Object.entries(demoAssets).map(([id, d]) => ({ id, ...hydrateDemoValue(d) })))
    );
  } catch {}

  notifyAllDemoCollections();
  window.dispatchEvent(new Event(DEMO_MODE_CHANGED_EVENT));
  window.dispatchEvent(new Event("churchConfigUpdated"));
  window.dispatchEvent(new Event("storage"));
}

// ---------- Bootstrap síncrono no carregamento do módulo ----------

export function bootstrapDemoStorageIfNeeded(): void {
  if (typeof window === "undefined") return;
  const activeDemo = isDemoSession();
  const hasVault = Boolean(localStorage.getItem(DEMO_PROD_VAULT_KEY));

  if (activeDemo) {
    // Garante que o vault de produção foi preservado e estamos com a flag ativa
    if (!hasVault) {
      enterDemoSandbox(getDemoUser() || undefined);
    } else {
      try {
        localStorage.setItem(DEMO_SESSION_FLAG_KEY, "true");
      } catch {}
    }
  } else if (hasVault) {
    // Sessão não é mais demo mas havia vault pendente: restaurar produção imediatamente
    exitDemoSandbox();
  }
}

bootstrapDemoStorageIfNeeded();
