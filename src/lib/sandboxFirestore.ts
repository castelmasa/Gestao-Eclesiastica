import {
  Timestamp,
  addDoc as fbAddDoc,
  collection as fbCollection,
  deleteDoc as fbDeleteDoc,
  doc as fbDoc,
  getDoc as fbGetDoc,
  getDocFromServer as fbGetDocFromServer,
  getDocs as fbGetDocs,
  limit as fbLimit,
  onSnapshot as fbOnSnapshot,
  orderBy as fbOrderBy,
  query as fbQuery,
  serverTimestamp as fbServerTimestamp,
  setDoc as fbSetDoc,
  updateDoc as fbUpdateDoc,
  where as fbWhere,
  WhereFilterOp,
  OrderByDirection,
} from "firebase/firestore";
import {
  isDemoSession,
  getDemoStore,
  persistDemoStore,
  subscribeDemoCollection,
  notifyDemoCollection,
  serializeDemoValue,
  hydrateDemoValue,
} from "./demoSandbox";
import { toast } from "sonner";

export { Timestamp };

const QUOTA_COOLDOWN_KEY = "church_fs_write_quota_until";
let writeQuotaExhaustedUntil = (() => {
  try {
    const raw = localStorage.getItem(QUOTA_COOLDOWN_KEY);
    return raw ? Number(raw) || 0 : 0;
  } catch {
    return 0;
  }
})();
let quotaToastShown = false;

export function isFirestoreWriteQuotaExhausted(): boolean {
  return Date.now() < writeQuotaExhaustedUntil;
}

function isQuotaExceededError(err: unknown): boolean {
  const code = String((err as any)?.code || "").toLowerCase();
  const msg = String((err as any)?.message || err || "").toLowerCase();
  return (
    code.includes("resource-exhausted") ||
    msg.includes("resource-exhausted") ||
    msg.includes("quota limit exceeded") ||
    msg.includes("quota exceeded")
  );
}

async function runGuardedWrite<T>(fn: () => Promise<T>): Promise<T> {
  if (isFirestoreWriteQuotaExhausted()) {
    const err = new Error("Quota limit exceeded: free daily Firestore write units exhausted.");
    (err as any).code = "resource-exhausted";
    throw err;
  }
  try {
    return await fn();
  } catch (err) {
    if (isQuotaExceededError(err)) {
      writeQuotaExhaustedUntil = Date.now() + 10 * 60_000;
      try {
        localStorage.setItem(QUOTA_COOLDOWN_KEY, String(writeQuotaExhaustedUntil));
      } catch {}
      if (!quotaToastShown) {
        quotaToastShown = true;
        toast.warning(
          "Cota diária gratuita de gravações do Firestore atingida. Alterações seguem em cache local até a renovação diária da cota.",
          { duration: 9000 }
        );
      }
    }
    throw err;
  }
}

interface DemoCollectionRef {
  __demoType: "collection";
  path: string;
}

interface DemoDocRef {
  __demoType: "doc";
  collectionPath: string;
  id: string;
  path: string;
}

interface DemoWhereConstraint {
  __demoConstraint: "where";
  field: string;
  op: WhereFilterOp;
  value: any;
}

interface DemoOrderByConstraint {
  __demoConstraint: "orderBy";
  field: string;
  direction: OrderByDirection;
}

interface DemoLimitConstraint {
  __demoConstraint: "limit";
  count: number;
}

type DemoConstraint =
  | DemoWhereConstraint
  | DemoOrderByConstraint
  | DemoLimitConstraint;

interface DemoQueryRef {
  __demoType: "query";
  path: string;
  constraints: DemoConstraint[];
}

function isDemoRef(obj: any): obj is DemoCollectionRef | DemoDocRef | DemoQueryRef {
  return Boolean(obj && typeof obj === "object" && typeof obj.__demoType === "string");
}

function isDemoConstraint(obj: any): obj is DemoConstraint {
  return Boolean(obj && typeof obj === "object" && typeof obj.__demoConstraint === "string");
}

