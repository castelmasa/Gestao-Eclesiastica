import { onAuthStateChanged } from "firebase/auth";
import { auth, db } from "./firebase";
import { collection, doc, onSnapshot, setDoc } from "./sandboxFirestore";
import { isFallbackDefaultLogo } from "./churchLogoHelper";
import { isDemoSession, DEMO_MODE_CHANGED_EVENT } from "./demoSandbox";

/**
 * Remove eventuais SVGs de fallback gravados acidentalmente no localStorage
 * por versões anteriores, evitando que escondam o logotipo real dos Parâmetros.
 */
export function sanitizeChurchConfigObj<T extends Record<string, any>>(raw: T): T {
  if (!raw || typeof raw !== "object") return raw;
  const copy: any = { ...raw };
  if (copy.logoDataUrl && isFallbackDefaultLogo(copy.logoDataUrl)) {
    copy.logoDataUrl = "";
  }
  return copy;
}

/**
 * Mescla duas configurações ignorando valores vazios, nulos ou placeholders padrão,
 * permitindo que congregações herdem o logotipo e dados da Sede quando não
 * tiverem um logotipo próprio.
 */
export function mergeChurchConfigs(base: any = {}, override: any = {}): any {
  const cleanBase = sanitizeChurchConfigObj(base);
  const cleanOverride = sanitizeChurchConfigObj(override);
  const merged: any = { ...cleanBase };
  for (const [k, v] of Object.entries(cleanOverride)) {
    if (v === "" || v === null || v === undefined) continue;
    if (k === "logoDataUrl" && isFallbackDefaultLogo(String(v))) continue;
    merged[k] = v;
  }
  return merged;
}

/**
 * Converte qualquer imagem enviada (inclusive SVG, WebP ou PNG/JPEG grande)
 * para PNG DataURL nítido e compacto, garantindo 100% de compatibilidade com
 * jsPDF e mantendo o documento leve para sincronizar com o Firestore.
 */
export function normalizeLogoToPngDataUrl(
  dataUrl: string,
  maxDim = 512
): Promise<string> {
  return new Promise((resolve) => {
    if (!dataUrl || typeof dataUrl !== "string") {
      resolve(dataUrl);
      return;
    }
    try {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => {
        try {
          const w = img.naturalWidth || img.width || 256;
          const h = img.naturalHeight || img.height || 256;
          const scale = Math.min(1, maxDim / Math.max(w, h));
          const targetW = Math.max(1, Math.round(w * scale));
          const targetH = Math.max(1, Math.round(h * scale));

          const canvas = document.createElement("canvas");
          canvas.width = targetW;
          canvas.height = targetH;
          const ctx = canvas.getContext("2d");
          if (!ctx) {
            resolve(dataUrl);
            return;
          }
          ctx.clearRect(0, 0, targetW, targetH);
          ctx.drawImage(img, 0, 0, targetW, targetH);
          const pngUrl = canvas.toDataURL("image/png");
          // Se por algum motivo ficar muito grande para o Firestore (>650KB), reduz um pouco
          if (pngUrl.length > 650_000) {
            const smallCanvas = document.createElement("canvas");
            const sScale = Math.min(1, 320 / Math.max(w, h));
            smallCanvas.width = Math.max(1, Math.round(w * sScale));
            smallCanvas.height = Math.max(1, Math.round(h * sScale));
            const sCtx = smallCanvas.getContext("2d");
            if (sCtx) {
              sCtx.clearRect(0, 0, smallCanvas.width, smallCanvas.height);
              sCtx.drawImage(img, 0, 0, smallCanvas.width, smallCanvas.height);
              resolve(smallCanvas.toDataURL("image/png"));
              return;
            }
          }
          resolve(pngUrl);
        } catch {
          resolve(dataUrl);
        }
      };
      img.onerror = () => resolve(dataUrl);
      img.src = dataUrl;
    } catch {
      resolve(dataUrl);
    }
  });
}

/**
 * Varre o localStorage na inicialização para limpar qualquer SVG fallback
 * gravado em chaves antigas de Parâmetros ou logo.
 */
export function purgeFallbackLogosFromLocalStorage(): void {
  try {
    if (typeof window === "undefined" || !window.localStorage) return;

    const directKeys = ["churchLogoDataUrl", "church_logo", "churchLogo"];
    for (const k of directKeys) {
      const val = localStorage.getItem(k);
      if (val && isFallbackDefaultLogo(val)) {
        localStorage.removeItem(k);
      }
    }

    const keysToClean: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && (k === "churchConfig" || k.startsWith("churchConfig_"))) {
        keysToClean.push(k);
      }
    }

    for (const key of keysToClean) {
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      try {
        const parsed = JSON.parse(raw);
        if (parsed?.logoDataUrl && isFallbackDefaultLogo(parsed.logoDataUrl)) {
          parsed.logoDataUrl = "";
          localStorage.setItem(key, JSON.stringify(parsed));
        }
      } catch {}
    }
  } catch (err) {
    console.warn("Aviso ao higienizar logos em cache:", err);
  }
}

/**
 * Persiste os Parâmetros da igreja (incluindo logotipo oficial e assinaturas)
 * na coleção church_config do Firestore para compartilhar entre navegadores e relatórios.
 */
export async function saveChurchConfigToFirestore(
  branchId: string,
  configData: Record<string, any>
): Promise<void> {
  const docId = !branchId || branchId === "all" || branchId === "sede" ? "sede" : branchId;
  const sanitized = sanitizeChurchConfigObj(configData);

  try {
    let payload: any = {
      ...sanitized,
      branchId: docId,
      updatedAt: new Date().toISOString()
    };

    // Garante logotipo compatível com PDF & abaixo do limite do Firestore
    if (payload.logoDataUrl && !isFallbackDefaultLogo(payload.logoDataUrl)) {
      if (
        payload.logoDataUrl.startsWith("data:image/svg+xml") ||
        payload.logoDataUrl.length > 650_000
      ) {
        payload.logoDataUrl = await normalizeLogoToPngDataUrl(payload.logoDataUrl, 400);
      }
    }

    await setDoc(doc(db, "church_config", docId), payload, { merge: true });
  } catch (err) {
    console.warn("Aviso ao sincronizar Parâmetros no Firestore:", err);
  }
}

/**
 * Sincroniza em tempo real os documentos de `church_config` do Firestore para o localStorage,
 * garantindo que logotipo e parâmetros salvos apareçam em todos os relatórios e dispositivos.
 */
export function subscribeChurchConfigsSync(): () => void {
  purgeFallbackLogosFromLocalStorage();

  let firestoreUnsub: (() => void) | null = null;
  let authUnsub: (() => void) | null = null;

  const stopFirestoreSync = () => {
    if (firestoreUnsub) {
      firestoreUnsub();
      firestoreUnsub = null;
    }
  };

  const startFirestoreSync = () => {
    stopFirestoreSync();
    try {
      firestoreUnsub = onSnapshot(
        collection(db, "church_config"),
        (snapshot) => {
          let changed = false;
          snapshot.forEach((docSnap) => {
            const data = sanitizeChurchConfigObj(docSnap.data() || {});
            const key = docSnap.id === "sede" ? "churchConfig" : `churchConfig_${docSnap.id}`;

            let existing: any = {};
            try {
              const raw = localStorage.getItem(key);
              if (raw) existing = sanitizeChurchConfigObj(JSON.parse(raw));
            } catch {}

            const merged = mergeChurchConfigs(existing, data);
            if (
              (!merged.logoDataUrl || isFallbackDefaultLogo(merged.logoDataUrl)) &&
              existing.logoDataUrl &&
              !isFallbackDefaultLogo(existing.logoDataUrl)
            ) {
              merged.logoDataUrl = existing.logoDataUrl;
            }

            localStorage.setItem(key, JSON.stringify(merged));

            if (
              docSnap.id === "sede" &&
              merged.logoDataUrl &&
              !isFallbackDefaultLogo(merged.logoDataUrl)
            ) {
              localStorage.setItem("churchLogoDataUrl", merged.logoDataUrl);
              localStorage.setItem("church_logo", merged.logoDataUrl);
            }
            changed = true;
          });

          if (changed) {
            window.dispatchEvent(new Event("churchConfigUpdated"));
          }
        },
        (err) => {
          console.warn("Aviso no listener de Parâmetros (church_config):", err);
        }
      );
    } catch {}
  };

  const evaluateSync = () => {
    if (isDemoSession() || auth.currentUser) {
      startFirestoreSync();
    } else {
      stopFirestoreSync();
    }
  };

  authUnsub = onAuthStateChanged(auth, () => {
    evaluateSync();
  });

  window.addEventListener(DEMO_MODE_CHANGED_EVENT, evaluateSync);
  evaluateSync();

  return () => {
    window.removeEventListener(DEMO_MODE_CHANGED_EVENT, evaluateSync);
    if (authUnsub) authUnsub();
    stopFirestoreSync();
  };
}