function generateDemoId(): string {
  return `demo_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function getNestedValue(obj: any, fieldPath: string): any {
  if (!obj || typeof obj !== "object") return undefined;
  if (fieldPath in obj) return obj[fieldPath];
  const parts = fieldPath.split(".");
  let cur = obj;
  for (const part of parts) {
    if (cur == null || typeof cur !== "object") return undefined;
    cur = cur[part];
  }
  return cur;
}

function setNestedValue(target: Record<string, any>, fieldPath: string, value: any): void {
  if (!fieldPath.includes(".")) {
    target[fieldPath] = value;
    return;
  }
  const parts = fieldPath.split(".");
  let cur = target;
  for (let i = 0; i < parts.length - 1; i++) {
    const key = parts[i];
    if (!cur[key] || typeof cur[key] !== "object") {
      cur[key] = {};
    }
    cur = cur[key];
  }
  cur[parts[parts.length - 1]] = value;
}

function normalizeComparable(v: any): any {
  if (v instanceof Timestamp) return v.toMillis();
  if (v instanceof Date) return v.getTime();
  if (v && typeof v === "object" && typeof v.seconds === "number") {
    return v.seconds * 1000;
  }
  return v;
}

function matchesWhere(docData: any, c: DemoWhereConstraint): boolean {
  const fieldVal = getNestedValue(docData, c.field);
  const lhs = normalizeComparable(fieldVal);
  const rhs = normalizeComparable(c.value);

  switch (c.op) {
    case "==":
      return lhs === rhs;
    case "!=":
      return lhs !== rhs;
    case "<":
      return lhs < rhs;
    case "<=":
      return lhs <= rhs;
    case ">":
      return lhs > rhs;
    case ">=":
      return lhs >= rhs;
    case "in":
      return Array.isArray(c.value) && c.value.map(normalizeComparable).includes(lhs);
    case "not-in":
      return Array.isArray(c.value) && !c.value.map(normalizeComparable).includes(lhs);
    case "array-contains":
      return Array.isArray(fieldVal) && fieldVal.includes(c.value);
    case "array-contains-any":
      return (
        Array.isArray(fieldVal) &&
        Array.isArray(c.value) &&
        c.value.some((item) => fieldVal.includes(item))
      );
    default:
      return true;
  }
}

function buildDemoDocSnapshot(collectionPath: string, id: string, rawData: any | undefined) {
  const exists = rawData !== undefined && rawData !== null;
  const hydrated = exists ? hydrateDemoValue(rawData) : undefined;
  return {
    id,
    ref: {
      __demoType: "doc",
      collectionPath,
      id,
      path: `${collectionPath}/${id}`,
    } as DemoDocRef,
    exists: () => exists,
    data: () => (exists ? hydrated : undefined),
    get: (field: string) => (exists ? getNestedValue(hydrated, field) : undefined),
  };
}

function buildDemoQuerySnapshot(target: DemoCollectionRef | DemoQueryRef) {
  const store = getDemoStore();
  const colMap = store[target.path] || {};
  let entries = Object.entries(colMap).map(([id, raw]) => ({
    id,
    data: hydrateDemoValue(raw),
    raw,
  }));

  const constraints = target.__demoType === "query" ? target.constraints : [];

  for (const c of constraints) {
    if (c.__demoConstraint === "where") {
      entries = entries.filter((item) => matchesWhere({ id: item.id, ...item.data }, c));
    }
  }

  const orderConstraints = constraints.filter(
    (c): c is DemoOrderByConstraint => c.__demoConstraint === "orderBy"
  );
  if (orderConstraints.length > 0) {
    entries.sort((a, b) => {
      for (const oc of orderConstraints) {
        const va = normalizeComparable(getNestedValue(a.data, oc.field));
        const vb = normalizeComparable(getNestedValue(b.data, oc.field));
        let cmp = 0;
        if (va === vb) cmp = 0;
        else if (va === undefined || va === null) cmp = -1;
        else if (vb === undefined || vb === null) cmp = 1;
        else if (typeof va === "string" && typeof vb === "string") cmp = va.localeCompare(vb);
        else cmp = va < vb ? -1 : 1;

        if (cmp !== 0) {
          return oc.direction === "desc" ? -cmp : cmp;
        }
      }
      return 0;
    });
  }

  const limitConstraint = constraints.find(
    (c): c is DemoLimitConstraint => c.__demoConstraint === "limit"
  );
  if (limitConstraint) {
    entries = entries.slice(0, Math.max(0, limitConstraint.count));
  }

  const docs = entries.map((e) => buildDemoDocSnapshot(target.path, e.id, e.raw));

  return {
    docs,
    empty: docs.length === 0,
    size: docs.length,
    forEach: (callback: (docSnap: any) => void) => {
      docs.forEach(callback);
    },
  };
}

// ---------- API Exportada Compatível com firebase/firestore ----------

export function serverTimestamp(): any {
  if (isDemoSession()) {
    return { __isDemoServerTimestamp: true };
  }
  return fbServerTimestamp();
}

export function collection(dbOrParent: any, ...pathSegments: string[]): any {
  if (isDemoSession() || isDemoRef(dbOrParent)) {
    const basePath = isDemoRef(dbOrParent) ? dbOrParent.path : "";
    const fullPath = [basePath, ...pathSegments].filter(Boolean).join("/");
    return {
      __demoType: "collection",
      path: fullPath,
    } as DemoCollectionRef;
  }
  return fbCollection(dbOrParent, ...(pathSegments as [string, ...string[]]));
}

export function doc(dbOrColRef: any, ...pathSegments: string[]): any {
  if (isDemoSession() || isDemoRef(dbOrColRef)) {
    if (isDemoRef(dbOrColRef) && dbOrColRef.__demoType === "collection") {
      const id = pathSegments[0] || generateDemoId();
      return {
        __demoType: "doc",
        collectionPath: dbOrColRef.path,
        id,
        path: `${dbOrColRef.path}/${id}`,
      } as DemoDocRef;
    }
    const cleanSegments = pathSegments.filter(Boolean);
    if (cleanSegments.length === 1) {
      const colPath = cleanSegments[0];
      const id = generateDemoId();
      return {
        __demoType: "doc",
        collectionPath: colPath,
        id,
        path: `${colPath}/${id}`,
      } as DemoDocRef;
    }
    const id = cleanSegments[cleanSegments.length - 1];
    const colPath = cleanSegments.slice(0, -1).join("/");
    return {
      __demoType: "doc",
      collectionPath: colPath,
      id,
      path: `${colPath}/${id}`,
    } as DemoDocRef;
  }
  return fbDoc(dbOrColRef, ...(pathSegments as [string, ...string[]]));
}

export function where(field: string, op: WhereFilterOp, value: any): any {
  if (isDemoSession()) {
    return {
      __demoConstraint: "where",
      field,
      op,
      value,
    } as DemoWhereConstraint;
  }
  return fbWhere(field, op, value);
}

export function orderBy(field: string, direction: OrderByDirection = "asc"): any {
  if (isDemoSession()) {
    return {
      __demoConstraint: "orderBy",
      field,
      direction,
    } as DemoOrderByConstraint;
  }
  return fbOrderBy(field, direction);
}

export function limit(count: number): any {
  if (isDemoSession()) {
    return {
      __demoConstraint: "limit",
      count,
    } as DemoLimitConstraint;
  }
  return fbLimit(count);
}

export function query(target: any, ...constraints: any[]): any {
  if (isDemoSession() || isDemoRef(target) || constraints.some(isDemoConstraint)) {
    const baseConstraints: DemoConstraint[] =
      target?.__demoType === "query" ? target.constraints : [];
    const merged = [
      ...baseConstraints,
      ...constraints.filter(isDemoConstraint),
    ];
    return {
      __demoType: "query",
      path: target?.path || "",
      constraints: merged,
    } as DemoQueryRef;
  }
  return fbQuery(target, ...constraints);
}

export async function getDoc(docRef: any): Promise<any> {
  if (isDemoSession() || isDemoRef(docRef)) {
    const store = getDemoStore();
    const col = store[docRef.collectionPath] || {};
    const raw = col[docRef.id];
    return buildDemoDocSnapshot(docRef.collectionPath, docRef.id, raw);
  }
  return fbGetDoc(docRef);
}

export async function getDocFromServer(docRef: any): Promise<any> {
  if (isDemoSession() || isDemoRef(docRef)) {
    return getDoc(docRef);
  }
  return fbGetDocFromServer(docRef);
}

export async function getDocs(target: any): Promise<any> {
  if (isDemoSession() || isDemoRef(target)) {
    return buildDemoQuerySnapshot(target);
  }
  return fbGetDocs(target);
}

export async function addDoc(colRef: any, data: Record<string, any>): Promise<any> {
  if (isDemoSession() || isDemoRef(colRef)) {
    const store = getDemoStore();
    if (!store[colRef.path]) store[colRef.path] = {};
    const id = generateDemoId();
    store[colRef.path][id] = serializeDemoValue(data);
    persistDemoStore();
    notifyDemoCollection(colRef.path);
    return {
      __demoType: "doc",
      collectionPath: colRef.path,
      id,
      path: `${colRef.path}/${id}`,
    } as DemoDocRef;
  }
  return runGuardedWrite(() => fbAddDoc(colRef, data));
}

export async function setDoc(
  docRef: any,
  data: Record<string, any>,
  options?: { merge?: boolean }
): Promise<void> {
  if (isDemoSession() || isDemoRef(docRef)) {
    const store = getDemoStore();
    if (!store[docRef.collectionPath]) store[docRef.collectionPath] = {};
    const serialized = serializeDemoValue(data);
    if (options?.merge && store[docRef.collectionPath][docRef.id]) {
      store[docRef.collectionPath][docRef.id] = {
        ...store[docRef.collectionPath][docRef.id],
        ...serialized,
      };
    } else {
      store[docRef.collectionPath][docRef.id] = serialized;
    }
    persistDemoStore();
    notifyDemoCollection(docRef.collectionPath);
    return;
  }
  return runGuardedWrite(() =>
    options ? fbSetDoc(docRef, data, options) : fbSetDoc(docRef, data)
  );
}

export async function updateDoc(docRef: any, data: Record<string, any>): Promise<void> {
  if (isDemoSession() || isDemoRef(docRef)) {
    const store = getDemoStore();
    if (!store[docRef.collectionPath]) store[docRef.collectionPath] = {};
    const existing = { ...(store[docRef.collectionPath][docRef.id] || {}) };
    const serialized = serializeDemoValue(data);
    for (const [k, v] of Object.entries(serialized)) {
      setNestedValue(existing, k, v);
    }
    store[docRef.collectionPath][docRef.id] = existing;
    persistDemoStore();
    notifyDemoCollection(docRef.collectionPath);
    return;
  }
  return runGuardedWrite(() => fbUpdateDoc(docRef, data));
}

export async function deleteDoc(docRef: any): Promise<void> {
  if (isDemoSession() || isDemoRef(docRef)) {
    const store = getDemoStore();
    if (store[docRef.collectionPath]) {
      delete store[docRef.collectionPath][docRef.id];
      persistDemoStore();
      notifyDemoCollection(docRef.collectionPath);
    }
    return;
  }
  return runGuardedWrite(() => fbDeleteDoc(docRef));
}

export function onSnapshot(
  target: any,
  onNextOrObserver: any,
  onError?: any
): () => void {
  if (isDemoSession() || isDemoRef(target)) {
    const nextCb =
      typeof onNextOrObserver === "function"
        ? onNextOrObserver
        : onNextOrObserver?.next;
    const errCb =
      typeof onError === "function"
        ? onError
        : onNextOrObserver?.error;

    const emitSnapshot = () => {
      try {
        if (!nextCb) return;
        if (target.__demoType === "doc") {
          const store = getDemoStore();
          const col = store[target.collectionPath] || {};
          const snap = buildDemoDocSnapshot(
            target.collectionPath,
            target.id,
            col[target.id]
          );
          nextCb(snap);
        } else {
          const snap = buildDemoQuerySnapshot(target);
          nextCb(snap);
        }
      } catch (err) {
        if (errCb) errCb(err);
      }
    };

    const colPath =
      target.__demoType === "doc" ? target.collectionPath : target.path;

    // Dispara inicialmente de forma assíncrona como no Firestore real
    const timer = setTimeout(emitSnapshot, 0);
    const unsub = subscribeDemoCollection(colPath, emitSnapshot);

    return () => {
      clearTimeout(timer);
      unsub();
    };
  }

  return onError
    ? fbOnSnapshot(target, onNextOrObserver, onError)
    : fbOnSnapshot(target, onNextOrObserver);
}
