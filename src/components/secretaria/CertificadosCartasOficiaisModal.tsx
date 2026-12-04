import React, { useState, useEffect, useRef, useMemo, useId } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Switch } from "@/components/ui/switch";
import {
  Award,
  Printer,
  Download,
  RotateCcw,
  Sparkles,
  ShieldCheck,
  User,
  Baby,
  Droplet,
  CheckCircle2,
  FileImage,
  Palette,
  Sliders,
  Type,
  Upload,
  Image as ImageIcon,
  Feather,
  Stamp,
  Layers,
  Trash2,
  Brush,
  AlignLeft,
  AlignCenter,
  AlignRight,
  ArrowUp,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  Bold,
  Italic,
  Underline,
  RefreshCw,
  Heart,
  GraduationCap,
  Shield,
  Users,
  History,
  Bookmark,
  Search,
  Loader2,
  Star,
  Database,
  Eraser,
} from "lucide-react";
import { toast } from "sonner";
import { toPng } from "html-to-image";
import jsPDF from "jspdf";
import { getRegisteredChurchLogo } from "@/lib/churchLogoHelper";
import { getChurchLeadershipConfig, getResolvedReportChurchConfig } from "@/lib/churchConfigHelper";
import { useBranch } from "@/contexts/BranchContext";
import { auth, db } from "@/lib/firebase";
import { collection, addDoc, setDoc, updateDoc, deleteDoc, getDoc, doc, onSnapshot, isFirestoreWriteQuotaExhausted } from "@/lib/sandboxFirestore";
import {
  loadPersistedBgModels,
  savePersistedBgModels,
  loadPersistedBgByType,
  savePersistedBgByType,
  loadDeletedBgIds,
  addDeletedBgId,
} from "@/lib/certificateBgStorage";
import { printDocument } from "@/lib/printUtils";

export type DocType = "batismo" | "apresentacao" | "membrasia" | "consagracao" | "casamento" | "curso";

const DOC_TYPE_LABELS: Record<DocType, string> = {
  batismo: "Batismo nas Águas",
  apresentacao: "Apresentação de Criança",
  membrasia: "Membrasia",
  consagracao: "Consagração de Obreiros",
  casamento: "Casamento / Bênção Matrimonial",
  curso: "Conclusão de Curso / Discipulado",
};

type ColorTintMode = "original" | "grayscale" | "sepia" | "gold" | "blue" | "wine" | "emerald" | "custom";

interface PerModelBgConfig {
  url: string;
  modelId?: string;
  fit: "cover" | "contain" | "fill";
  scale: number;
  opacity: number;
  colorMode: ColorTintMode;
  colorHex: string;
}

interface TextFormatFlags {
  bold: boolean;
  italic: boolean;
  underline: boolean;
}

interface CertificateStyleSnapshot {
  headerLayout: "left_logo" | "right_logo" | "center" | "bottom_logo";
  logoAlign?: "left" | "center" | "right";
  logoOffsetX?: number;
  logoOffsetY?: number;
  headerTextAlign?: "left" | "center" | "right";
  headerTextOffsetX?: number;
  headerTextOffsetY?: number;
  showHeaderDivider?: boolean;
  titleOffsetY?: number;
  bodyOffsetY?: number;
  signaturesOffsetY?: number;
  fontFamilyTitle: string;
  fontFamilyName: string;
  fontFamilyBody: string;
  fontSizeHeader: number;
  fontSizeTitle: number;
  fontSizeIntro: number;
  fontSizeName: number;
  fontSizeBody: number;
  fontSizeDetails: number;
  fontSizeSignatures: number;
  fmtHeader?: TextFormatFlags;
  fmtTitle?: TextFormatFlags;
  fmtIntro?: TextFormatFlags;
  fmtName?: TextFormatFlags;
  fmtBody?: TextFormatFlags;
  fmtVerse?: TextFormatFlags;
  fmtSignatures?: TextFormatFlags;
  colorTitle: string;
  colorName: string;
  colorBody: string;
  colorAccentBorder: string;
  textEffect: "none" | "shadow" | "gold_glow" | "emboss";
  bgType: "white" | "pergaminho" | "marfim" | "ouro_soft" | "azul_royal" | "vinho_imperial" | "esmeralda" | "custom_img";
  bgImageFit: "cover" | "contain" | "fill";
  bgModelId?: string | null;
  customBgInlineUrl?: string;
  customBgScale: number;
  customBgOpacity: number;
  customBgColorMode: ColorTintMode;
  customBgColorHex: string;
  headerLogoSize: number;
  headerLogoColorMode: ColorTintMode;
  headerLogoColorHex: string;
  removeLogoBg?: boolean;
  logoBgTolerance?: number;
  borderPattern: "gold_double" | "filigrana_royal" | "moldura_tripla" | "minimalista" | "none";
  sealType: "none" | "red_ribbon" | "silver_badge" | "emerald_seal";
  showWatermark: boolean;
  watermarkOpacity: number;
  watermarkScale: number;
  includeDigitalSignatures: boolean;
}

interface CertificatePreset {
  id: string;
  name: string;
  docType: DocType;
  branchId?: string;
  createdAt: string;
  style: CertificateStyleSnapshot;
}

interface CertificateHistoryItem {
  id: string;
  docType: DocType;
  customTitle: string;
  introPhrase: string;
  candidateName: string;
  spouseName?: string;
  candidateRole?: string;
  fatherName?: string;
  motherName?: string;
  courseName?: string;
  courseHours?: string;
  eventDate: string;
  candidateBirthDate?: string;
  celebrantPastor?: string;
  customVerse?: string;
  customText: string;
  churchHeaderName?: string;
  churchHeaderBranch?: string;
  churchCnpj?: string;
  churchAddress?: string;
  churchBairro?: string;
  churchCity?: string;
  pastorName?: string;
  pastorTitle?: string;
  secName?: string;
  secTitle?: string;
  branchId?: string;
  actionType: "pdf" | "print" | "png" | "lote";
  issuedAt: string;
  issuedBy?: string;
  styleSnapshot?: CertificateStyleSnapshot;
}

enum OperationType {
  CREATE = "create",
  UPDATE = "update",
  DELETE = "delete",
  LIST = "list",
  GET = "get",
  WRITE = "write",
}

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: Array<{ providerId?: string | null; email?: string | null }>;
  };
}

function logFirestoreError(error: unknown, operationType: OperationType, path: string | null): FirestoreErrorInfo {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
    authInfo: {
      userId: auth.currentUser?.uid ?? null,
      email: auth.currentUser?.email ?? null,
      emailVerified: auth.currentUser?.emailVerified ?? null,
      isAnonymous: auth.currentUser?.isAnonymous ?? null,
      tenantId: auth.currentUser?.tenantId ?? null,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
  };
  console.error("Firestore Error:", JSON.stringify(errInfo));
  return errInfo;
}

interface CustomBgModel {
  id: string;
  name: string;
  url: string;
  createdAt: string;
  assignedModels?: DocType[];
  defaultForModels?: DocType[];
  fit?: "cover" | "contain" | "fill";
  opacity?: number;
  colorMode?: ColorTintMode;
  colorHex?: string;
  branchId?: string;
  createdBy?: string;
  isCloud?: boolean;
}

const ALL_DOC_TYPES: DocType[] = ["batismo", "apresentacao", "membrasia", "consagracao", "casamento", "curso"];

async function compressBgImageToDataUrl(file: File): Promise<string> {
  const rawUrl: string = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    const timer = window.setTimeout(() => reject(new Error("Tempo limite ao ler arquivo")), 8000);
    reader.onload = (e) => {
      window.clearTimeout(timer);
      if (typeof e.target?.result === "string") resolve(e.target.result);
      else reject(new Error("Falha ao ler arquivo"));
    };
    reader.onerror = () => {
      window.clearTimeout(timer);
      reject(new Error("Erro na leitura do arquivo"));
    };
    reader.readAsDataURL(file);
  });

  return new Promise((resolve) => {
    let settled = false;
    const finish = (url: string) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(imgTimer);
      resolve(url);
    };
    const imgTimer = window.setTimeout(() => finish(rawUrl), 8000);

    const img = new Image();
    img.onload = () => {
      try {
        const renderScaled = (maxDim: number, mime: string, quality: number) => {
          const ratio = Math.min(maxDim / (img.width || maxDim), maxDim / (img.height || maxDim), 1);
          const w = Math.max(1, Math.round(img.width * ratio));
          const h = Math.max(1, Math.round(img.height * ratio));
          const canvas = document.createElement("canvas");
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext("2d");
          if (!ctx) return rawUrl;
          if (mime === "image/jpeg") {
            ctx.fillStyle = "#ffffff";
            ctx.fillRect(0, 0, w, h);
          }
          ctx.drawImage(img, 0, 0, w, h);
          return canvas.toDataURL(mime, quality);
        };

        const isPng = file.type === "image/png";
        if (isPng) {
          const pngTry = renderScaled(1300, "image/png", 0.9);
          if (pngTry.length <= 450000) {
            finish(pngTry);
            return;
          }
        }

        const candidates = [
          renderScaled(1400, "image/jpeg", 0.84),
          renderScaled(1200, "image/jpeg", 0.78),
          renderScaled(1000, "image/jpeg", 0.68),
        ];
        const best = candidates.find((c) => c.length <= 450000) || candidates[candidates.length - 1];
        finish(best);
      } catch {
        finish(rawUrl);
      }
    };
    img.onerror = () => finish(rawUrl);
    img.src = rawUrl;
  });
}

async function removeWhiteBgFromLogoUrl(srcUrl: string, tolerance: number): Promise<string | null> {
  let objectUrlToRevoke: string | null = null;
  try {
    let loadSrc = srcUrl;
    if (/^https?:\/\//i.test(srcUrl)) {
      const resp = await fetch(srcUrl, { mode: "cors" });
      if (resp.ok) {
        const blob = await resp.blob();
        objectUrlToRevoke = URL.createObjectURL(blob);
        loadSrc = objectUrlToRevoke;
      }
    }

    const img: HTMLImageElement = await new Promise((resolve, reject) => {
      const el = new Image();
      if (!loadSrc.startsWith("data:") && !loadSrc.startsWith("blob:")) {
        el.crossOrigin = "anonymous";
      }
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Falha ao carregar imagem da logo"));
      el.src = loadSrc;
    });

    const maxDim = 900;
    const scale = Math.min(maxDim / (img.width || maxDim), maxDim / (img.height || maxDim), 1);
    const w = Math.max(1, Math.round(img.width * scale));
    const h = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;

    ctx.drawImage(img, 0, 0, w, h);
    const imageData = ctx.getImageData(0, 0, w, h);
    const data = imageData.data;

    // Distância máxima em relação ao branco puro (#FFFFFF)
    const maxDist = Math.max(12, tolerance * 1.75);
    const isBgCandidate = (idx: number) => {
      const p = idx * 4;
      const a = data[p + 3];
      if (a < 15) return true;
      const dr = 255 - data[p];
      const dg = 255 - data[p + 1];
      const db = 255 - data[p + 2];
      const dist = Math.sqrt(dr * dr + dg * dg + db * db);
      return dist <= maxDist;
    };

    const total = w * h;
    const visited = new Uint8Array(total);
    const queue = new Int32Array(total);
    let head = 0;
    let tail = 0;

    // Inicia flood-fill a partir de todas as bordas da imagem para não apagar brancos internos do brasão
    const pushIfCandidate = (idx: number) => {
      if (!visited[idx] && isBgCandidate(idx)) {
        visited[idx] = 1;
        queue[tail++] = idx;
      }
    };

    for (let x = 0; x < w; x++) {
      pushIfCandidate(x);
      pushIfCandidate((h - 1) * w + x);
    }
    for (let y = 0; y < h; y++) {
      pushIfCandidate(y * w);
      pushIfCandidate(y * w + (w - 1));
    }

    while (head < tail) {
      const curr = queue[head++];
      const x = curr % w;
      const y = Math.floor(curr / w);
      data[curr * 4 + 3] = 0;

      if (x > 0) pushIfCandidate(curr - 1);
      if (x < w - 1) pushIfCandidate(curr + 1);
      if (y > 0) pushIfCandidate(curr - w);
      if (y < h - 1) pushIfCandidate(curr + w);
    }

    // Suavização leve na borda adjacente ao fundo removido
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const idx = y * w + x;
        if (visited[idx]) continue;
        const hasTransparentNeighbor =
          visited[idx - 1] || visited[idx + 1] || visited[idx - w] || visited[idx + w];
        if (hasTransparentNeighbor) {
          const p = idx * 4;
          const dr = 255 - data[p];
          const dg = 255 - data[p + 1];
          const db = 255 - data[p + 2];
          const dist = Math.sqrt(dr * dr + dg * dg + db * db);
          if (dist < maxDist * 1.35) {
            const factor = Math.max(0, Math.min(1, (dist - maxDist * 0.65) / (maxDist * 0.7)));
            data[p + 3] = Math.round(data[p + 3] * factor);
          }
        }
      }
    }

    ctx.putImageData(imageData, 0, 0);
    return canvas.toDataURL("image/png");
  } catch {
    return null;
  } finally {
    if (objectUrlToRevoke) {
      URL.revokeObjectURL(objectUrlToRevoke);
    }
  }
}

interface CertificadosCartasOficiaisModalProps {
  isOpen: boolean;
  onClose: () => void;
  members?: Array<{
    id: string;
    name: string;
    role?: string;
    phone?: string;
    birthDate?: string;
    dataNascimento?: string;
    baptismDate?: string;
    dataBatismo?: string;
    membroDesde?: string;
    spouseName?: string;
    conjuge?: string;
    parents?: string;
    filiacao?: string;
    pai?: string;
    mae?: string;
    fatherName?: string;
    motherName?: string;
  }>;
  churchData?: any;
  activeBranchName?: string;
  activeBranchId?: string;
  responsiblePastorName?: string;
  secretaryName?: string;
}

function normalizeToIsoDate(raw?: string): string {
  if (!raw || typeof raw !== "string") return "";
  const cleaned = raw.trim();
  if (!cleaned) return "";
  if (/^\d{4}-\d{2}-\d{2}/.test(cleaned)) {
    return cleaned.slice(0, 10);
  }
  const brMatch = cleaned.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (brMatch) {
    const [, dd, mm, yyyy] = brMatch;
    return `${yyyy}-${mm.padStart(2, "0")}-${dd.padStart(2, "0")}`;
  }
  return "";
}

function extractParentNames(member: any): { father: string; mother: string } {
  const fatherDirect = (member?.fatherName || member?.pai || "").trim();
  const motherDirect = (member?.motherName || member?.mae || "").trim();
  if (fatherDirect || motherDirect) {
    return { father: fatherDirect, mother: motherDirect };
  }
  const combined = (member?.parents || member?.filiacao || "").trim();
  if (!combined) return { father: "", mother: "" };
  const sep = combined.includes("/") ? "/" : combined.includes("&") ? "&" : /\s+e\s+/i.test(combined) ? /\s+e\s+/i : null;
  if (!sep) return { father: combined, mother: "" };
  const parts = combined.split(sep).map((s: string) => s.trim()).filter(Boolean);
  return { father: parts[0] || "", mother: parts[1] || "" };
}

function safeColorInputHex(hex: string, fallback = "#92400E"): string {
  return /^#[0-9a-fA-F]{6}$/.test((hex || "").trim()) ? hex.trim() : fallback;
}

const CERTIFICATE_GOOGLE_FONTS_URL =
  "https://fonts.googleapis.com/css2?family=Alex+Brush&family=Allura&family=Bodoni+Moda:ital,opsz,wght@0,6..96,500;0,6..96,700;1,6..96,500&family=Cinzel+Decorative:wght@700;900&family=Cinzel:wght@600;800;900&family=Cormorant+Garamond:ital,wght@0,500;0,700;1,600&family=Crimson+Text:ital,wght@0,400;0,700;1,400&family=Dancing+Script:wght@600;700&family=EB+Garamond:ital,wght@0,500;0,700;1,500&family=Great+Vibes&family=Inter:wght@400;600;700&family=Libre+Baskerville:ital,wght@0,400;0,700;1,400&family=Lora:ital,wght@0,500;0,700;1,500&family=Merriweather:ital,wght@0,400;0,700;1,400&family=Montserrat:wght@500;700;900&family=Open+Sans:wght@400;600;700&family=Parisienne&family=Pinyon+Script&family=Playfair+Display:ital,wght@0,600;0,800;1,600&family=Poppins:wght@400;600;700&family=Raleway:wght@500;700&family=Sacramento&family=Tangerine:wght@700&display=swap";

// Available Fonts for Dynamic Injection
const FONT_OPTIONS_TITLE = [
  { label: "Cinzel (Clássico Eclesiástico)", value: "'Cinzel', serif" },
  { label: "Cinzel Decorative (Solene Ornamental)", value: "'Cinzel Decorative', serif" },
  { label: "Playfair Display (Elegante & Solene)", value: "'Playfair Display', serif" },
  { label: "Cormorant Garamond (Nobre Clássico)", value: "'Cormorant Garamond', serif" },
  { label: "Bodoni Moda (Editorial Imperial)", value: "'Bodoni Moda', serif" },
  { label: "Libre Baskerville (Tradicional)", value: "'Libre Baskerville', serif" },
  { label: "EB Garamond (Diplomático)", value: "'EB Garamond', serif" },
  { label: "Lora (Serifado Suave)", value: "'Lora', serif" },
  { label: "Merriweather (Solidez Clássica)", value: "'Merriweather', serif" },
  { label: "Great Vibes (Caligrafia Fluida)", value: "'Great Vibes', cursive" },
  { label: "Pinyon Script (Manuscrito Imperial)", value: "'Pinyon Script', cursive" },
  { label: "Alex Brush (Caligrafia Artística)", value: "'Alex Brush', cursive" },
  { label: "Montserrat (Moderno & Limpo)", value: "'Montserrat', sans-serif" },
  { label: "Raleway (Contemporâneo Fino)", value: "'Raleway', sans-serif" },
  { label: "Poppins (Moderno Geométrico)", value: "'Poppins', sans-serif" },
  { label: "Georgia (Tradicional Acadêmico)", value: "Georgia, serif" },
  { label: "Times New Roman (Formal)", value: "'Times New Roman', Times, serif" }
];

const FONT_OPTIONS_NAME = [
  { label: "Great Vibes (Caligrafia Solene)", value: "'Great Vibes', cursive" },
  { label: "Pinyon Script (Manuscrito Nobre)", value: "'Pinyon Script', cursive" },
  { label: "Alex Brush (Caligrafia Assinatura)", value: "'Alex Brush', cursive" },
  { label: "Allura (Manuscrito Elegante)", value: "'Allura', cursive" },
  { label: "Parisienne (Caligrafia Clássica)", value: "'Parisienne', cursive" },
  { label: "Sacramento (Manuscrito Fino)", value: "'Sacramento', cursive" },
  { label: "Tangerine (Caligrafia Real)", value: "'Tangerine', cursive" },
  { label: "Dancing Script (Caligrafia Dinâmica)", value: "'Dancing Script', cursive" },
  { label: "Cinzel (Majestosa)", value: "'Cinzel', serif" },
  { label: "Cinzel Decorative (Ornamental)", value: "'Cinzel Decorative', serif" },
  { label: "Cormorant Garamond (Serifada Nobre)", value: "'Cormorant Garamond', serif" },
  { label: "Playfair Display (Serifado Sofisticado)", value: "'Playfair Display', serif" },
  { label: "Bodoni Moda (Editorial Clássico)", value: "'Bodoni Moda', serif" },
  { label: "Libre Baskerville (Clássico Formal)", value: "'Libre Baskerville', serif" },
  { label: "Montserrat (Moderna Limpa)", value: "'Montserrat', sans-serif" },
  { label: "Poppins (Moderna Legível)", value: "'Poppins', sans-serif" },
  { label: "Georgia (Formal)", value: "Georgia, serif" }
];

const FONT_OPTIONS_BODY = [
  { label: "Times New Roman (Clássico Eclesiástico)", value: "'Times New Roman', Times, serif" },
  { label: "EB Garamond (Editorial Diplomático)", value: "'EB Garamond', serif" },
  { label: "Cormorant Garamond (Clássico Refinado)", value: "'Cormorant Garamond', serif" },
  { label: "Crimson Text (Livros & Certidões)", value: "'Crimson Text', serif" },
  { label: "Lora (Leitura Equilibrada)", value: "'Lora', serif" },
  { label: "Libre Baskerville (Tradicional)", value: "'Libre Baskerville', serif" },
  { label: "Merriweather (Serifado Forte)", value: "'Merriweather', serif" },
  { label: "Georgia (Leitura Fluida)", value: "Georgia, serif" },
  { label: "Playfair Display (Serifado Suave)", value: "'Playfair Display', serif" },
  { label: "Montserrat (Sans-Serif Limpo)", value: "'Montserrat', sans-serif" },
  { label: "Open Sans (Moderno Nítido)", value: "'Open Sans', sans-serif" },
  { label: "Poppins (Moderno Suave)", value: "'Poppins', sans-serif" },
  { label: "Raleway (Elegante Minimalista)", value: "'Raleway', sans-serif" },
  { label: "Inter (Digital Corporativo)", value: "'Inter', sans-serif" }
];

export function CertificadosCartasOficiaisModal({
  isOpen,
  onClose,
  members = [],
  churchData,
  activeBranchName = "Sede Principal",
  activeBranchId,
  responsiblePastorName,
  secretaryName
}: CertificadosCartasOficiaisModalProps) {
  const { activeBranch, branches } = useBranch();
  const currentBranch = activeBranchId || activeBranch;

  const [configVersion, setConfigVersion] = useState(0);
  useEffect(() => {
    const bump = () => setConfigVersion(v => v + 1);
    window.addEventListener("churchConfigUpdated", bump);
    window.addEventListener("storage", bump);
    return () => {
      window.removeEventListener("churchConfigUpdated", bump);
      window.removeEventListener("storage", bump);
    };
  }, []);

  // Inject Google Fonts dynamically when modal mounts
  useEffect(() => {
    const fontId = "certificate-google-fonts";
    const existing = document.getElementById(fontId) as HTMLLinkElement | null;
    if (!existing) {
      const link = document.createElement("link");
      link.id = fontId;
      link.rel = "stylesheet";
      link.crossOrigin = "anonymous";
      link.href = CERTIFICATE_GOOGLE_FONTS_URL;
      document.head.appendChild(link);
    } else {
      existing.crossOrigin = "anonymous";
      if (existing.href !== CERTIFICATE_GOOGLE_FONTS_URL) {
        existing.href = CERTIFICATE_GOOGLE_FONTS_URL;
      }
    }
  }, []);

  // Leadership & Report Config dos Parâmetros do Sistema
  const leadership = useMemo(
    () => getChurchLeadershipConfig(currentBranch, branches),
    [currentBranch, branches, isOpen, configVersion]
  );
  const resolvedReportConfig = useMemo(
    () => getResolvedReportChurchConfig(currentBranch, branches),
    [currentBranch, branches, isOpen, configVersion]
  );

  const filterIdSuffix = useId().replace(/:/g, "");
  const headerLogoFilterId = `cert-header-logo-tint-${filterIdSuffix}`;
  const customBgFilterId = `cert-custom-bg-tint-${filterIdSuffix}`;

  // Document Type & Core Settings (Apenas Certificados Solenes: Batismo, Apresentação e Membrasia)
  const [docType, setDocType] = useState<DocType>("batismo");
  const [orientation, setOrientation] = useState<"landscape">("landscape");
  const [inputMode, setInputMode] = useState<"member" | "custom">("member");
  const [selectedMemberId, setSelectedMemberId] = useState<string>("none");

  // Layout e Posicionamento do Cabeçalho, Logo, Textos e Blocos
  const [headerLayout, setHeaderLayout] = useState<"left_logo" | "right_logo" | "center" | "bottom_logo">("center");
  const [logoAlign, setLogoAlign] = useState<"left" | "center" | "right">("center");
  const [logoOffsetX, setLogoOffsetX] = useState<number>(0);
  const [logoOffsetY, setLogoOffsetY] = useState<number>(0);
  const [headerTextAlign, setHeaderTextAlign] = useState<"left" | "center" | "right">("center");
  const [headerTextOffsetX, setHeaderTextOffsetX] = useState<number>(0);
  const [headerTextOffsetY, setHeaderTextOffsetY] = useState<number>(0);
  const [showHeaderDivider, setShowHeaderDivider] = useState<boolean>(true);
  const [titleOffsetY, setTitleOffsetY] = useState<number>(0);
  const [bodyOffsetY, setBodyOffsetY] = useState<number>(0);
  const [signaturesOffsetY, setSignaturesOffsetY] = useState<number>(0);

  // Editable Header & Institutional Info
  const [churchHeaderName, setChurchHeaderName] = useState<string>("Igreja Evangélica Pentecostal O Brasil para Cristo");
  const [churchHeaderBranch, setChurchHeaderBranch] = useState<string>("");
  const [churchCnpj, setChurchCnpj] = useState<string>("");
  const [churchAddress, setChurchAddress] = useState<string>("");
  const [churchBairro, setChurchBairro] = useState<string>("");
  const [churchCity, setChurchCity] = useState<string>("");
  const [customTitle, setCustomTitle] = useState<string>("CERTIFICADO DE BATISMO NAS ÁGUAS");
  const [introPhrase, setIntroPhrase] = useState<string>("Certificamos que o(a) amado(a) irmão(ã)");

  const formatDateBRStatic = (isoDateStr: string) => {
    if (!isoDateStr) return new Date().toLocaleDateString("pt-BR", { day: "numeric", month: "long", year: "numeric" });
    try {
      const iso = normalizeToIsoDate(isoDateStr);
      if (iso) {
        const [y, m, d] = iso.split("-");
        const dateObj = new Date(Number(y), Number(m) - 1, Number(d));
        if (!isNaN(dateObj.getTime())) {
          return dateObj.toLocaleDateString("pt-BR", { day: "numeric", month: "long", year: "numeric" });
        }
      }
      return isoDateStr;
    } catch {
      return isoDateStr;
    }
  };

  const buildDefaultBodyText = (
    type: DocType,
    eventDateStr: string,
    birthDateStr: string,
    roleStr = "",
    courseNameStr = "",
    courseHoursStr = ""
  ) => {
    const formattedEvent = formatDateBRStatic(eventDateStr);
    const formattedBirth = birthDateStr ? formatDateBRStatic(birthDateStr) : "____/____/________";
    if (type === "batismo") {
      return `Atestamos para os devidos fins que o(a) irmão(ã) acima nominado(a) foi devidamente batizado(a) nas águas por imersão no dia ${formattedEvent}, conforme o mandamento do Nosso Senhor Jesus Cristo, sendo recebido(a) na comunhão do corpo de Cristo.`;
    }
    if (type === "apresentacao") {
      return `Certificamos que a criança acima nominada, nascida em ${formattedBirth}, foi apresentada ao Senhor Jesus Cristo em culto solene de gratidão no dia ${formattedEvent}, recebendo a oração da igreja e a bênção eclesiástica pastoral.`;
    }
    if (type === "consagracao") {
      const rolePart = roleStr.trim() ? ` na função de ${roleStr.trim()}` : "";
      return `Certificamos que o(a) amado(a) irmão(ã) acima nominado(a) foi solenemente consagrado(a) ao santo ministério${rolePart} no dia ${formattedEvent}, após aprovação do conselho ministerial, comprometendo-se a servir com fidelidade à obra de Deus.`;
    }
    if (type === "casamento") {
      return `Certificamos que o casal acima nominado recebeu a solene Bênção Matrimonial diante de Deus e da Igreja no dia ${formattedEvent}, unindo-se em santo matrimônio segundo os princípios das Sagradas Escrituras.`;
    }
    if (type === "curso") {
      const coursePart = courseNameStr.trim() || "Discipulado Cristão";
      const hoursPart = courseHoursStr.trim() ? ` (carga horária de ${courseHoursStr.trim()})` : "";
      return `Certificamos que o(a) aluno(a) acima nominado(a) concluiu com êxito e aproveitamento o curso de ${coursePart}${hoursPart}, encerrado em ${formattedEvent}.`;
    }
    return `Certificamos que o(a) irmão(ã) acima nominado(a) encontra-se devidamente matriculado(a) nos registros da Secretaria Geral desta igreja desde ${formattedEvent}, estando em plena comunhão espiritual, ética e doutrinária.`;
  };

  // Editable Form Content Fields (Digitação Livre ou Puxado do Membro - sem cargo obrigatório)
  const initialEventDate = new Date().toISOString().split("T")[0];
  const [candidateName, setCandidateName] = useState<string>("Maria Francinete dos Santos");
  const [spouseName, setSpouseName] = useState<string>("João Batista da Silva");
  const [candidateRole, setCandidateRole] = useState<string>("");
  const [courseName, setCourseName] = useState<string>("Discipulado & Doutrina Bíblica");
  const [courseHours, setCourseHours] = useState<string>("40 horas");
  const [eventDate, setEventDate] = useState<string>(initialEventDate);
  const [candidateBirthDate, setCandidateBirthDate] = useState<string>("");
  const [eventLocation, setEventLocation] = useState<string>("Sede da Igreja OBPC");
  const [fatherName, setFatherName] = useState<string>("Manoel Francisco dos Santos");
  const [motherName, setMotherName] = useState<string>("Ana Maria dos Santos");
  const [celebrantPastor, setCelebrantPastor] = useState<string>("");
  const [customVerse, setCustomVerse] = useState<string>("\"Quem crer e for batizado será salvo.\" - Marcos 16:16");
  const [customText, setCustomText] = useState<string>(() => buildDefaultBodyText("batismo", initialEventDate, ""));
  const [hasManualBodyEdit, setHasManualBodyEdit] = useState<boolean>(false);

  // Assinantes e Assinaturas Vindas Direto dos Parâmetros
  const [pastorTitle, setPastorTitle] = useState<string>("Pastor Presidente");
  const [pastorName, setPastorName] = useState<string>("");
  const [pastorSignatureUrl, setPastorSignatureUrl] = useState<string>("");

  const [secTitle, setSecTitle] = useState<string>("Secretário(a) Geral");
  const [secName, setSecName] = useState<string>("");
  const [secSignatureUrl, setSecSignatureUrl] = useState<string>("");
  const [pastorParamSlot, setPastorParamSlot] = useState<"auto" | "titular" | "local" | "presidente" | "vice">("auto");
  const [secParamSlot, setSecParamSlot] = useState<"auto" | "sec1" | "sec2" | "local" | "presidente">("auto");
  const [firestoreParamConfig, setFirestoreParamConfig] = useState<Record<string, any> | null>(null);
  const [syncingParams, setSyncingParams] = useState<boolean>(false);

  // Typography & Styling Control State (tamanho e formatação B/I/U configuráveis)
  const [fontFamilyTitle, setFontFamilyTitle] = useState<string>("'Cinzel', serif");
  const [fontFamilyName, setFontFamilyName] = useState<string>("'Great Vibes', cursive");
  const [fontFamilyBody, setFontFamilyBody] = useState<string>("'Times New Roman', Times, serif");

  const [fontSizeHeader, setFontSizeHeader] = useState<number>(13);
  const [fontSizeTitle, setFontSizeTitle] = useState<number>(28);
  const [fontSizeIntro, setFontSizeIntro] = useState<number>(14);
  const [fontSizeName, setFontSizeName] = useState<number>(36);
  const [fontSizeBody, setFontSizeBody] = useState<number>(15);
  const [fontSizeDetails, setFontSizeDetails] = useState<number>(12);
  const [fontSizeSignatures, setFontSizeSignatures] = useState<number>(11);

  const [fmtHeader, setFmtHeader] = useState<TextFormatFlags>({ bold: true, italic: false, underline: false });
  const [fmtTitle, setFmtTitle] = useState<TextFormatFlags>({ bold: true, italic: false, underline: false });
  const [fmtIntro, setFmtIntro] = useState<TextFormatFlags>({ bold: false, italic: true, underline: false });
  const [fmtName, setFmtName] = useState<TextFormatFlags>({ bold: false, italic: false, underline: false });
  const [fmtBody, setFmtBody] = useState<TextFormatFlags>({ bold: false, italic: false, underline: false });
  const [fmtVerse, setFmtVerse] = useState<TextFormatFlags>({ bold: false, italic: true, underline: false });
  const [fmtSignatures, setFmtSignatures] = useState<TextFormatFlags>({ bold: true, italic: false, underline: false });

  const [colorTitle, setColorTitle] = useState<string>("#92400E");
  const [colorName, setColorName] = useState<string>("#78350F");
  const [colorBody, setColorBody] = useState<string>("#1F2937");
  const [colorAccentBorder, setColorAccentBorder] = useState<string>("#D97706");

  const [textEffect, setTextEffect] = useState<"none" | "shadow" | "gold_glow" | "emboss">("shadow");

  // Background Models, Textures, Uploads & Logo Customization (Tamanho + Coloração)
  const [bgType, setBgType] = useState<"white" | "pergaminho" | "marfim" | "ouro_soft" | "azul_royal" | "vinho_imperial" | "esmeralda" | "custom_img">("pergaminho");
  const [bgImageFit, setBgImageFit] = useState<"cover" | "contain" | "fill">("cover");
  const [customBgImageUrl, setCustomBgImageUrl] = useState<string>("");
  const [activeBgModelId, setActiveBgModelId] = useState<string | null>(null);
  const [customBgScale, setCustomBgScale] = useState<number>(100);
  const [customBgOpacity, setCustomBgOpacity] = useState<number>(1);
  const [customBgColorMode, setCustomBgColorMode] = useState<ColorTintMode>("original");
  const [customBgColorHex, setCustomBgColorHex] = useState<string>("#92400E");

  // Imagens de fundo associadas a cada modelo de certificado (permite upload para todos os modelos)
  const [customBgByType, setCustomBgByType] = useState<Partial<Record<DocType, PerModelBgConfig>>>(() => {
    try {
      const saved = localStorage.getItem("church_certificate_bg_by_type");
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });

  // Logo da Igreja (Cabeçalho e Marca d'Água): upload opcional, tamanho, coloração e remoção de fundo branco
  const [customHeaderLogoUrl, setCustomHeaderLogoUrl] = useState<string>("");
  const [headerLogoSize, setHeaderLogoSize] = useState<number>(60);
  const [headerLogoColorMode, setHeaderLogoColorMode] = useState<ColorTintMode>("original");
  const [headerLogoColorHex, setHeaderLogoColorHex] = useState<string>("#92400E");
  const [removeLogoBg, setRemoveLogoBg] = useState<boolean>(false);
  const [logoBgTolerance, setLogoBgTolerance] = useState<number>(30);
  const [processedLogoUrl, setProcessedLogoUrl] = useState<string | null>(null);

  // Banco de Panos de Fundo (Firestore + cache local organizado por modelo)
  const [savedBgModels, setSavedBgModels] = useState<CustomBgModel[]>(() => {
    try {
      const saved = localStorage.getItem("church_certificate_bg_models");
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const [bgUploadName, setBgUploadName] = useState<string>("");
  const [bgTargetModels, setBgTargetModels] = useState<DocType[]>(["batismo"]);
  const [bgSetAsDefault, setBgSetAsDefault] = useState<boolean>(true);
  const [bgGalleryFilter, setBgGalleryFilter] = useState<"current" | "all">("current");
  const [bgSaving, setBgSaving] = useState<boolean>(false);
  const [bgUploadStatus, setBgUploadStatus] = useState<string>("");

  const [borderPattern, setBorderPattern] = useState<"gold_double" | "filigrana_royal" | "moldura_tripla" | "minimalista" | "none">("gold_double");
  const [lastBorderPattern, setLastBorderPattern] = useState<"gold_double" | "filigrana_royal" | "moldura_tripla" | "minimalista">("gold_double");
  const [sealType, setSealType] = useState<"none" | "red_ribbon" | "silver_badge" | "emerald_seal">("none");

  const handleToggleBorder = (enabled: boolean) => {
    if (enabled) {
      setBorderPattern(lastBorderPattern || "gold_double");
    } else {
      if (borderPattern !== "none") {
        setLastBorderPattern(borderPattern);
      }
      setBorderPattern("none");
    }
  };

  const [showWatermark, setShowWatermark] = useState<boolean>(true);
  const [watermarkOpacity, setWatermarkOpacity] = useState<number>(0.05);
  const [watermarkScale, setWatermarkScale] = useState<number>(100);
  const [includeDigitalSignatures, setIncludeDigitalSignatures] = useState<boolean>(true);

  // Abas, Emissão em Lote, Favoritos e Histórico
  const [activeLeftTab, setActiveLeftTab] = useState<string>("conteudo");
  const [batchSelectedMemberIds, setBatchSelectedMemberIds] = useState<string[]>([]);
  const [batchSearchTerm, setBatchSearchTerm] = useState<string>("");
  const [batchManualLines, setBatchManualLines] = useState<string>("");
  const [batchGenerating, setBatchGenerating] = useState<boolean>(false);
  const [batchProgress, setBatchProgress] = useState<{ current: number; total: number } | null>(null);
  const [batchOverride, setBatchOverride] = useState<{
    candidateName: string;
    spouseName?: string;
    candidateRole?: string;
    fatherName?: string;
    motherName?: string;
    candidateBirthDate?: string;
    customText: string;
  } | null>(null);

  const [favoritePresets, setFavoritePresets] = useState<CertificatePreset[]>(() => {
    try {
      const saved = localStorage.getItem("church_certificate_presets_cache");
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const [newPresetName, setNewPresetName] = useState<string>("");

  const [historyItems, setHistoryItems] = useState<CertificateHistoryItem[]>(() => {
    try {
      const saved = localStorage.getItem("church_certificate_history_cache");
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const [historySearch, setHistorySearch] = useState<string>("");

  const fileInputRef = useRef<HTMLInputElement>(null);
  const headerLogoInputRef = useRef<HTMLInputElement>(null);
  const pastorSigInputRef = useRef<HTMLInputElement>(null);
  const secSigInputRef = useRef<HTMLInputElement>(null);
  const previewViewportRef = useRef<HTMLDivElement>(null);
  const deletedBgIdsRef = useRef<Set<string>>(new Set());
  const initialBgAppliedRef = useRef<boolean>(false);
  const syncingPendingBgRef = useRef<boolean>(false);
  const [previewScale, setPreviewScale] = useState<number>(0.65);

  // Escala automática do preview A4 para caber por inteiro na visualização sem cortes
  useEffect(() => {
    if (!isOpen) return;
    const CERT_W_PX = 1122.52; // 297mm @ 96dpi
    const CERT_H_PX = 793.7;   // 210mm @ 96dpi

    const updateScale = () => {
      const el = previewViewportRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const availW = Math.max(240, rect.width - 16);
      const availH = Math.max(180, rect.height - 16);
      const fit = Math.min(availW / CERT_W_PX, availH / CERT_H_PX, 1);
      setPreviewScale(Math.max(0.25, Number(fit.toFixed(3))));
    };

    updateScale();
    const raf = requestAnimationFrame(updateScale);
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(updateScale) : null;
    const attachObserver = () => {
      if (observer && previewViewportRef.current) {
        observer.observe(previewViewportRef.current);
      }
      updateScale();
    };
    attachObserver();
    const timer = setTimeout(attachObserver, 60);
    window.addEventListener("resize", updateScale);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(timer);
      observer?.disconnect();
      window.removeEventListener("resize", updateScale);
    };
  }, [isOpen]);

  const buildMergedParamsPool = (cloudOverride?: Record<string, any> | null): Record<string, any> => {
    let globalRaw: any = {};
    let branchRaw: any = {};
    try {
      const savedGlobal = localStorage.getItem("churchConfig");
      if (savedGlobal) globalRaw = JSON.parse(savedGlobal);
      if (currentBranch && currentBranch !== "all" && currentBranch !== "sede") {
        const savedBranch = localStorage.getItem(`churchConfig_${currentBranch}`);
        if (savedBranch) branchRaw = JSON.parse(savedBranch);
      }
    } catch {}

    const mergeNonEmpty = (acc: Record<string, any>, src: any) => {
      if (!src || typeof src !== "object") return;
      for (const [k, v] of Object.entries(src)) {
        if (v !== "" && v !== null && v !== undefined) {
          acc[k] = v;
        }
      }
    };

    const pool: Record<string, any> = {};
    mergeNonEmpty(pool, churchData);
    mergeNonEmpty(pool, resolvedReportConfig);
    mergeNonEmpty(pool, globalRaw);
    mergeNonEmpty(pool, cloudOverride ?? firestoreParamConfig);
    mergeNonEmpty(pool, branchRaw);
    return pool;
  };

  const fetchChurchParamsFromFirestore = async (showFeedback = false) => {
    setSyncingParams(true);
    try {
      const mergedCloud: Record<string, any> = {};
      const mergeNonEmpty = (src: any) => {
        if (!src || typeof src !== "object") return;
        for (const [k, v] of Object.entries(src)) {
          if (v !== "" && v !== null && v !== undefined) {
            mergedCloud[k] = v;
          }
        }
      };

      const sedeSnap = await getDoc(doc(db, "church_config", "sede")).catch(() => null);
      if (sedeSnap?.exists()) {
        mergeNonEmpty(sedeSnap.data());
      }
      if (currentBranch && currentBranch !== "all" && currentBranch !== "sede") {
        const branchSnap = await getDoc(doc(db, "church_config", currentBranch)).catch(() => null);
        if (branchSnap?.exists()) {
          mergeNonEmpty(branchSnap.data());
        }
      }

      if (Object.keys(mergedCloud).length > 0) {
        setFirestoreParamConfig(mergedCloud);
        const cacheKey = currentBranch && currentBranch !== "all" && currentBranch !== "sede"
          ? `churchConfig_${currentBranch}`
          : "churchConfig";
        try {
          const existingRaw = localStorage.getItem(cacheKey);
          const existing = existingRaw ? JSON.parse(existingRaw) : {};
          localStorage.setItem(cacheKey, JSON.stringify({ ...existing, ...mergedCloud }));
          window.dispatchEvent(new Event("churchConfigUpdated"));
        } catch {}
      }

      if (showFeedback) {
        const freshPool = buildMergedParamsPool(Object.keys(mergedCloud).length > 0 ? mergedCloud : firestoreParamConfig);
        const hasAnySig = Boolean(
          freshPool.pastorSignatureUrl ||
          freshPool.pastorLocalSignatureUrl ||
          freshPool.pastorPresidenteSignatureUrl ||
          freshPool.secretario1SignatureUrl ||
          freshPool.secretarySignatureUrl ||
          freshPool.secretario2SignatureUrl ||
          leadership.pastor.signatureUrl ||
          leadership.secretaria.signatureUrl
        );
        if (hasAnySig) {
          toast.success("Nomes e assinaturas atualizados a partir dos Parâmetros!");
        } else {
          toast.info("Dados de Parâmetros sincronizados (nenhuma imagem de assinatura cadastrada nos Parâmetros ainda).");
        }
      }
    } finally {
      setSyncingParams(false);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    void fetchChurchParamsFromFirestore(false);
  }, [isOpen, currentBranch]);

  // Synchronize Signatures & Church Header from Parameters when modal opens, Parâmetros changes, or slot changes
  useEffect(() => {
    if (!isOpen) return;

    const pool = buildMergedParamsPool();
    const activeBranchObj = branches.find(b => b.id === currentBranch);
    const branchLabel = (activeBranchObj?.name || activeBranchName || "").trim();
    const rawNome = (pool.nome || resolvedReportConfig?.nome || churchData?.nome || leadership.church.name || "").trim();
    const cName = rawNome || "Igreja Evangélica Pentecostal O Brasil para Cristo";

    const cBranch = branchLabel && branchLabel.toLowerCase() !== cName.toLowerCase() && branchLabel.toLowerCase() !== "all"
      ? branchLabel
      : "";

    setChurchHeaderName(cName);
    setChurchHeaderBranch(cBranch);
    setChurchCnpj(pool.cnpj || "");
    setChurchAddress(pool.endereco || "");
    setChurchBairro(pool.bairro || "");
    const resolvedCity = pool.cidade || "";
    const resolvedUf = pool.uf || "";
    const fullCity = resolvedCity && resolvedUf && !resolvedCity.includes("/") && !resolvedCity.includes("-")
      ? `${resolvedCity} - ${resolvedUf}`
      : resolvedCity;
    setChurchCity(fullCity);
    if (fullCity) {
      setEventLocation(prev => (!prev || prev === "Sede da Igreja OBPC" ? fullCity : prev));
    }

    const isGenericLabel = (val?: string) => {
      const normalized = (val || "").trim().toLowerCase();
      return !normalized || normalized === "pastor presidente" || normalized === "pastor presidente / titular" || normalized === "secretária geral" || normalized === "secretário(a) geral";
    };

    const cleanPropPastor = !isGenericLabel(responsiblePastorName) ? responsiblePastorName!.trim() : "";
    const cleanPropSec = !isGenericLabel(secretaryName) ? secretaryName!.trim() : "";

    // Resolve Pastor Info & Signature from Parâmetros according to selected slot
    let pName = "";
    let pSig = "";
    if (pastorParamSlot === "titular") {
      pName = pool.pastorTitular || leadership.pastor.name || cleanPropPastor || "Pastor Presidente";
      pSig = pool.pastorSignatureUrl || pool.pastorSignature || leadership.pastor.signatureUrl || "";
    } else if (pastorParamSlot === "local") {
      pName = pool.pastorLocal || leadership.pastorLocal.name || pool.pastorTitular || cleanPropPastor || "Pastor Local";
      pSig = pool.pastorLocalSignatureUrl || leadership.pastorLocal.signatureUrl || pool.pastorSignatureUrl || "";
    } else if (pastorParamSlot === "presidente") {
      pName = pool.pastorPresidente || leadership.pastorPresidente.name || pool.pastorTitular || cleanPropPastor || "Pastor Presidente";
      pSig = pool.pastorPresidenteSignatureUrl || leadership.pastorPresidente.signatureUrl || pool.pastorSignatureUrl || "";
    } else if (pastorParamSlot === "vice") {
      pName = pool.vicePresidente || pool.pastorTitular || "Vice-Presidente";
      pSig = pool.vicePresidenteSignatureUrl || "";
    } else {
      // Automático: busca prioritariamente nos Parâmetros (Titular > Local > Presidente > Props)
      pName =
        pool.pastorTitular?.trim() ||
        leadership.pastor.name?.trim() ||
        pool.pastorLocal?.trim() ||
        leadership.pastorLocal.name?.trim() ||
        pool.pastorPresidente?.trim() ||
        leadership.pastorPresidente.name?.trim() ||
        cleanPropPastor ||
        "Pastor Presidente";
      pSig =
        pool.pastorSignatureUrl ||
        pool.pastorSignature ||
        pool.pastorSignatureDataUrl ||
        leadership.pastor.signatureUrl ||
        pool.pastorLocalSignatureUrl ||
        leadership.pastorLocal.signatureUrl ||
        pool.pastorPresidenteSignatureUrl ||
        leadership.pastorPresidente.signatureUrl ||
        "";
    }
    setPastorName(pName);
    setPastorSignatureUrl(pSig);

    // Resolve Secretary Info & Signature from Parâmetros according to selected slot
    let sName = "";
    let sSig = "";
    if (secParamSlot === "sec1") {
      sName = pool.secretario1 || leadership.secretaria.name || cleanPropSec || "Secretário(a) Geral";
      sSig = pool.secretario1SignatureUrl || pool.secretarySignatureUrl || pool.secretarySignatureDataUrl || leadership.secretaria.signatureUrl || "";
    } else if (secParamSlot === "sec2") {
      sName = pool.secretario2 || pool.secretario1 || cleanPropSec || "2º Secretário(a)";
      sSig = pool.secretario2SignatureUrl || "";
    } else if (secParamSlot === "local") {
      sName = pool.pastorLocal || leadership.pastorLocal.name || "Pastor Local";
      sSig = pool.pastorLocalSignatureUrl || leadership.pastorLocal.signatureUrl || "";
    } else if (secParamSlot === "presidente") {
      sName = pool.pastorPresidente || leadership.pastorPresidente.name || "Pastor Presidente";
      sSig = pool.pastorPresidenteSignatureUrl || leadership.pastorPresidente.signatureUrl || "";
    } else {
      // Automático: busca prioritariamente nos Parâmetros (1º Secretário > 2º Secretário > Props)
      sName =
        pool.secretario1?.trim() ||
        leadership.secretaria.name?.trim() ||
        pool.secretario2?.trim() ||
        cleanPropSec ||
        "Secretário(a) Geral";
      sSig =
        pool.secretario1SignatureUrl ||
        pool.secretarySignatureUrl ||
        pool.secretarySignatureDataUrl ||
        leadership.secretaria.signatureUrl ||
        pool.secretario2SignatureUrl ||
        "";
    }
    setSecName(sName);
    setSecSignatureUrl(sSig);
  }, [
    isOpen,
    churchData,
    activeBranchName,
    responsiblePastorName,
    secretaryName,
    leadership,
    resolvedReportConfig,
    branches,
    currentBranch,
    configVersion,
    firestoreParamConfig,
    pastorParamSlot,
    secParamSlot,
  ]);

  // Sincroniza Histórico de Certificados Emitidos e Modelos Favoritos no Firestore
  useEffect(() => {
    if (!isOpen) return;

    const unsubHistory = onSnapshot(
      collection(db, "certificate_history"),
      (snapshot: any) => {
        const list: CertificateHistoryItem[] = [];
        snapshot.forEach((docSnap: any) => {
          const data = docSnap.data();
          if (!data.branchId || !currentBranch || data.branchId === currentBranch) {
            list.push({ id: docSnap.id, ...data } as CertificateHistoryItem);
          }
        });
        list.sort((a, b) => (b.issuedAt || "").localeCompare(a.issuedAt || ""));
        setHistoryItems(list);
        try {
          localStorage.setItem("church_certificate_history_cache", JSON.stringify(list.slice(0, 80)));
        } catch {}
      },
      (err: unknown) => {
        logFirestoreError(err, OperationType.LIST, "certificate_history");
      }
    );

    const unsubPresets = onSnapshot(
      collection(db, "certificate_presets"),
      (snapshot: any) => {
        const list: CertificatePreset[] = [];
        snapshot.forEach((docSnap: any) => {
          const data = docSnap.data();
          if (!data.branchId || !currentBranch || data.branchId === currentBranch) {
            list.push({ id: docSnap.id, ...data } as CertificatePreset);
          }
        });
        list.sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));
        setFavoritePresets(list);
        try {
          localStorage.setItem("church_certificate_presets_cache", JSON.stringify(list));
        } catch {}
      },
      (err: unknown) => {
        logFirestoreError(err, OperationType.LIST, "certificate_presets");
      }
    );

    const unsubBackgrounds = onSnapshot(
      collection(db, "certificate_backgrounds"),
      (snapshot: any) => {
        const cloudList: CustomBgModel[] = [];
        snapshot.forEach((docSnap: any) => {
          if (deletedBgIdsRef.current.has(docSnap.id)) return;
          const data = docSnap.data();
          if (data && data.url) {
            cloudList.push({ id: docSnap.id, ...data, isCloud: true } as CustomBgModel);
          }
        });
        cloudList.sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));
        setSavedBgModels((prevLocal) => {
          const legacyLocals = prevLocal.filter(
            (item) =>
              !deletedBgIdsRef.current.has(item.id) &&
              !cloudList.some((c) => c.id === item.id || (c.url && c.url === item.url))
          );
          const merged = [...cloudList, ...legacyLocals];
          void savePersistedBgModels(merged);
          return merged;
        });
      },
      (err: unknown) => {
        logFirestoreError(err, OperationType.LIST, "certificate_backgrounds");
      }
    );

    return () => {
      unsubHistory();
      unsubPresets();
      unsubBackgrounds();
    };
  }, [isOpen, currentBranch]);

  // Hidratação persistente do IndexedDB ao abrir o modal (suporta dezenas de imagens sem limite de 5MB)
  useEffect(() => {
    if (!isOpen) {
      initialBgAppliedRef.current = false;
      return;
    }

    let cancelled = false;
    (async () => {
      const [deletedIds, persistedModels, persistedByType] = await Promise.all([
        loadDeletedBgIds(),
        loadPersistedBgModels<CustomBgModel>(),
        loadPersistedBgByType<Partial<Record<DocType, PerModelBgConfig>>>(),
      ]);
      if (cancelled) return;

      deletedBgIdsRef.current = new Set(deletedIds);

      if (persistedModels.length > 0) {
        setSavedBgModels((prev) => {
          const map = new Map<string, CustomBgModel>();
          for (const item of prev) {
            if (item?.id && !deletedBgIdsRef.current.has(item.id)) {
              map.set(item.id, item);
            }
          }
          for (const item of persistedModels) {
            if (item?.id && !deletedBgIdsRef.current.has(item.id) && !map.has(item.id)) {
              map.set(item.id, item);
            }
          }
          const merged = Array.from(map.values()).sort((a, b) =>
            (b.createdAt || "").localeCompare(a.createdAt || "")
          );
          return merged;
        });
      }

      if (persistedByType && Object.keys(persistedByType).length > 0) {
        setCustomBgByType((prev) => ({ ...persistedByType, ...prev }));
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  // Restaura automaticamente o fundo padrão salvo ao abrir o modal pela primeira vez
  useEffect(() => {
    if (!isOpen || initialBgAppliedRef.current) return;
    const cloudDefault =
      savedBgModels.find((m) => m.defaultForModels?.includes(docType)) ||
      savedBgModels.find((m) => m.assignedModels?.includes(docType) && (!m.defaultForModels || m.defaultForModels.length === 0));
    const modelBg = customBgByType[docType];

    if (cloudDefault?.url) {
      initialBgAppliedRef.current = true;
      setCustomBgImageUrl(cloudDefault.url);
      setActiveBgModelId(cloudDefault.id);
      setBgImageFit(cloudDefault.fit || "cover");
      setCustomBgScale(cloudDefault.fit === "contain" ? 90 : 100);
      setCustomBgOpacity(typeof cloudDefault.opacity === "number" && cloudDefault.opacity > 0.35 ? cloudDefault.opacity : 1);
      setCustomBgColorMode(cloudDefault.colorMode || "original");
      setCustomBgColorHex(cloudDefault.colorHex || "#92400E");
      setBgType("custom_img");
    } else if (modelBg?.url) {
      initialBgAppliedRef.current = true;
      setCustomBgImageUrl(modelBg.url);
      setActiveBgModelId(modelBg.modelId || null);
      setBgImageFit(modelBg.fit);
      setCustomBgScale(modelBg.scale);
      setCustomBgOpacity(typeof modelBg.opacity === "number" && modelBg.opacity > 0.35 ? modelBg.opacity : 1);
      setCustomBgColorMode(modelBg.colorMode);
      setCustomBgColorHex(modelBg.colorHex);
      setBgType("custom_img");
    }
  }, [isOpen, docType, savedBgModels, customBgByType]);

  // Atualiza automaticamente o texto do corpo com as datas corretas sempre que mudar tipo, data, cargo ou curso (a menos que o usuário tenha editado manualmente)
  useEffect(() => {
    if (!hasManualBodyEdit) {
      setCustomText(buildDefaultBodyText(docType, eventDate, candidateBirthDate, candidateRole, courseName, courseHours));
    }
  }, [docType, eventDate, candidateBirthDate, candidateRole, courseName, courseHours, hasManualBodyEdit]);

  // Persiste configurações de imagem por modelo sempre que alteradas em custom_img
  useEffect(() => {
    if (bgType !== "custom_img" || !customBgImageUrl) return;
    setCustomBgByType((prev) => {
      const next: Partial<Record<DocType, PerModelBgConfig>> = {
        ...prev,
        [docType]: {
          url: customBgImageUrl,
          modelId: activeBgModelId || undefined,
          fit: bgImageFit,
          scale: customBgScale,
          opacity: customBgOpacity,
          colorMode: customBgColorMode,
          colorHex: customBgColorHex,
        },
      };
      void savePersistedBgByType(next);
      return next;
    });
  }, [bgType, customBgImageUrl, activeBgModelId, bgImageFit, customBgScale, customBgOpacity, customBgColorMode, customBgColorHex, docType]);

  // Auto-fill form when selecting a member from the dropdown (somente o nome, sem cargo)
  const handleSelectMember = (memberId: string) => {
    setSelectedMemberId(memberId);
    if (memberId === "none") return;
    const found = members.find(m => m.id === memberId);
    if (found) {
      setCandidateName(found.name);
      if (docType !== "consagracao") {
        setCandidateRole("");
      }
      const memberSpouse = found.spouseName || found.conjuge || "";
      if (docType === "casamento" && memberSpouse) {
        setSpouseName(memberSpouse);
      }
      const rawBaptismIso = normalizeToIsoDate(found.baptismDate || found.dataBatismo);
      const rawMemberSinceIso = normalizeToIsoDate(found.membroDesde);
      const rawBirthIso = normalizeToIsoDate(found.birthDate || found.dataNascimento);

      const nextEventDate =
        docType === "batismo" && rawBaptismIso
          ? rawBaptismIso
          : docType === "membrasia" && rawMemberSinceIso
          ? rawMemberSinceIso
          : eventDate;
      const nextBirthDate = rawBirthIso || candidateBirthDate;
      if (nextEventDate !== eventDate) setEventDate(nextEventDate);
      if (rawBirthIso) setCandidateBirthDate(rawBirthIso);

      const { father, mother } = extractParentNames(found);
      if (father) setFatherName(father);
      if (mother) setMotherName(mother);

      setHasManualBodyEdit(false);
      setCustomText(buildDefaultBodyText(docType, nextEventDate, nextBirthDate, docType === "consagracao" ? candidateRole : "", courseName, courseHours));
      toast.success(`Dados de ${found.name} carregados no certificado!`);
    }
  };

  // Sync orientation & default preset texts automatically when changing document type
  const handleDocTypeChange = (type: DocType) => {
    setDocType(type);
    setOrientation("landscape");
    setHasManualBodyEdit(false);

    const nextRole = type === "consagracao" ? (candidateRole || "Diácono") : "";
    if (type === "consagracao" && !candidateRole) {
      setCandidateRole("Diácono");
    } else if (type !== "consagracao") {
      setCandidateRole("");
    }

    setCustomText(buildDefaultBodyText(type, eventDate, candidateBirthDate, nextRole, courseName, courseHours));

    if (type === "batismo") {
      setCustomTitle("CERTIFICADO DE BATISMO NAS ÁGUAS");
      setIntroPhrase("Certificamos que o(a) amado(a) irmão(ã)");
      setCustomVerse("\"Quem crer e for batizado será salvo.\" - Marcos 16:16");
      setColorTitle("#92400E");
      setColorName("#78350F");
      setColorAccentBorder("#D97706");
    } else if (type === "apresentacao") {
      setCustomTitle("CERTIFICADO DE APRESENTAÇÃO DE CRIANÇA");
      setIntroPhrase("Com grande alegria e gratidão a Deus, certificamos que a criança");
      setCustomVerse("\"Por este menino orava eu; e o Senhor ouviu a minha oração.\" - 1 Samuel 1:27");
      setColorTitle("#92400E");
      setColorName("#B45309");
      setColorAccentBorder("#F59E0B");
    } else if (type === "membrasia") {
      setCustomTitle("CERTIFICADO DE MEMBRASIA & COMUNHÃO");
      setIntroPhrase("Atestamos com júbilo que o(a) estimado(a) irmão(ã)");
      setCustomVerse("\"Assim que já não sois estrangeiros, mas concidadãos dos santos, e da família de Deus.\" - Efésios 2:19");
      setColorTitle("#1E40AF");
      setColorName("#1E3A8A");
      setColorAccentBorder("#2563EB");
    } else if (type === "consagracao") {
      setCustomTitle("CERTIFICADO DE CONSAGRAÇÃO MINISTERIAL");
      setIntroPhrase("Comissionamos e certificamos que o(a) amado(a) servo(a) de Deus");
      setCustomVerse("\"Procura apresentar-te a Deus aprovado, como obreiro que não tem de que se envergonhar.\" - 2 Timóteo 2:15");
      setColorTitle("#78350F");
      setColorName("#92400E");
      setColorAccentBorder("#B45309");
    } else if (type === "casamento") {
      setCustomTitle("CERTIFICADO DE BÊNÇÃO MATRIMONIAL");
      setIntroPhrase("Com grande alegria diante de Deus e das testemunhas, certificamos que");
      setCustomVerse("\"Assim não são mais dois, mas uma só carne. Portanto, o que Deus ajuntou não o separe o homem.\" - Mateus 19:6");
      setColorTitle("#831843");
      setColorName("#9F1239");
      setColorAccentBorder("#BE185D");
    } else if (type === "curso") {
      setCustomTitle("CERTIFICADO DE CONCLUSÃO DE DISCIPULADO");
      setIntroPhrase("Conferimos com louvor o presente certificado ao(à) aluno(a)");
      setCustomVerse("\"Lâmpada para os meus pés é tua palavra, e luz para o meu caminho.\" - Salmo 119:105");
      setColorTitle("#065F46");
      setColorName("#047857");
      setColorAccentBorder("#059669");
    }

    // Busca no Banco de Fundos (nuvem) ou cache local a imagem vinculada ao modelo escolhido
    const cloudDefault =
      savedBgModels.find((m) => m.defaultForModels?.includes(type)) ||
      savedBgModels.find((m) => m.assignedModels?.includes(type) && m.defaultForModels?.length === 0);
    const modelBg = customBgByType[type];

    setBgTargetModels([type]);

    if (cloudDefault?.url) {
      setCustomBgImageUrl(cloudDefault.url);
      setActiveBgModelId(cloudDefault.id);
      setBgImageFit(cloudDefault.fit || "cover");
      setCustomBgScale(cloudDefault.fit === "contain" ? 90 : 100);
      setCustomBgOpacity(typeof cloudDefault.opacity === "number" && cloudDefault.opacity > 0.35 ? cloudDefault.opacity : 1);
      setCustomBgColorMode(cloudDefault.colorMode || "original");
      setCustomBgColorHex(cloudDefault.colorHex || "#92400E");
      setBgType("custom_img");
    } else if (modelBg?.url) {
      setCustomBgImageUrl(modelBg.url);
      setActiveBgModelId(modelBg.modelId || null);
      setBgImageFit(modelBg.fit);
      setCustomBgScale(modelBg.scale);
      setCustomBgOpacity(typeof modelBg.opacity === "number" && modelBg.opacity > 0.35 ? modelBg.opacity : 1);
      setCustomBgColorMode(modelBg.colorMode);
      setCustomBgColorHex(modelBg.colorHex);
      setBgType("custom_img");
    } else {
      setCustomBgImageUrl("");
      setActiveBgModelId(null);
      if (type === "apresentacao" || type === "casamento") setBgType("marfim");
      else if (type === "curso") setBgType("white");
      else setBgType("pergaminho");
    }
  };

  // Background Styling Resolver (custom_img é renderizado em camada dedicada com tamanho, opacidade e coloração)
  const getBackgroundStyle = (): React.CSSProperties => {
    switch (bgType) {
      case "white":
        return { backgroundColor: "#FFFFFF" };
      case "pergaminho":
        return {
          backgroundColor: "#FDFBF7",
          backgroundImage: "radial-gradient(#E5D5C0 0.75px, transparent 0.75px), radial-gradient(#E5D5C0 0.75px, #FDFBF7 0.75px)",
          backgroundSize: "30px 30px",
          backgroundPosition: "0 0, 15px 15px"
        };
      case "marfim":
        return {
          background: "linear-gradient(135deg, #FFFDF9 0%, #FDF8ED 50%, #FAF0D9 100%)"
        };
      case "ouro_soft":
        return {
          background: "linear-gradient(135deg, #FFFBEB 0%, #FEF3C7 40%, #FDE68A 100%)"
        };
      case "azul_royal":
        return {
          background: "linear-gradient(135deg, #F0F9FF 0%, #E0F2FE 50%, #BAE6FD 100%)"
        };
      case "vinho_imperial":
        return {
          background: "linear-gradient(135deg, #FFF1F2 0%, #FFE4E6 50%, #FECDD3 100%)"
        };
      case "esmeralda":
        return {
          background: "linear-gradient(135deg, #ECFDF5 0%, #D1FAE5 50%, #A7F3D0 100%)"
        };
      case "custom_img":
        return { backgroundColor: "#FFFFFF" };
    }
  };

  const buildColorTintMatrix = (hex: string) => {
    const clean = hex.replace("#", "").trim();
    const full = clean.length === 3 ? clean.split("").map(c => c + c).join("") : clean.padEnd(6, "0");
    const r = (parseInt(full.slice(0, 2), 16) || 0) / 255;
    const g = (parseInt(full.slice(2, 4), 16) || 0) / 255;
    const b = (parseInt(full.slice(4, 6), 16) || 0) / 255;
    const lr = 0.2126;
    const lg = 0.7152;
    const lb = 0.0722;
    return [
      ((1 - r) * lr).toFixed(4), ((1 - r) * lg).toFixed(4), ((1 - r) * lb).toFixed(4), "0", r.toFixed(4),
      ((1 - g) * lr).toFixed(4), ((1 - g) * lg).toFixed(4), ((1 - g) * lb).toFixed(4), "0", g.toFixed(4),
      ((1 - b) * lr).toFixed(4), ((1 - b) * lg).toFixed(4), ((1 - b) * lb).toFixed(4), "0", b.toFixed(4),
      "0", "0", "0", "1", "0",
    ].join(" ");
  };

  const resolveImageColorFilter = (
    mode: "original" | "grayscale" | "sepia" | "gold" | "blue" | "wine" | "emerald" | "custom",
    svgFilterId: string
  ): string | undefined => {
    switch (mode) {
      case "grayscale":
        return "grayscale(100%)";
      case "sepia":
        return "sepia(100%)";
      case "gold":
        return "sepia(100%) saturate(260%) hue-rotate(8deg) brightness(95%)";
      case "blue":
        return "sepia(100%) saturate(300%) hue-rotate(185deg) brightness(90%)";
      case "wine":
        return "sepia(100%) saturate(280%) hue-rotate(305deg) brightness(82%)";
      case "emerald":
        return "sepia(100%) saturate(260%) hue-rotate(100deg) brightness(88%)";
      case "custom":
        return `url(#${svgFilterId})`;
      case "original":
      default:
        return undefined;
    }
  };

  const withFirestoreTimeout = async <T,>(promise: Promise<T>, ms = 2500): Promise<T> => {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => setTimeout(() => reject(new Error("firestore_timeout")), ms)),
    ]);
  };

  // Upload e Cadastro Organizado no Banco de Panos de Fundo (1 ou vários arquivos + Firestore + Cache Local)
  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFiles = Array.from(e.target.files || []);
    e.target.value = "";
    if (selectedFiles.length === 0) return;

    const validFiles = selectedFiles.filter((f) => f.size <= 12 * 1024 * 1024);
    const skippedCount = selectedFiles.length - validFiles.length;
    if (skippedCount > 0) {
      toast.warning(`${skippedCount} arquivo(s) ignorado(s) por exceder 12MB.`);
    }
    if (validFiles.length === 0) return;

    setBgSaving(true);
    setBgUploadStatus(
      validFiles.length > 1
        ? `Processando ${validFiles.length} fundos...`
        : "Salvando no banco..."
    );
    const toastId = toast.loading(
      validFiles.length > 1
        ? `Processando e salvando ${validFiles.length} panos de fundo...`
        : "Otimizando e salvando pano de fundo..."
    );

    const assigned: DocType[] = bgTargetModels.length > 0 ? bgTargetModels : [docType];
    const addedModels: CustomBgModel[] = [];
    let cloudSavedCount = 0;

    try {
      // Se definido como padrão, desmarca padrão de outros fundos para os mesmos modelos (não bloqueante)
      if (bgSetAsDefault) {
        const conflicting = savedBgModels.filter(
          (m) => m.isCloud && m.defaultForModels?.some((d) => assigned.includes(d))
        );
        if (conflicting.length > 0) {
          void Promise.all(
            conflicting.map((c) =>
              withFirestoreTimeout(
                updateDoc(doc(db, "certificate_backgrounds", c.id), {
                  defaultForModels: (c.defaultForModels || []).filter((d) => !assigned.includes(d)),
                }),
                2000
              ).catch(() => undefined)
            )
          );
        }
      }

      for (let i = 0; i < validFiles.length; i++) {
        const file = validFiles[i];
        if (validFiles.length > 1) {
          setBgUploadStatus(`Salvando ${i + 1} de ${validFiles.length}...`);
        }

        try {
          const optimizedUrl = await compressBgImageToDataUrl(file);
          const cleanFileName = file.name.replace(/\.[^/.]+$/, "").trim();
          const modelName =
            validFiles.length === 1
              ? bgUploadName.trim() || cleanFileName || `Fundo ${DOC_TYPE_LABELS[docType]}`
              : bgUploadName.trim()
                ? `${bgUploadName.trim()} - ${cleanFileName || i + 1}`
                : cleanFileName || `Fundo ${DOC_TYPE_LABELS[docType]} ${i + 1}`;

          const defaults: DocType[] = bgSetAsDefault && i === 0 ? assigned : [];
          const createdAtIso = new Date(Date.now() + i).toISOString();
          const savedId = `bg_model_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 6)}`;

          const payload = stripUndefinedDeep({
            name: modelName,
            url: optimizedUrl,
            assignedModels: assigned,
            defaultForModels: defaults,
            fit: bgImageFit === "contain" ? "cover" : bgImageFit,
            opacity: customBgOpacity,
            colorMode: customBgColorMode,
            colorHex: customBgColorHex,
            branchId: currentBranch || "sede",
            createdAt: createdAtIso,
            createdBy: auth.currentUser?.email || "secretaria",
          });

          const localModel: CustomBgModel = {
            id: savedId,
            name: modelName,
            url: optimizedUrl,
            createdAt: createdAtIso,
            assignedModels: assigned,
            defaultForModels: defaults,
            fit: payload.fit,
            opacity: customBgOpacity,
            colorMode: customBgColorMode,
            colorHex: customBgColorHex,
            branchId: currentBranch || "sede",
            isCloud: false,
          };

          // Atualiza imediatamente na galeria e persistência local (IndexedDB + localStorage)
          setSavedBgModels((prev) => {
            const cleanedPrev = defaults.length
              ? prev.map((p) => ({
                  ...p,
                  defaultForModels: (p.defaultForModels || []).filter((d) => !defaults.includes(d)),
                }))
              : prev;
            const updated = [localModel, ...cleanedPrev.filter((x) => x.id !== savedId)];
            void savePersistedBgModels(updated);
            return updated;
          });

          let savedCloud = false;
          try {
            await withFirestoreTimeout(
              setDoc(doc(db, "certificate_backgrounds", savedId), payload),
              2500
            );
            savedCloud = true;
            cloudSavedCount++;
            setSavedBgModels((prev) => {
              const updated = prev.map((m) => (m.id === savedId ? { ...m, isCloud: true } : m));
              void savePersistedBgModels(updated);
              return updated;
            });
          } catch (err) {
            logFirestoreError(err, OperationType.CREATE, "certificate_backgrounds");
          }

          addedModels.push({ ...localModel, isCloud: savedCloud });
        } catch (fileErr) {
          console.warn(`Erro ao processar arquivo ${file.name}:`, fileErr);
        }
      }

      if (addedModels.length > 0) {
        const previewTarget = addedModels[0];
        setCustomBgImageUrl(previewTarget.url);
        setActiveBgModelId(previewTarget.id);
        setBgType("custom_img");
        setBgImageFit(previewTarget.fit || "cover");
        setCustomBgScale(100);
        setBgUploadName("");

        if (addedModels.length === 1) {
          toast.success(
            cloudSavedCount > 0
              ? `Fundo "${addedModels[0].name}" salvo no banco para ${assigned.map((t) => DOC_TYPE_LABELS[t]).join(", ")}!`
              : `Fundo "${addedModels[0].name}" adicionado ao acervo local para ${DOC_TYPE_LABELS[docType]}!`,
            { id: toastId }
          );
        } else {
          toast.success(
            cloudSavedCount === addedModels.length
              ? `${addedModels.length} panos de fundo salvos no banco!`
              : `${addedModels.length} panos de fundo adicionados ao acervo!`,
            { id: toastId }
          );
        }
      } else {
        toast.error("Não foi possível processar as imagens selecionadas.", { id: toastId });
      }
    } catch {
      toast.error("Não foi possível processar a imagem.", { id: toastId });
    } finally {
      setBgSaving(false);
      setBgUploadStatus("");
    }
  };

  const syncPendingBgModelsToCloud = async (showFeedback = false) => {
    if (syncingPendingBgRef.current || isFirestoreWriteQuotaExhausted()) return;
    const pending = savedBgModels.filter((m) => !m.isCloud && m.url);
    if (pending.length === 0) return;
    syncingPendingBgRef.current = true;
    let syncedCount = 0;
    try {
      for (const item of pending) {
        if (isFirestoreWriteQuotaExhausted()) break;
        try {
          const payload = stripUndefinedDeep({
            name: item.name,
            url: item.url,
            assignedModels: item.assignedModels || [docType],
            defaultForModels: item.defaultForModels || [],
            fit: item.fit || "cover",
            opacity: item.opacity ?? 0.25,
            colorMode: item.colorMode || "original",
            colorHex: item.colorHex || "#92400E",
            branchId: item.branchId || currentBranch || "sede",
            createdAt: item.createdAt || new Date().toISOString(),
            createdBy: item.createdBy || auth.currentUser?.email || "secretaria",
          });
          await withFirestoreTimeout(
            setDoc(doc(db, "certificate_backgrounds", item.id), payload),
            3000
          );
          syncedCount++;
          setSavedBgModels((prev) => {
            const updated = prev.map((m) => (m.id === item.id ? { ...m, isCloud: true } : m));
            void savePersistedBgModels(updated);
            return updated;
          });
        } catch {
          // Mantém salvo no IndexedDB local para tentar novamente depois
        }
      }
      if (showFeedback && syncedCount > 0) {
        toast.success(`${syncedCount} pano(s) de fundo sincronizado(s) com o banco!`);
      }
    } finally {
      syncingPendingBgRef.current = false;
    }
  };

  useEffect(() => {
    if (!isOpen || isFirestoreWriteQuotaExhausted()) return;
    const hasPending = savedBgModels.some((m) => !m.isCloud);
    if (!hasPending) return;
    const timer = window.setTimeout(() => {
      void syncPendingBgModelsToCloud(false);
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [isOpen, savedBgModels.length]);

  const handleSelectBgModel = (model: CustomBgModel) => {
    initialBgAppliedRef.current = true;
    setCustomBgImageUrl(model.url);
    setActiveBgModelId(model.id);
    setBgType("custom_img");
    setBgImageFit(model.fit || (bgImageFit === "contain" ? "cover" : bgImageFit));
    setCustomBgScale(model.fit === "contain" ? 90 : 100);
    setCustomBgOpacity(typeof model.opacity === "number" && model.opacity > 0.35 ? model.opacity : 1);
    if (model.colorMode) setCustomBgColorMode(model.colorMode);
    if (model.colorHex) setCustomBgColorHex(model.colorHex);
    toast.success(`Fundo "${model.name}" aplicado em destaque para ${DOC_TYPE_LABELS[docType]}!`);
  };

  const handleSetDefaultBgForCurrentModel = async (model: CustomBgModel, e: React.MouseEvent) => {
    e.stopPropagation();
    const isCurrentlyDefault = Boolean(model.defaultForModels?.includes(docType));

    const nextDefaults = isCurrentlyDefault
      ? (model.defaultForModels || []).filter((t) => t !== docType)
      : Array.from(new Set([...(model.defaultForModels || []), docType]));
    const nextAssigned = Array.from(new Set([...(model.assignedModels || []), docType]));

    // Atualiza imediatamente no estado local e IndexedDB + localStorage
    setSavedBgModels((prev) => {
      const updated = prev.map((m) => {
        if (m.id === model.id) {
          return { ...m, defaultForModels: nextDefaults, assignedModels: nextAssigned };
        }
        if (!isCurrentlyDefault) {
          return {
            ...m,
            defaultForModels: (m.defaultForModels || []).filter((d) => d !== docType),
          };
        }
        return m;
      });
      void savePersistedBgModels(updated);
      return updated;
    });

    if (!isCurrentlyDefault) {
      handleSelectBgModel(model);
      toast.success(`"${model.name}" definido como fundo automático de ${DOC_TYPE_LABELS[docType]}!`);
    } else {
      toast.info(`"${model.name}" removido como padrão de ${DOC_TYPE_LABELS[docType]}.`);
    }

    if (!isFirestoreWriteQuotaExhausted()) {
      try {
        if (!isCurrentlyDefault) {
          const others = savedBgModels.filter(
            (m) => m.isCloud && m.id !== model.id && m.defaultForModels?.includes(docType)
          );
          await Promise.all(
            others.map((o) =>
              withFirestoreTimeout(
                updateDoc(doc(db, "certificate_backgrounds", o.id), {
                  defaultForModels: (o.defaultForModels || []).filter((d) => d !== docType),
                }),
                2000
              ).catch(() => undefined)
            )
          );
        }
        const upsertPayload = stripUndefinedDeep({
          name: model.name,
          url: model.url,
          defaultForModels: nextDefaults,
          assignedModels: nextAssigned,
          fit: model.fit || "cover",
          opacity: model.opacity ?? 0.25,
          colorMode: model.colorMode || "original",
          colorHex: model.colorHex || "#92400E",
          branchId: model.branchId || currentBranch || "sede",
          createdAt: model.createdAt || new Date().toISOString(),
          createdBy: model.createdBy || auth.currentUser?.email || "secretaria",
        });
        await withFirestoreTimeout(
          setDoc(doc(db, "certificate_backgrounds", model.id), upsertPayload, { merge: true }),
          2500
        );
        if (!model.isCloud) {
          setSavedBgModels((prev) => {
            const updated = prev.map((m) => (m.id === model.id ? { ...m, isCloud: true } : m));
            void savePersistedBgModels(updated);
            return updated;
          });
        }
      } catch (err) {
        logFirestoreError(err, OperationType.UPDATE, `certificate_backgrounds/${model.id}`);
      }
    }
  };

  const handleSelectTextureBg = (textureBg: Exclude<CertificateStyleSnapshot["bgType"], "custom_img">) => {
    initialBgAppliedRef.current = true;
    setBgType(textureBg);
    setCustomBgImageUrl("");
    setActiveBgModelId(null);
    setCustomBgByType((prev) => {
      if (!prev[docType]) return prev;
      const next = { ...prev };
      delete next[docType];
      void savePersistedBgByType(next);
      return next;
    });
  };

  const handleApplyBgToAllModels = () => {
    if (!customBgImageUrl) {
      toast.error("Faça upload ou selecione uma imagem de fundo primeiro.");
      return;
    }
    const next: Partial<Record<DocType, PerModelBgConfig>> = {};
    ALL_DOC_TYPES.forEach((t) => {
      next[t] = {
        url: customBgImageUrl,
        modelId: activeBgModelId || undefined,
        fit: bgImageFit,
        scale: customBgScale,
        opacity: customBgOpacity,
        colorMode: customBgColorMode,
        colorHex: customBgColorHex,
      };
    });
    setCustomBgByType(next);
    void savePersistedBgByType(next);
    toast.success("Imagem de fundo aplicada a todos os 6 modelos de certificado!");
  };

  const handleDeleteBgModel = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const target = savedBgModels.find((m) => m.id === id);
    deletedBgIdsRef.current.add(id);
    void addDeletedBgId(id);

    const updated = savedBgModels.filter((m) => m.id !== id);
    setSavedBgModels(updated);
    if (activeBgModelId === id) {
      setActiveBgModelId(null);
    }
    void savePersistedBgModels(updated);
    toast.success("Pano de fundo removido do acervo.");

    if (target?.isCloud) {
      try {
        await withFirestoreTimeout(deleteDoc(doc(db, "certificate_backgrounds", id)), 2500);
      } catch (err) {
        logFirestoreError(err, OperationType.DELETE, `certificate_backgrounds/${id}`);
      }
    }
  };

  // Snapshot completo de fontes, formatação, posicionamento, cores, fundo, bordas e selo
  const buildStyleSnapshot = (): CertificateStyleSnapshot => ({
    headerLayout,
    logoAlign,
    logoOffsetX,
    logoOffsetY,
    headerTextAlign,
    headerTextOffsetX,
    headerTextOffsetY,
    showHeaderDivider,
    titleOffsetY,
    bodyOffsetY,
    signaturesOffsetY,
    fontFamilyTitle,
    fontFamilyName,
    fontFamilyBody,
    fontSizeHeader,
    fontSizeTitle,
    fontSizeIntro,
    fontSizeName,
    fontSizeBody,
    fontSizeDetails,
    fontSizeSignatures,
    fmtHeader,
    fmtTitle,
    fmtIntro,
    fmtName,
    fmtBody,
    fmtVerse,
    fmtSignatures,
    colorTitle,
    colorName,
    colorBody,
    colorAccentBorder,
    textEffect,
    bgType,
    bgImageFit,
    bgModelId: activeBgModelId ?? null,
    customBgInlineUrl:
      bgType === "custom_img" && !activeBgModelId && customBgImageUrl && customBgImageUrl.length < 250000
        ? customBgImageUrl
        : undefined,
    customBgScale,
    customBgOpacity,
    customBgColorMode,
    customBgColorHex,
    headerLogoSize,
    headerLogoColorMode,
    headerLogoColorHex,
    removeLogoBg,
    logoBgTolerance,
    borderPattern,
    sealType,
    showWatermark,
    watermarkOpacity,
    watermarkScale,
    includeDigitalSignatures,
  });

  const applyStyleSnapshot = (style?: CertificateStyleSnapshot) => {
    if (!style) return;
    setHeaderLayout(style.headerLayout || "center");
    setLogoAlign(style.logoAlign || "center");
    setLogoOffsetX(style.logoOffsetX ?? 0);
    setLogoOffsetY(style.logoOffsetY ?? 0);
    setHeaderTextAlign(style.headerTextAlign || (style.headerLayout === "left_logo" ? "left" : "center"));
    setHeaderTextOffsetX(style.headerTextOffsetX ?? 0);
    setHeaderTextOffsetY(style.headerTextOffsetY ?? 0);
    setShowHeaderDivider(style.showHeaderDivider ?? true);
    setTitleOffsetY(style.titleOffsetY ?? 0);
    setBodyOffsetY(style.bodyOffsetY ?? 0);
    setSignaturesOffsetY(style.signaturesOffsetY ?? 0);
    setFontFamilyTitle(style.fontFamilyTitle || "'Cinzel', serif");
    setFontFamilyName(style.fontFamilyName || "'Great Vibes', cursive");
    setFontFamilyBody(style.fontFamilyBody || "'Times New Roman', Times, serif");
    setFontSizeHeader(style.fontSizeHeader || 13);
    setFontSizeTitle(style.fontSizeTitle || 28);
    setFontSizeIntro(style.fontSizeIntro || 14);
    setFontSizeName(style.fontSizeName || 36);
    setFontSizeBody(style.fontSizeBody || 15);
    setFontSizeDetails(style.fontSizeDetails || 12);
    setFontSizeSignatures(style.fontSizeSignatures || 11);
    setFmtHeader(style.fmtHeader || { bold: true, italic: false, underline: false });
    setFmtTitle(style.fmtTitle || { bold: true, italic: false, underline: false });
    setFmtIntro(style.fmtIntro || { bold: false, italic: true, underline: false });
    setFmtName(style.fmtName || { bold: false, italic: false, underline: false });
    setFmtBody(style.fmtBody || { bold: false, italic: false, underline: false });
    setFmtVerse(style.fmtVerse || { bold: false, italic: true, underline: false });
    setFmtSignatures(style.fmtSignatures || { bold: true, italic: false, underline: false });
    setColorTitle(style.colorTitle || "#92400E");
    setColorName(style.colorName || "#78350F");
    setColorBody(style.colorBody || "#1F2937");
    setColorAccentBorder(style.colorAccentBorder || "#D97706");
    setTextEffect(style.textEffect || "shadow");
    setBgImageFit(style.bgImageFit || "cover");
    setCustomBgScale(style.customBgScale ?? 100);
    setCustomBgOpacity(style.customBgOpacity ?? 0.25);
    setCustomBgColorMode(style.customBgColorMode || "original");
    setCustomBgColorHex(style.customBgColorHex || "#92400E");
    setHeaderLogoSize(style.headerLogoSize ?? 60);
    setHeaderLogoColorMode(style.headerLogoColorMode || "original");
    setHeaderLogoColorHex(style.headerLogoColorHex || "#92400E");
    setRemoveLogoBg(style.removeLogoBg ?? false);
    setLogoBgTolerance(style.logoBgTolerance ?? 30);
    setBorderPattern(style.borderPattern || "gold_double");
    setSealType(style.sealType || "none");
    setShowWatermark(style.showWatermark ?? true);
    setWatermarkOpacity(style.watermarkOpacity ?? 0.05);
    setWatermarkScale(style.watermarkScale ?? 100);
    setIncludeDigitalSignatures(style.includeDigitalSignatures ?? true);

    if (style.bgType === "custom_img") {
      const foundModel = style.bgModelId ? savedBgModels.find(m => m.id === style.bgModelId) : undefined;
      const resolvedUrl = foundModel?.url || style.customBgInlineUrl || customBgImageUrl;
      if (resolvedUrl) {
        setCustomBgImageUrl(resolvedUrl);
        setActiveBgModelId(foundModel?.id || style.bgModelId || null);
        setBgType("custom_img");
      } else {
        setBgType("pergaminho");
      }
    } else {
      setBgType(style.bgType || "pergaminho");
    }
  };

  // Remove propriedades undefined antes de gravar no Firestore
  const stripUndefinedDeep = (obj: any): any => {
    if (Array.isArray(obj)) return obj.map(stripUndefinedDeep);
    if (obj && typeof obj === "object") {
      const clean: Record<string, any> = {};
      Object.entries(obj).forEach(([k, v]) => {
        if (v !== undefined) {
          clean[k] = stripUndefinedDeep(v);
        }
      });
      return clean;
    }
    return obj;
  };

  const recordCertificateHistory = async (
    actionType: "pdf" | "print" | "png" | "lote",
    override?: {
      candidateName: string;
      spouseName?: string;
      candidateRole?: string;
      fatherName?: string;
      motherName?: string;
      candidateBirthDate?: string;
      customText: string;
    }
  ) => {
    const cName = (override ? override.candidateName : candidateName).trim();
    if (!cName) return;
    const payload = stripUndefinedDeep({
      docType,
      customTitle,
      introPhrase,
      candidateName: cName,
      spouseName: docType === "casamento" ? (override ? override.spouseName : spouseName) || "" : "",
      candidateRole: override ? override.candidateRole || "" : candidateRole || "",
      fatherName: docType === "apresentacao" ? (override ? override.fatherName : fatherName) || "" : "",
      motherName: docType === "apresentacao" ? (override ? override.motherName : motherName) || "" : "",
      courseName: docType === "curso" ? courseName || "" : "",
      courseHours: docType === "curso" ? courseHours || "" : "",
      eventDate,
      candidateBirthDate: override ? override.candidateBirthDate || "" : candidateBirthDate || "",
      celebrantPastor: celebrantPastor || "",
      customVerse: customVerse || "",
      customText: override ? override.customText : customText,
      churchHeaderName: churchHeaderName || "",
      churchHeaderBranch: churchHeaderBranch || "",
      churchCnpj: churchCnpj || "",
      churchAddress: churchAddress || "",
      churchBairro: churchBairro || "",
      churchCity: churchCity || "",
      pastorName: pastorName || "",
      pastorTitle: pastorTitle || "",
      secName: secName || "",
      secTitle: secTitle || "",
      branchId: currentBranch || "",
      actionType,
      issuedAt: new Date().toISOString(),
      issuedBy: auth.currentUser?.email || auth.currentUser?.uid || "Secretaria",
      styleSnapshot: buildStyleSnapshot(),
    });

    try {
      await addDoc(collection(db, "certificate_history"), payload);
    } catch (err) {
      logFirestoreError(err, OperationType.CREATE, "certificate_history");
    }
  };

  const handleSaveFavoritePreset = async () => {
    const trimmed = newPresetName.trim();
    if (!trimmed) {
      toast.error("Informe um nome para salvar o modelo favorito.");
      return;
    }
    const payload = stripUndefinedDeep({
      name: trimmed,
      docType,
      branchId: currentBranch || "",
      createdAt: new Date().toISOString(),
      style: buildStyleSnapshot(),
    });
    try {
      await addDoc(collection(db, "certificate_presets"), payload);
      setNewPresetName("");
      toast.success(`Estilo favorito "${trimmed}" salvo!`);
    } catch (err) {
      logFirestoreError(err, OperationType.CREATE, "certificate_presets");
      toast.error("Não foi possível salvar o estilo favorito.");
    }
  };

  const handleApplyFavoritePreset = (preset: CertificatePreset) => {
    applyStyleSnapshot(preset.style);
    toast.success(`Estilo favorito "${preset.name}" aplicado!`);
  };

  const handleDeleteFavoritePreset = async (id: string) => {
    try {
      await deleteDoc(doc(db, "certificate_presets", id));
      toast.success("Estilo favorito excluído.");
    } catch (err) {
      logFirestoreError(err, OperationType.DELETE, `certificate_presets/${id}`);
      toast.error("Erro ao excluir estilo favorito.");
    }
  };

  const handleRestoreFromHistory = (item: CertificateHistoryItem) => {
    setDocType(item.docType);
    setCustomTitle(item.customTitle);
    setIntroPhrase(item.introPhrase);
    setCandidateName(item.candidateName);
    setSpouseName(item.spouseName || "");
    setCandidateRole(item.candidateRole || "");
    setFatherName(item.fatherName || "");
    setMotherName(item.motherName || "");
    if (item.courseName !== undefined) setCourseName(item.courseName);
    if (item.courseHours !== undefined) setCourseHours(item.courseHours);
    setEventDate(item.eventDate || initialEventDate);
    setCandidateBirthDate(item.candidateBirthDate || "");
    setCelebrantPastor(item.celebrantPastor || "");
    setCustomVerse(item.customVerse || "");
    setHasManualBodyEdit(true);
    setCustomText(item.customText);
    if (item.churchHeaderName) setChurchHeaderName(item.churchHeaderName);
    if (item.churchHeaderBranch !== undefined) setChurchHeaderBranch(item.churchHeaderBranch);
    if (item.churchCnpj !== undefined) setChurchCnpj(item.churchCnpj);
    if (item.churchAddress !== undefined) setChurchAddress(item.churchAddress);
    if (item.churchBairro !== undefined) setChurchBairro(item.churchBairro);
    if (item.churchCity !== undefined) setChurchCity(item.churchCity);
    if (item.pastorName) setPastorName(item.pastorName);
    if (item.pastorTitle) setPastorTitle(item.pastorTitle);
    if (item.secName) setSecName(item.secName);
    if (item.secTitle) setSecTitle(item.secTitle);
    if (item.styleSnapshot) {
      applyStyleSnapshot(item.styleSnapshot);
    }
    setActiveLeftTab("conteudo");
    toast.success(`2ª via de "${item.candidateName}" carregada! Clique em Imprimir A4 ou Baixar PDF.`);
  };

  const handleDeleteHistoryItem = async (id: string) => {
    try {
      await deleteDoc(doc(db, "certificate_history", id));
      toast.success("Registro removido do histórico.");
    } catch (err) {
      logFirestoreError(err, OperationType.DELETE, `certificate_history/${id}`);
      toast.error("Erro ao remover registro.");
    }
  };

  const captureCertificatePng = async (el: HTMLElement, pixelRatio: number = 2.5): Promise<string> => {
    const parentEl = el.parentElement;
    const prevParentTransform = parentEl ? parentEl.style.transform : "";
    const prevElTransform = el.style.transform;

    const imgs = Array.from(el.querySelectorAll("img"));
    imgs.forEach((img) => {
      const src = img.getAttribute("src") || "";
      if (/^https?:\/\//i.test(src) && !img.hasAttribute("crossorigin")) {
        img.setAttribute("crossorigin", "anonymous");
      }
    });

    try {
      if (parentEl) parentEl.style.transform = "none";
      el.style.transform = "none";

      const targetWidth = el.offsetWidth || 1123;
      const targetHeight = el.offsetHeight || 794;
      const baseOptions = {
        quality: 1,
        pixelRatio,
        width: targetWidth,
        height: targetHeight,
        backgroundColor: "#ffffff",
        cacheBust: false,
      };

      try {
        return await toPng(el, baseOptions);
      } catch (firstErr) {
        console.warn("Captura toPng falhou na 1ª tentativa (tentando com skipFonts):", firstErr);
        return await toPng(el, {
          ...baseOptions,
          skipFonts: true,
        });
      }
    } finally {
      el.style.transform = prevElTransform;
      if (parentEl) parentEl.style.transform = prevParentTransform;
    }
  };

  const handleGenerateBatchPdf = async () => {
    const selectedMembers = members.filter(m => batchSelectedMemberIds.includes(m.id));
    const manualEntries = batchManualLines
      .split(/\r?\n/)
      .map(s => s.trim())
      .filter(Boolean);

    type BatchEntry = {
      candidateName: string;
      spouseName?: string;
      candidateRole?: string;
      fatherName?: string;
      motherName?: string;
      candidateBirthDate?: string;
      customText: string;
    };

    const entries: BatchEntry[] = [];

    selectedMembers.forEach((m) => {
      const mBaptismIso = normalizeToIsoDate(m.baptismDate || m.dataBatismo);
      const mMemberSinceIso = normalizeToIsoDate(m.membroDesde);
      const mEventDate =
        docType === "batismo" && mBaptismIso
          ? mBaptismIso
          : docType === "membrasia" && mMemberSinceIso
          ? mMemberSinceIso
          : eventDate;
      const mBirthDate = normalizeToIsoDate(m.birthDate || m.dataNascimento) || candidateBirthDate;
      const mRole = docType === "consagracao" ? (candidateRole || m.role || "Obreiro(a)") : "";
      const extracted = extractParentNames(m);
      const mFather = docType === "apresentacao" ? (extracted.father || fatherName) : "";
      const mMother = docType === "apresentacao" ? (extracted.mother || motherName) : "";
      entries.push({
        candidateName: m.name,
        spouseName: docType === "casamento" ? (m.spouseName || m.conjuge || spouseName) : undefined,
        candidateRole: mRole,
        fatherName: mFather,
        motherName: mMother,
        candidateBirthDate: mBirthDate,
        customText: buildDefaultBodyText(docType, mEventDate, mBirthDate, mRole, courseName, courseHours),
      });
    });

    manualEntries.forEach((line) => {
      let cName = line;
      let sName = spouseName;
      if (docType === "casamento" && (line.includes("&") || line.includes("/"))) {
        const sep = line.includes("&") ? "&" : "/";
        const parts = line.split(sep);
        cName = parts[0]?.trim() || line;
        sName = parts[1]?.trim() || spouseName;
      }
      const mRole = docType === "consagracao" ? candidateRole : "";
      entries.push({
        candidateName: cName,
        spouseName: docType === "casamento" ? sName : undefined,
        candidateRole: mRole,
        fatherName,
        motherName,
        candidateBirthDate,
        customText: buildDefaultBodyText(docType, eventDate, candidateBirthDate, mRole, courseName, courseHours),
      });
    });

    if (entries.length === 0) {
      toast.error("Selecione ao menos um membro ou digite nomes na lista de lote.");
      return;
    }

    const el = document.getElementById("certificado-print-container");
    if (!el) {
      toast.error("Área de visualização do certificado não encontrada.");
      return;
    }

    setBatchGenerating(true);
    setBatchProgress({ current: 0, total: entries.length });
    const toastId = toast.loading(`Gerando lote com ${entries.length} certificado(s) em A4 Paisagem...`);

    try {
      const pdf = new jsPDF({
        orientation: "landscape",
        unit: "mm",
        format: "a4",
      });

      for (let i = 0; i < entries.length; i++) {
        const entry = entries[i];
        setBatchProgress({ current: i + 1, total: entries.length });
        setBatchOverride(entry);

        await new Promise((resolve) => setTimeout(resolve, 140));
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve(null))));

        const dataUrl = await captureCertificatePng(el, 2.2);

        if (i > 0) {
          pdf.addPage("a4", "landscape");
        }
        pdf.addImage(dataUrl, "PNG", 0, 0, 297, 210, undefined, "FAST");
      }

      pdf.save(`CERTIFICADOS_LOTE_${docType.toUpperCase()}_${entries.length}x.pdf`);
      toast.success(`PDF em lote gerado com ${entries.length} certificados (1 por página)!`, { id: toastId });

      entries.forEach((entry) => {
        void recordCertificateHistory("lote", entry);
      });
    } catch (err) {
      console.error("Erro na geração em lote:", err);
      toast.error("Erro ao gerar PDF em lote.", { id: toastId });
    } finally {
      setBatchOverride(null);
      setBatchGenerating(false);
      setBatchProgress(null);
    }
  };

  // Upload custom signatures directly if requested
  const handleUploadPastorSig = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = (ev) => {
        if (ev.target?.result) {
          setPastorSignatureUrl(ev.target.result as string);
          toast.success("Assinatura do Pastor atualizada no certificado!");
        }
      };
      reader.readAsDataURL(file);
    }
  };

  const handleUploadSecSig = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = (ev) => {
        if (ev.target?.result) {
          setSecSignatureUrl(ev.target.result as string);
          toast.success("Assinatura da Secretaria atualizada no certificado!");
        }
      };
      reader.readAsDataURL(file);
    }
  };

  // Text Shadow Effect Resolver
  const getTextEffectStyle = (type: "title" | "name" | "body") => {
    switch (textEffect) {
      case "shadow":
        return { textShadow: "1px 2px 4px rgba(0,0,0,0.18)" };
      case "gold_glow":
        return { textShadow: "0 0 8px rgba(217, 119, 6, 0.4), 1px 1px 2px rgba(0,0,0,0.3)" };
      case "emboss":
        return { textShadow: "-1px -1px 1px rgba(255,255,255,0.8), 1px 1px 2px rgba(0,0,0,0.4)" };
      case "none":
      default:
        return {};
    }
  };

  const handleHeaderLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (file.size > 5 * 1024 * 1024) {
        toast.error("Logo muito grande! Selecione uma imagem menor que 5MB.");
        return;
      }
      const reader = new FileReader();
      reader.onload = (ev) => {
        if (ev.target?.result) {
          setCustomHeaderLogoUrl(ev.target.result as string);
          toast.success("Logo personalizado aplicado no certificado!");
        }
      };
      reader.readAsDataURL(file);
    }
  };

  const adjustAllFontSizes = (delta: number) => {
    setFontSizeHeader(v => Math.min(26, Math.max(9, v + delta)));
    setFontSizeTitle(v => Math.min(56, Math.max(16, v + delta * 2)));
    setFontSizeIntro(v => Math.min(26, Math.max(10, v + delta)));
    setFontSizeName(v => Math.min(72, Math.max(20, v + delta * 2)));
    setFontSizeBody(v => Math.min(28, Math.max(10, v + delta)));
    setFontSizeDetails(v => Math.min(22, Math.max(9, v + delta)));
    setFontSizeSignatures(v => Math.min(20, Math.max(9, v + delta)));
  };

  const churchName = churchHeaderName || "IGREJA EVANGÉLICA PENTECOSTAL O BRASIL PARA CRISTO";
  const logoUrl = customHeaderLogoUrl || getRegisteredChurchLogo(currentBranch) || leadership.church.logoUrl || null;

  useEffect(() => {
    if (!isOpen || !removeLogoBg || !logoUrl) {
      setProcessedLogoUrl(null);
      return;
    }
    let active = true;
    removeWhiteBgFromLogoUrl(logoUrl, logoBgTolerance).then((cleanUrl) => {
      if (active) setProcessedLogoUrl(cleanUrl);
    });
    return () => {
      active = false;
    };
  }, [isOpen, removeLogoBg, logoUrl, logoBgTolerance]);

  const effectiveLogoUrl = removeLogoBg && processedLogoUrl ? processedLogoUrl : logoUrl;

  const getFmtCss = (flags: TextFormatFlags): React.CSSProperties => ({
    fontWeight: flags.bold ? 700 : 400,
    fontStyle: flags.italic ? "italic" : "normal",
    textDecoration: flags.underline ? "underline" : "none",
  });

  const renderFmtButtons = (
    flags: TextFormatFlags,
    setter: React.Dispatch<React.SetStateAction<TextFormatFlags>>
  ) => (
    <div className="inline-flex items-center gap-0.5 bg-slate-100 dark:bg-slate-900 p-0.5 rounded-md border shrink-0">
      <button
        type="button"
        onClick={() => setter((prev) => ({ ...prev, bold: !prev.bold }))}
        title="Negrito"
        className={`h-5 w-5 rounded flex items-center justify-center transition-colors ${
          flags.bold
            ? "bg-amber-600 text-white shadow-2xs"
            : "text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800"
        }`}
      >
        <Bold className="w-3 h-3" />
      </button>
      <button
        type="button"
        onClick={() => setter((prev) => ({ ...prev, italic: !prev.italic }))}
        title="Itálico"
        className={`h-5 w-5 rounded flex items-center justify-center transition-colors ${
          flags.italic
            ? "bg-amber-600 text-white shadow-2xs"
            : "text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800"
        }`}
      >
        <Italic className="w-3 h-3" />
      </button>
      <button
        type="button"
        onClick={() => setter((prev) => ({ ...prev, underline: !prev.underline }))}
        title="Sublinhado"
        className={`h-5 w-5 rounded flex items-center justify-center transition-colors ${
          flags.underline
            ? "bg-amber-600 text-white shadow-2xs"
            : "text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800"
        }`}
      >
        <Underline className="w-3 h-3" />
      </button>
    </div>
  );

  const resetAllPositions = () => {
    setLogoAlign("center");
    setLogoOffsetX(0);
    setLogoOffsetY(0);
    setHeaderTextAlign(headerLayout === "left_logo" ? "left" : headerLayout === "right_logo" ? "right" : "center");
    setHeaderTextOffsetX(0);
    setHeaderTextOffsetY(0);
    setTitleOffsetY(0);
    setBodyOffsetY(0);
    setSignaturesOffsetY(0);
    toast.success("Posições restauradas ao padrão!");
  };

  const effectiveFilenameCandidate =
    docType === "casamento" && spouseName.trim()
      ? `${candidateName}_e_${spouseName}`
      : candidateName;

  // Print Document A4 Paisagem (297 x 210 mm) - Disparo síncrono na impressora com fallback A4 Paisagem em PDF
  const handlePrint = () => {
    const el = document.getElementById("certificado-print-container");
    if (!el) {
      toast.error("Certificado não encontrado para impressão.");
      return;
    }

    const titleCandidate =
      docType === "casamento" && spouseName.trim()
        ? `${candidateName} & ${spouseName}`
        : candidateName || "Certificado";

    void recordCertificateHistory("print");
    printDocument({
      targetElementId: "certificado-print-container",
      title: `${customTitle} - ${titleCandidate}`,
      orientation: "landscape",
    });
  };

  // Download PDF A4 Paisagem (297 x 210 mm)
  const handleDownloadPdf = async () => {
    const toastId = toast.loading("Gerando PDF oficial em A4 Paisagem (297 × 210 mm)...");
    try {
      const el = document.getElementById("certificado-print-container");
      if (!el) {
        toast.error("Certificado não encontrado.", { id: toastId });
        return;
      }
      const dataUrl = await captureCertificatePng(el, 3);

      const pdf = new jsPDF({
        orientation: "landscape",
        unit: "mm",
        format: "a4",
      });

      pdf.addImage(dataUrl, "PNG", 0, 0, 297, 210, undefined, "FAST");
      pdf.save(`CERTIFICADO_${docType.toUpperCase()}_${effectiveFilenameCandidate.replace(/\s+/g, "_")}.pdf`);
      void recordCertificateHistory("pdf");
      toast.success("Certificado baixado em PDF A4 Paisagem com sucesso!", { id: toastId });
    } catch (e) {
      console.error("Erro ao gerar PDF:", e);
      toast.error("Erro ao gerar PDF do certificado.", { id: toastId });
    }
  };

  // Save PNG
  const handleSavePng = async () => {
    const toastId = toast.loading("Gerando imagem HD (300 DPI)...");
    try {
      const el = document.getElementById("certificado-print-container");
      if (!el) {
        toast.error("Elemento não encontrado.", { id: toastId });
        return;
      }
      const dataUrl = await captureCertificatePng(el, 3);
      const a = document.createElement("a");
      a.download = `${docType.toUpperCase()}_${effectiveFilenameCandidate.replace(/\s+/g, '_')}.png`;
      a.href = dataUrl;
      a.click();
      void recordCertificateHistory("png");
      toast.success("Imagem gerada e baixada com sucesso!", { id: toastId });
    } catch (e) {
      toast.error("Erro ao gerar imagem.", { id: toastId });
    }
  };

  const formatDateBR = (isoDateStr: string) => {
    if (!isoDateStr) return new Date().toLocaleDateString("pt-BR");
    try {
      const iso = normalizeToIsoDate(isoDateStr);
      if (iso) {
        const [y, m, d] = iso.split("-");
        const dateObj = new Date(Number(y), Number(m) - 1, Number(d));
        if (!isNaN(dateObj.getTime())) {
          return dateObj.toLocaleDateString("pt-BR", { day: "numeric", month: "long", year: "numeric" });
        }
      }
      return isoDateStr;
    } catch {
      return isoDateStr;
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-[98vw] lg:max-w-7xl w-[98vw] max-h-[96vh] flex flex-col p-3 sm:p-5 overflow-hidden bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-800">
        {/* Header Superior Solene */}
        <DialogHeader className="border-b pb-2.5 shrink-0 flex flex-row items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="p-2.5 rounded-2xl bg-gradient-to-br from-amber-500 via-amber-600 to-amber-800 text-white shadow-md">
              <Award className="w-6 h-6" />
            </div>
            <div>
              <DialogTitle className="text-base sm:text-lg font-black text-slate-900 dark:text-slate-100 tracking-tight flex items-center gap-2">
                Emissão de Certificados Eclesiásticos Solenes
                <Badge variant="outline" className="text-[10px] bg-amber-100 text-amber-900 border-amber-300 font-bold uppercase">
                  A4 Paisagem • Alta Resolução
                </Badge>
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground">
                Batismo, Apresentação, Membrasia, Consagração, Casamento e Curso com emissão em lote, favoritos e histórico de 2ª via.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        {/* Conteúdo Principal Dividido em 2 Colunas: Painel de Abas + Visualizador A4 */}
        <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-4 py-2 overflow-y-auto min-h-0">
          
          {/* PAINEL ESQUERDO COM ABAS DE EDICÃO (5 colunas) */}
          <div className="lg:col-span-5 flex flex-col space-y-3 pr-1 overflow-y-auto max-h-[78vh]">
            
            {/* Seleção do Tipo de Certificado (6 Modelos Solenes) */}
            <div className="bg-white dark:bg-slate-800/80 p-2.5 rounded-xl border shadow-2xs space-y-2">
              <div className="flex items-center justify-between gap-2">
                <Label className="text-[11px] font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                  <Award className="w-3.5 h-3.5 text-amber-600" />
                  Modelo de Certificado Solene:
                </Label>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="text-[10px] font-bold text-amber-700 dark:text-amber-300 hover:underline flex items-center gap-1"
                  title={`Fazer upload de imagem de fundo para ${DOC_TYPE_LABELS[docType]}`}
                >
                  <Upload className="w-3 h-3" />
                  Fundo p/ {DOC_TYPE_LABELS[docType].split(" ")[0]}
                </button>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {[
                  { id: "batismo", label: "Batismo", icon: Droplet },
                  { id: "apresentacao", label: "Apresentação", icon: Baby },
                  { id: "membrasia", label: "Membrasia", icon: Award },
                  { id: "consagracao", label: "Consagração", icon: Shield },
                  { id: "casamento", label: "Casamento", icon: Heart },
                  { id: "curso", label: "Curso / Disc.", icon: GraduationCap },
                ].map((item) => {
                  const hasModelBg = Boolean(
                    savedBgModels.some(
                      (m) => m.defaultForModels?.includes(item.id as DocType) || m.assignedModels?.includes(item.id as DocType)
                    ) || customBgByType[item.id as DocType]?.url
                  );
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleDocTypeChange(item.id as DocType)}
                      className={`py-1.5 px-2 rounded-lg border text-left transition-all flex items-center justify-between gap-1 text-[11px] font-bold ${
                        docType === item.id
                          ? "bg-amber-500/15 border-amber-500 ring-2 ring-amber-500 text-amber-950 dark:text-amber-200"
                          : "bg-background hover:bg-muted text-muted-foreground border-slate-200 dark:border-slate-700"
                      }`}
                    >
                      <span className="flex items-center gap-1.5 min-w-0">
                        <item.icon className="w-3.5 h-3.5 shrink-0 text-amber-600" />
                        <span className="truncate">{item.label}</span>
                      </span>
                      {hasModelBg && (
                        <span title="Imagem personalizada vinculada a este modelo" className="shrink-0 flex items-center">
                          <ImageIcon className="w-2.5 h-2.5 text-emerald-600" />
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Input global para permitir adicionar 1 ou vários fundos de qualquer aba */}
            <input
              type="file"
              ref={fileInputRef}
              accept="image/*"
              multiple
              onChange={handleImageUpload}
              className="hidden"
            />

            {/* ABAS ORGANIZADAS DE EDICÃO COMPLETA */}
            <Tabs value={activeLeftTab} onValueChange={setActiveLeftTab} className="w-full">
              <TabsList className="grid grid-cols-5 h-9 bg-slate-200/80 dark:bg-slate-800 p-1 rounded-xl">
                <TabsTrigger value="conteudo" className="text-[10.5px] font-bold flex items-center gap-1 px-1">
                  <Feather className="w-3 h-3 shrink-0" /> <span className="truncate">Dados</span>
                </TabsTrigger>
                <TabsTrigger value="tipografia" className="text-[10.5px] font-bold flex items-center gap-1 px-1">
                  <Type className="w-3 h-3 shrink-0" /> <span className="truncate">Fontes</span>
                </TabsTrigger>
                <TabsTrigger value="estilo" className="text-[10.5px] font-bold flex items-center gap-1 px-1">
                  <Palette className="w-3 h-3 shrink-0" /> <span className="truncate">Fundos</span>
                </TabsTrigger>
                <TabsTrigger value="lote" className="text-[10.5px] font-bold flex items-center gap-1 px-1">
                  <Users className="w-3 h-3 shrink-0" /> <span className="truncate">Lote</span>
                </TabsTrigger>
                <TabsTrigger value="historico" className="text-[10.5px] font-bold flex items-center gap-1 px-1">
                  <History className="w-3 h-3 shrink-0" /> <span className="truncate">Histórico</span>
                </TabsTrigger>
              </TabsList>

              {/* TAB 1: CONTEÚDO E TEXTOS */}
              <TabsContent value="conteudo" className="space-y-3 pt-2">
                {/* Escolha entre Selecionar Membro Cadastrado ou Digitação Livre (Anexo 3) */}
                <div className="bg-white dark:bg-slate-800/80 p-3 rounded-xl border shadow-2xs space-y-2">
                  <div className="flex items-center justify-between">
                    <Label className="text-[11px] font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1">
                      <User className="w-3.5 h-3.5 text-amber-600" />
                      Preenchimento dos Dados:
                    </Label>
                    <div className="flex items-center gap-1 bg-muted p-0.5 rounded-lg border text-[10px]">
                      <button
                        type="button"
                        onClick={() => setInputMode("member")}
                        className={`px-2 py-0.5 rounded-md font-bold transition-all ${
                          inputMode === "member" ? "bg-amber-600 text-white shadow-xs" : "text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        Rol de Membros
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setInputMode("custom");
                          setSelectedMemberId("none");
                        }}
                        className={`px-2 py-0.5 rounded-md font-bold transition-all ${
                          inputMode === "custom" ? "bg-amber-600 text-white shadow-xs" : "text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        Digitação Livre
                      </button>
                    </div>
                  </div>

                  {inputMode === "member" ? (
                    <div className="space-y-1">
                      <Label className="text-[10px] text-muted-foreground font-semibold">Selecione o membro do rol:</Label>
                      <Select value={selectedMemberId} onValueChange={handleSelectMember}>
                        <SelectTrigger className="h-8 text-xs bg-background font-semibold">
                          <SelectValue placeholder="Selecione um membro..." />
                        </SelectTrigger>
                        <SelectContent className="max-h-56">
                          <SelectItem value="none">-- Selecionar Membro do Rol --</SelectItem>
                          {members.map(m => (
                            <SelectItem key={m.id} value={m.id}>
                              {m.name} {m.role ? `(${m.role})` : ""}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <p className="text-[9.5px] text-muted-foreground">
                        Puxa automaticamente os dados cadastrados para o certificado.
                      </p>
                    </div>
                  ) : (
                    <div className="p-2 rounded-lg bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800 text-[10.5px] text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 shrink-0 text-amber-600" />
                      <span>Modo Digitação Livre ativado: preencha ou ajuste livremente os dados abaixo.</span>
                    </div>
                  )}
                </div>

                {/* Campos do Cabeçalho e Título Editáveis */}
                <div className="bg-white dark:bg-slate-800/80 p-3 rounded-xl border shadow-2xs space-y-2.5">
                  <div className="flex items-center justify-between border-b pb-1">
                    <Label className="text-[11px] font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1">
                      <Sliders className="w-3.5 h-3.5 text-amber-600" />
                      Títulos, Cabeçalho &amp; Posição:
                    </Label>
                    {(logoOffsetX !== 0 || logoOffsetY !== 0 || headerTextOffsetX !== 0 || headerTextOffsetY !== 0 || titleOffsetY !== 0 || bodyOffsetY !== 0 || signaturesOffsetY !== 0) && (
                      <button
                        type="button"
                        onClick={resetAllPositions}
                        className="text-[9.5px] font-bold text-amber-700 hover:underline flex items-center gap-0.5"
                      >
                        <RotateCcw className="w-2.5 h-2.5" /> Zerar posições
                      </button>
                    )}
                  </div>

                  {/* Posição da Logo no Cabeçalho */}
                  <div className="space-y-1.5">
                    <Label className="text-[10px] text-muted-foreground font-semibold">Posição da Logo e Textos:</Label>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-1">
                      {[
                        { id: "center", label: "Logo Acima", icon: AlignCenter },
                        { id: "left_logo", label: "Logo Esquerda", icon: AlignLeft },
                        { id: "right_logo", label: "Logo Direita", icon: AlignRight },
                        { id: "bottom_logo", label: "Logo Abaixo", icon: ArrowDown },
                      ].map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            setHeaderLayout(opt.id as any);
                            if (opt.id === "left_logo") setHeaderTextAlign("left");
                            else if (opt.id === "right_logo") setHeaderTextAlign("right");
                            else setHeaderTextAlign("center");
                          }}
                          className={`py-1 px-1.5 rounded text-[10px] font-bold border transition-all flex items-center justify-center gap-1 ${
                            headerLayout === opt.id
                              ? "bg-amber-600 text-white border-amber-700 shadow-2xs"
                              : "bg-background hover:bg-muted text-slate-700 dark:text-slate-300"
                          }`}
                        >
                          <opt.icon className="w-3 h-3 shrink-0" />
                          <span className="truncate">{opt.label}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Ajuste Fino da Logo (Alinhamento + Tamanho + Pra cima / Pra baixo + Esquerda / Direita) */}
                  <div className="rounded-lg border bg-amber-50/40 dark:bg-slate-900/60 p-2 space-y-2">
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[10px] font-bold text-slate-800 dark:text-slate-200">
                        Ajustar Posição e Tamanho da Logo:
                      </span>
                      {(headerLayout === "center" || headerLayout === "bottom_logo") && (
                        <div className="inline-flex items-center gap-0.5 bg-white dark:bg-slate-800 p-0.5 rounded border">
                          {(["left", "center", "right"] as const).map((al) => (
                            <button
                              key={al}
                              type="button"
                              onClick={() => setLogoAlign(al)}
                              title={`Alinhar logo à ${al === "left" ? "esquerda" : al === "right" ? "direita" : "centro"}`}
                              className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${
                                logoAlign === al ? "bg-amber-600 text-white" : "text-slate-600 dark:text-slate-300 hover:bg-muted"
                              }`}
                            >
                              {al === "left" ? "Esq" : al === "center" ? "Centro" : "Dir"}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Tamanho da Logo */}
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[9.5px] font-semibold text-muted-foreground">
                        <span>Tamanho da Logo: {headerLogoSize}px</span>
                        <div className="flex items-center gap-0.5">
                          <button type="button" onClick={() => setHeaderLogoSize(v => Math.max(24, v - 4))} className="px-1.5 py-0.5 rounded border bg-white dark:bg-slate-800 hover:bg-muted font-bold" title="Diminuir logo">-</button>
                          <button type="button" onClick={() => setHeaderLogoSize(v => Math.min(220, v + 4))} className="px-1.5 py-0.5 rounded border bg-white dark:bg-slate-800 hover:bg-muted font-bold" title="Aumentar logo">+</button>
                          {headerLogoSize !== 60 && <button type="button" onClick={() => setHeaderLogoSize(60)} className="px-1 text-[9px] font-bold text-amber-700" title="Restaurar tamanho padrão (60px)">Padrão</button>}
                        </div>
                      </div>
                      <input
                        type="range"
                        min="24"
                        max="220"
                        step="2"
                        value={headerLogoSize}
                        onChange={(e) => setHeaderLogoSize(Number(e.target.value))}
                        className="w-full accent-amber-600 h-1.5 bg-slate-200 rounded-lg cursor-pointer"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[9.5px] font-semibold text-muted-foreground">
                          <span>Vertical (↑ ↓): {logoOffsetY > 0 ? `+${logoOffsetY}` : logoOffsetY}px</span>
                          <div className="flex items-center gap-0.5">
                            <button type="button" onClick={() => setLogoOffsetY(v => Math.max(-80, v - 4))} className="px-1 py-0.5 rounded border bg-white dark:bg-slate-800 hover:bg-muted" title="Subir logo"><ArrowUp className="w-2.5 h-2.5" /></button>
                            <button type="button" onClick={() => setLogoOffsetY(v => Math.min(180, v + 4))} className="px-1 py-0.5 rounded border bg-white dark:bg-slate-800 hover:bg-muted" title="Descer logo"><ArrowDown className="w-2.5 h-2.5" /></button>
                            {logoOffsetY !== 0 && <button type="button" onClick={() => setLogoOffsetY(0)} className="px-1 text-[9px] font-bold text-amber-700">0</button>}
                          </div>
                        </div>
                        <input
                          type="range"
                          min="-80"
                          max="180"
                          step="2"
                          value={logoOffsetY}
                          onChange={(e) => setLogoOffsetY(Number(e.target.value))}
                          className="w-full accent-amber-600 h-1.5 bg-slate-200 rounded-lg cursor-pointer"
                        />
                      </div>

                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[9.5px] font-semibold text-muted-foreground">
                          <span>Horizontal (← →): {logoOffsetX > 0 ? `+${logoOffsetX}` : logoOffsetX}px</span>
                          <div className="flex items-center gap-0.5">
                            <button type="button" onClick={() => setLogoOffsetX(v => Math.max(-320, v - 8))} className="px-1 py-0.5 rounded border bg-white dark:bg-slate-800 hover:bg-muted" title="Mover para esquerda"><ArrowLeft className="w-2.5 h-2.5" /></button>
                            <button type="button" onClick={() => setLogoOffsetX(v => Math.min(320, v + 8))} className="px-1 py-0.5 rounded border bg-white dark:bg-slate-800 hover:bg-muted" title="Mover para direita"><ArrowRight className="w-2.5 h-2.5" /></button>
                            {logoOffsetX !== 0 && <button type="button" onClick={() => setLogoOffsetX(0)} className="px-1 text-[9px] font-bold text-amber-700">0</button>}
                          </div>
                        </div>
                        <input
                          type="range"
                          min="-320"
                          max="320"
                          step="4"
                          value={logoOffsetX}
                          onChange={(e) => setLogoOffsetX(Number(e.target.value))}
                          className="w-full accent-amber-600 h-1.5 bg-slate-200 rounded-lg cursor-pointer"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Ajuste Fino dos Textos abaixo da Logo (Alinhamento + Pra cima / Pra baixo + Esquerda / Direita) */}
                  <div className="rounded-lg border bg-slate-50 dark:bg-slate-900/60 p-2 space-y-2">
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[10px] font-bold text-slate-800 dark:text-slate-200">
                        Textos do Cabeçalho (CNPJ, Igreja, End.):
                      </span>
                      <div className="flex items-center gap-1">
                        {renderFmtButtons(fmtHeader, setFmtHeader)}
                        <div className="inline-flex items-center gap-0.5 bg-white dark:bg-slate-800 p-0.5 rounded border">
                          {(["left", "center", "right"] as const).map((al) => (
                            <button
                              key={al}
                              type="button"
                              onClick={() => setHeaderTextAlign(al)}
                              title={`Alinhar textos à ${al === "left" ? "esquerda" : al === "right" ? "direita" : "centro"}`}
                              className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${
                                headerTextAlign === al ? "bg-amber-600 text-white" : "text-slate-600 dark:text-slate-300 hover:bg-muted"
                              }`}
                            >
                              {al === "left" ? "Esq" : al === "center" ? "Centro" : "Dir"}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[9.5px] font-semibold text-muted-foreground">
                          <span>Vertical (↑ ↓): {headerTextOffsetY > 0 ? `+${headerTextOffsetY}` : headerTextOffsetY}px</span>
                          <div className="flex items-center gap-0.5">
                            <button type="button" onClick={() => setHeaderTextOffsetY(v => Math.max(-80, v - 4))} className="px-1 py-0.5 rounded border bg-white dark:bg-slate-800 hover:bg-muted" title="Subir textos"><ArrowUp className="w-2.5 h-2.5" /></button>
                            <button type="button" onClick={() => setHeaderTextOffsetY(v => Math.min(180, v + 4))} className="px-1 py-0.5 rounded border bg-white dark:bg-slate-800 hover:bg-muted" title="Descer textos"><ArrowDown className="w-2.5 h-2.5" /></button>
                            {headerTextOffsetY !== 0 && <button type="button" onClick={() => setHeaderTextOffsetY(0)} className="px-1 text-[9px] font-bold text-amber-700">0</button>}
                          </div>
                        </div>
                        <input
                          type="range"
                          min="-80"
                          max="180"
                          step="2"
                          value={headerTextOffsetY}
                          onChange={(e) => setHeaderTextOffsetY(Number(e.target.value))}
                          className="w-full accent-amber-600 h-1.5 bg-slate-200 rounded-lg cursor-pointer"
                        />
                      </div>

                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[9.5px] font-semibold text-muted-foreground">
                          <span>Horizontal (← →): {headerTextOffsetX > 0 ? `+${headerTextOffsetX}` : headerTextOffsetX}px</span>
                          <div className="flex items-center gap-0.5">
                            <button type="button" onClick={() => setHeaderTextOffsetX(v => Math.max(-320, v - 8))} className="px-1 py-0.5 rounded border bg-white dark:bg-slate-800 hover:bg-muted" title="Mover para esquerda"><ArrowLeft className="w-2.5 h-2.5" /></button>
                            <button type="button" onClick={() => setHeaderTextOffsetX(v => Math.min(320, v + 8))} className="px-1 py-0.5 rounded border bg-white dark:bg-slate-800 hover:bg-muted" title="Mover para direita"><ArrowRight className="w-2.5 h-2.5" /></button>
                            {headerTextOffsetX !== 0 && <button type="button" onClick={() => setHeaderTextOffsetX(0)} className="px-1 text-[9px] font-bold text-amber-700">0</button>}
                          </div>
                        </div>
                        <input
                          type="range"
                          min="-320"
                          max="320"
                          step="4"
                          value={headerTextOffsetX}
                          onChange={(e) => setHeaderTextOffsetX(Number(e.target.value))}
                          className="w-full accent-amber-600 h-1.5 bg-slate-200 rounded-lg cursor-pointer"
                        />
                      </div>
                    </div>

                    {/* Ajuste Vertical Rápido de Título, Corpo e Assinaturas */}
                    <div className="grid grid-cols-3 gap-1.5 pt-1 border-t border-slate-200/80 dark:border-slate-700/60">
                      <div className="space-y-0.5">
                        <span className="text-[9px] font-semibold text-muted-foreground block">Título (↑↓): {titleOffsetY}px</span>
                        <div className="flex items-center gap-0.5">
                          <button type="button" onClick={() => setTitleOffsetY(v => Math.max(-60, v - 4))} className="flex-1 py-0.5 rounded border bg-white dark:bg-slate-800 hover:bg-muted flex justify-center"><ArrowUp className="w-2.5 h-2.5" /></button>
                          <button type="button" onClick={() => setTitleOffsetY(v => Math.min(140, v + 4))} className="flex-1 py-0.5 rounded border bg-white dark:bg-slate-800 hover:bg-muted flex justify-center"><ArrowDown className="w-2.5 h-2.5" /></button>
                        </div>
                      </div>
                      <div className="space-y-0.5">
                        <span className="text-[9px] font-semibold text-muted-foreground block">Corpo (↑↓): {bodyOffsetY}px</span>
                        <div className="flex items-center gap-0.5">
                          <button type="button" onClick={() => setBodyOffsetY(v => Math.max(-80, v - 4))} className="flex-1 py-0.5 rounded border bg-white dark:bg-slate-800 hover:bg-muted flex justify-center"><ArrowUp className="w-2.5 h-2.5" /></button>
                          <button type="button" onClick={() => setBodyOffsetY(v => Math.min(120, v + 4))} className="flex-1 py-0.5 rounded border bg-white dark:bg-slate-800 hover:bg-muted flex justify-center"><ArrowDown className="w-2.5 h-2.5" /></button>
                        </div>
                      </div>
                      <div className="space-y-0.5">
                        <span className="text-[9px] font-semibold text-muted-foreground block">Assin. (↑↓): {signaturesOffsetY}px</span>
                        <div className="flex items-center gap-0.5">
                          <button type="button" onClick={() => setSignaturesOffsetY(v => Math.max(-80, v - 4))} className="flex-1 py-0.5 rounded border bg-white dark:bg-slate-800 hover:bg-muted flex justify-center"><ArrowUp className="w-2.5 h-2.5" /></button>
                          <button type="button" onClick={() => setSignaturesOffsetY(v => Math.min(60, v + 4))} className="flex-1 py-0.5 rounded border bg-white dark:bg-slate-800 hover:bg-muted flex justify-center"><ArrowDown className="w-2.5 h-2.5" /></button>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-1">
                      <span className="text-[9.5px] font-semibold text-muted-foreground">Exibir linha divisória abaixo do cabeçalho</span>
                      <Switch checked={showHeaderDivider} onCheckedChange={setShowHeaderDivider} className="scale-75" />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <Label className="text-[10px] text-muted-foreground font-semibold">Nome da Igreja (Cabeçalho):</Label>
                    <Input
                      value={churchHeaderName}
                      onChange={(e) => setChurchHeaderName(e.target.value)}
                      className="h-7 text-xs font-semibold"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label className="text-[10px] text-muted-foreground font-semibold">Congregação / Ministério:</Label>
                    <Input
                      value={churchHeaderBranch}
                      onChange={(e) => setChurchHeaderBranch(e.target.value)}
                      className="h-7 text-xs font-semibold"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <Label className="text-[10px] text-muted-foreground font-semibold">Endereço:</Label>
                      <Input
                        value={churchAddress}
                        onChange={(e) => setChurchAddress(e.target.value)}
                        placeholder="Rua / Av., Nº"
                        className="h-7 text-xs"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[10px] text-muted-foreground font-semibold">Bairro:</Label>
                      <Input
                        value={churchBairro}
                        onChange={(e) => setChurchBairro(e.target.value)}
                        placeholder="Bairro"
                        className="h-7 text-xs"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <Label className="text-[10px] text-muted-foreground font-semibold">Cidade / UF:</Label>
                      <Input
                        value={churchCity}
                        onChange={(e) => setChurchCity(e.target.value)}
                        placeholder="Cidade - UF"
                        className="h-7 text-xs"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[10px] text-muted-foreground font-semibold">CNPJ:</Label>
                      <Input
                        value={churchCnpj}
                        onChange={(e) => setChurchCnpj(e.target.value)}
                        placeholder="00.000.000/0001-00"
                        className="h-7 text-xs font-mono"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-1">
                      <Label className="text-[10px] text-muted-foreground font-semibold">Título Principal do Certificado:</Label>
                      {renderFmtButtons(fmtTitle, setFmtTitle)}
                    </div>
                    <Input
                      value={customTitle}
                      onChange={(e) => setCustomTitle(e.target.value)}
                      className="h-8 text-xs font-black text-amber-900 dark:text-amber-200"
                    />
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-1">
                      <Label className="text-[10px] text-muted-foreground font-semibold">Frase de Introdução / Concessão:</Label>
                      {renderFmtButtons(fmtIntro, setFmtIntro)}
                    </div>
                    <Input
                      value={introPhrase}
                      onChange={(e) => setIntroPhrase(e.target.value)}
                      className="h-7 text-xs italic"
                    />
                  </div>
                </div>

                {/* Dados Principais do Candidato / Criança / Casal / Obreiro / Aluno */}
                <div className="bg-white dark:bg-slate-800/80 p-3 rounded-xl border shadow-2xs space-y-2">
                  <Label className="text-[11px] font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1 border-b pb-1">
                    <User className="w-3.5 h-3.5 text-amber-600" />
                    {docType === "casamento"
                      ? "Dados do Casal (Edição Livre):"
                      : docType === "consagracao"
                      ? "Dados do Consagrando(a) (Edição Livre):"
                      : docType === "curso"
                      ? "Dados do Aluno(a) & Curso (Edição Livre):"
                      : "Dados do Candidato / Criança (Edição Livre):"}
                  </Label>

                  {docType === "casamento" ? (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <Label className="text-[10px] text-muted-foreground font-semibold">Nomes do Casal:</Label>
                        {renderFmtButtons(fmtName, setFmtName)}
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <div className="space-y-1">
                          <Label className="text-[10px] text-muted-foreground font-semibold">1º Cônjuge / Noivo(a):</Label>
                          <Input
                            value={candidateName}
                            onChange={(e) => setCandidateName(e.target.value)}
                            placeholder="Nome do(a) 1º cônjuge"
                            className="h-8 text-xs font-bold"
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-[10px] text-muted-foreground font-semibold">2º Cônjuge / Noiva(o):</Label>
                          <Input
                            value={spouseName}
                            onChange={(e) => setSpouseName(e.target.value)}
                            placeholder="Nome do(a) 2º cônjuge"
                            className="h-8 text-xs font-bold"
                          />
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-1">
                        <Label className="text-[10px] text-muted-foreground font-semibold">
                          {docType === "curso" ? "Nome Completo do Aluno(a):" : "Nome Completo do Candidato(a):"}
                        </Label>
                        {renderFmtButtons(fmtName, setFmtName)}
                      </div>
                      <Input
                        value={candidateName}
                        onChange={(e) => setCandidateName(e.target.value)}
                        placeholder="Digite o nome completo da pessoa"
                        className="h-8 text-xs font-bold"
                      />
                    </div>
                  )}

                  {docType === "consagracao" ? (
                    <div className="space-y-1.5">
                      <Label className="text-[10px] text-muted-foreground font-semibold">Função / Cargo da Consagração:</Label>
                      <Input
                        value={candidateRole}
                        onChange={(e) => setCandidateRole(e.target.value)}
                        className="h-7 text-xs font-semibold"
                        placeholder="Ex.: Diácono, Presbítero, Evangelista..."
                      />
                      <div className="flex flex-wrap gap-1">
                        {["Diácono", "Diaconisa", "Presbítero", "Evangelista", "Missionária", "Obreiro(a)"].map((roleOpt) => (
                          <button
                            key={roleOpt}
                            type="button"
                            onClick={() => setCandidateRole(roleOpt)}
                            className={`px-2 py-0.5 rounded text-[9.5px] font-bold border transition-all ${
                              candidateRole === roleOpt
                                ? "bg-amber-600 text-white border-amber-700"
                                : "bg-background hover:bg-muted text-slate-700 dark:text-slate-300"
                            }`}
                          >
                            {roleOpt}
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-1">
                      <Label className="text-[10px] text-muted-foreground font-semibold">Cargo ou Condição (Opcional — deixe vazio para exibir só o nome):</Label>
                      <Input
                        value={candidateRole}
                        onChange={(e) => setCandidateRole(e.target.value)}
                        className="h-7 text-xs"
                        placeholder="Deixe vazio para exibir somente o nome"
                      />
                    </div>
                  )}

                  {docType === "curso" && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <div className="space-y-1 sm:col-span-2">
                        <Label className="text-[10px] text-muted-foreground font-semibold">Nome do Curso / Discipulado:</Label>
                        <Input
                          value={courseName}
                          onChange={(e) => setCourseName(e.target.value)}
                          placeholder="Ex.: Discipulado & Doutrina Bíblica"
                          className="h-7 text-xs font-semibold"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-[10px] text-muted-foreground font-semibold">Carga Horária:</Label>
                        <Input
                          value={courseHours}
                          onChange={(e) => setCourseHours(e.target.value)}
                          placeholder="Ex.: 40 horas"
                          className="h-7 text-xs"
                        />
                      </div>
                    </div>
                  )}

                  {/* Filiação (Pais) - Exclusivo para Apresentação de Criança */}
                  {docType === "apresentacao" && (
                    <div className="grid grid-cols-2 gap-2">
                      <div className="space-y-1">
                        <Label className="text-[10px] text-muted-foreground font-semibold">Nome do Pai:</Label>
                        <Input
                          value={fatherName}
                          onChange={(e) => setFatherName(e.target.value)}
                          placeholder="Nome do Pai"
                          className="h-7 text-xs"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-[10px] text-muted-foreground font-semibold">Nome da Mãe:</Label>
                        <Input
                          value={motherName}
                          onChange={(e) => setMotherName(e.target.value)}
                          placeholder="Nome da Mãe"
                          className="h-7 text-xs"
                        />
                      </div>
                    </div>
                  )}

                  {/* Datas conforme Tipo de Certificado */}
                  <div className={`grid gap-2 ${docType === "apresentacao" ? "grid-cols-2" : "grid-cols-1"}`}>
                    <div className="space-y-1">
                      <Label className="text-[10px] text-muted-foreground font-semibold">
                        {docType === "batismo"
                          ? "Data do Batismo:"
                          : docType === "apresentacao"
                          ? "Data da Apresentação:"
                          : docType === "consagracao"
                          ? "Data da Consagração:"
                          : docType === "casamento"
                          ? "Data do Casamento / Bênção:"
                          : docType === "curso"
                          ? "Data de Conclusão:"
                          : "Data de Ingresso / Emissão:"}
                      </Label>
                      <Input
                        type="date"
                        value={eventDate}
                        onChange={(e) => setEventDate(e.target.value)}
                        className="h-7 text-xs font-mono"
                      />
                    </div>
                    {docType === "apresentacao" && (
                      <div className="space-y-1">
                        <Label className="text-[10px] text-muted-foreground font-semibold">
                          Data de Nascimento (Obrigatória no texto):
                        </Label>
                        <Input
                          type="date"
                          value={candidateBirthDate}
                          onChange={(e) => setCandidateBirthDate(e.target.value)}
                          className="h-7 text-xs font-mono"
                        />
                      </div>
                    )}
                  </div>

                  <div className="space-y-1">
                    <Label className="text-[10px] text-muted-foreground font-semibold">Pastor Oficiante / Celebrante:</Label>
                    <Input
                      value={celebrantPastor}
                      onChange={(e) => setCelebrantPastor(e.target.value)}
                      placeholder="Deixe em branco p/ ocultar ou informe o celebrante"
                      className="h-7 text-xs"
                    />
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-1">
                      <Label className="text-[10px] text-muted-foreground font-semibold">Versículo Bíblico Destaque:</Label>
                      {renderFmtButtons(fmtVerse, setFmtVerse)}
                    </div>
                    <Input
                      value={customVerse}
                      onChange={(e) => setCustomVerse(e.target.value)}
                      className="h-7 text-xs italic"
                    />
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-1">
                      <Label className="text-[10px] text-muted-foreground font-semibold">Texto do Corpo do Certificado:</Label>
                      <div className="flex items-center gap-1.5">
                        {renderFmtButtons(fmtBody, setFmtBody)}
                        {hasManualBodyEdit && (
                          <button
                            type="button"
                            onClick={() => {
                              setHasManualBodyEdit(false);
                              setCustomText(buildDefaultBodyText(docType, eventDate, candidateBirthDate, candidateRole, courseName, courseHours));
                            }}
                            className="text-[9.5px] font-bold text-amber-700 hover:underline flex items-center gap-0.5"
                          >
                            <RotateCcw className="w-2.5 h-2.5" /> Restaurar c/ datas
                          </button>
                        )}
                      </div>
                    </div>
                    <Textarea
                      value={customText}
                      onChange={(e) => {
                        setHasManualBodyEdit(true);
                        setCustomText(e.target.value);
                      }}
                      rows={3}
                      className="text-xs resize-none leading-relaxed"
                    />
                  </div>
                </div>

                {/* Assinaturas Pastor e Secretário Vindas Direto dos Parâmetros */}
                <div className="bg-white dark:bg-slate-800/80 p-3 rounded-xl border shadow-2xs space-y-2.5">
                  <div className="flex items-center justify-between border-b pb-1 gap-1.5 flex-wrap">
                    <Label className="text-[11px] font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1">
                      <Stamp className="w-3.5 h-3.5 text-amber-600" />
                      Assinantes Oficiais (Parâmetros):
                    </Label>
                    <div className="flex items-center gap-1">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={syncingParams}
                        onClick={() => void fetchChurchParamsFromFirestore(true)}
                        className="h-6 px-2 text-[9.5px] font-bold border-emerald-300 text-emerald-800 bg-emerald-50 hover:bg-emerald-100"
                        title="Buscar novamente nomes e assinaturas salvos nos Parâmetros"
                      >
                        <RefreshCw className={`w-2.5 h-2.5 mr-1 ${syncingParams ? "animate-spin" : ""}`} />
                        Buscar de Parâmetros
                      </Button>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    {/* Pastor */}
                    <div className="space-y-1.5 p-2 rounded-lg bg-slate-50 dark:bg-slate-900 border">
                      <span className="text-[10px] font-bold text-slate-800 dark:text-slate-200 block border-b pb-0.5">
                        1º Assinante (Pastor)
                      </span>
                      <div className="space-y-1">
                        <Label className="text-[9px] text-muted-foreground font-semibold">Origem nos Parâmetros:</Label>
                        <Select value={pastorParamSlot} onValueChange={(v: any) => setPastorParamSlot(v)}>
                          <SelectTrigger className="h-6 text-[10px] font-semibold bg-white dark:bg-slate-800">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="auto">Automático (Parâmetros)</SelectItem>
                            <SelectItem value="titular">Pastor Titular</SelectItem>
                            <SelectItem value="local">Pastor Local</SelectItem>
                            <SelectItem value="presidente">Pastor Presidente</SelectItem>
                            <SelectItem value="vice">Vice-Presidente</SelectItem>
                          </SelectContent>
                        </Select>
                        <Label className="text-[9px] text-muted-foreground font-semibold">Título:</Label>
                        <Input
                          value={pastorTitle}
                          onChange={(e) => setPastorTitle(e.target.value)}
                          className="h-6 text-[11px]"
                        />
                        <Label className="text-[9px] text-muted-foreground font-semibold">Nome:</Label>
                        <Input
                          value={pastorName}
                          onChange={(e) => setPastorName(e.target.value)}
                          className="h-6 text-[11px] font-bold"
                        />
                      </div>

                      {/* Status / Visualização da Assinatura Digital do Pastor */}
                      <div className="pt-1">
                        <Label className="text-[9px] text-muted-foreground font-semibold block mb-1">
                          Assinatura Digital (Parâmetros):
                        </Label>
                        {pastorSignatureUrl ? (
                          <div className="flex items-center gap-1.5 bg-white dark:bg-slate-800 p-1 rounded border">
                            <img src={pastorSignatureUrl} alt="Assinatura Pastor" className="h-6 w-auto object-contain max-w-[80px]" />
                            <span className="text-[9px] text-emerald-600 font-bold">✓ Parâmetros</span>
                          </div>
                        ) : (
                          <div className="text-[9px] text-amber-700 font-medium italic">
                            Nenhuma assinatura cadastrada nos parâmetros.
                          </div>
                        )}
                        <input
                          type="file"
                          ref={pastorSigInputRef}
                          accept="image/*"
                          onChange={handleUploadPastorSig}
                          className="hidden"
                        />
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => pastorSigInputRef.current?.click()}
                          className="h-6 w-full text-[9.5px] mt-1 font-bold text-amber-700 hover:bg-amber-50"
                        >
                          <Upload className="w-2.5 h-2.5 mr-1" /> Trocar Manualmente
                        </Button>
                      </div>
                    </div>

                    {/* Secretário */}
                    <div className="space-y-1.5 p-2 rounded-lg bg-slate-50 dark:bg-slate-900 border">
                      <span className="text-[10px] font-bold text-slate-800 dark:text-slate-200 block border-b pb-0.5">
                        2º Assinante (Secretária)
                      </span>
                      <div className="space-y-1">
                        <Label className="text-[9px] text-muted-foreground font-semibold">Origem nos Parâmetros:</Label>
                        <Select value={secParamSlot} onValueChange={(v: any) => setSecParamSlot(v)}>
                          <SelectTrigger className="h-6 text-[10px] font-semibold bg-white dark:bg-slate-800">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="auto">Automático (Parâmetros)</SelectItem>
                            <SelectItem value="sec1">1º Secretário(a)</SelectItem>
                            <SelectItem value="sec2">2º Secretário(a)</SelectItem>
                            <SelectItem value="local">Pastor Local</SelectItem>
                            <SelectItem value="presidente">Pastor Presidente</SelectItem>
                          </SelectContent>
                        </Select>
                        <Label className="text-[9px] text-muted-foreground font-semibold">Título:</Label>
                        <Input
                          value={secTitle}
                          onChange={(e) => setSecTitle(e.target.value)}
                          className="h-6 text-[11px]"
                        />
                        <Label className="text-[9px] text-muted-foreground font-semibold">Nome:</Label>
                        <Input
                          value={secName}
                          onChange={(e) => setSecName(e.target.value)}
                          className="h-6 text-[11px] font-bold"
                        />
                      </div>

                      {/* Status / Visualização da Assinatura Digital do Secretário */}
                      <div className="pt-1">
                        <Label className="text-[9px] text-muted-foreground font-semibold block mb-1">
                          Assinatura Digital (Parâmetros):
                        </Label>
                        {secSignatureUrl ? (
                          <div className="flex items-center gap-1.5 bg-white dark:bg-slate-800 p-1 rounded border">
                            <img src={secSignatureUrl} alt="Assinatura Secretária" className="h-6 w-auto object-contain max-w-[80px]" />
                            <span className="text-[9px] text-emerald-600 font-bold">✓ Parâmetros</span>
                          </div>
                        ) : (
                          <div className="text-[9px] text-amber-700 font-medium italic">
                            Nenhuma assinatura cadastrada nos parâmetros.
                          </div>
                        )}
                        <input
                          type="file"
                          ref={secSigInputRef}
                          accept="image/*"
                          onChange={handleUploadSecSig}
                          className="hidden"
                        />
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => secSigInputRef.current?.click()}
                          className="h-6 w-full text-[9.5px] mt-1 font-bold text-amber-700 hover:bg-amber-50"
                        >
                          <Upload className="w-2.5 h-2.5 mr-1" /> Trocar Manualmente
                        </Button>
                      </div>
                    </div>
                  </div>
                </div>
              </TabsContent>

              {/* TAB 2: TIPOGRAFIA, TAMANHOS & CORES */}
              <TabsContent value="tipografia" className="space-y-3 pt-2">
                {/* Seleção de Modelo de Fontes */}
                <div className="bg-white dark:bg-slate-800/80 p-3 rounded-xl border shadow-2xs space-y-2.5">
                  <Label className="text-[11px] font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5 border-b pb-1">
                    <Type className="w-3.5 h-3.5 text-amber-600" />
                    Modelo de Fontes Tipográficas:
                  </Label>

                  <div className="space-y-1">
                    <Label className="text-[10px] text-muted-foreground font-semibold">Fonte do Título Principal:</Label>
                    <Select value={fontFamilyTitle} onValueChange={setFontFamilyTitle}>
                      <SelectTrigger className="h-8 text-xs font-semibold">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {FONT_OPTIONS_TITLE.map((f) => (
                          <SelectItem key={f.value} value={f.value} style={{ fontFamily: f.value }}>
                            {f.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1">
                    <Label className="text-[10px] text-muted-foreground font-semibold">Fonte do Nome do Candidato:</Label>
                    <Select value={fontFamilyName} onValueChange={setFontFamilyName}>
                      <SelectTrigger className="h-8 text-xs font-semibold">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {FONT_OPTIONS_NAME.map((f) => (
                          <SelectItem key={f.value} value={f.value} style={{ fontFamily: f.value }}>
                            {f.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1">
                    <Label className="text-[10px] text-muted-foreground font-semibold">Fonte do Corpo do Texto:</Label>
                    <Select value={fontFamilyBody} onValueChange={setFontFamilyBody}>
                      <SelectTrigger className="h-8 text-xs font-semibold">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {FONT_OPTIONS_BODY.map((f) => (
                          <SelectItem key={f.value} value={f.value} style={{ fontFamily: f.value }}>
                            {f.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {/* Formatação: Negrito, Itálico e Sublinhado */}
                <div className="bg-white dark:bg-slate-800/80 p-3 rounded-xl border shadow-2xs space-y-2">
                  <Label className="text-[11px] font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5 border-b pb-1">
                    <Bold className="w-3.5 h-3.5 text-amber-600" />
                    Formatação (Negrito, Itálico e Sublinhado):
                  </Label>
                  <div className="space-y-1.5">
                    {[
                      { label: "Cabeçalho (Igreja / Endereço)", flags: fmtHeader, setter: setFmtHeader },
                      { label: "Título Principal", flags: fmtTitle, setter: setFmtTitle },
                      { label: "Frase de Introdução", flags: fmtIntro, setter: setFmtIntro },
                      { label: "Nome do Candidato / Casal", flags: fmtName, setter: setFmtName },
                      { label: "Corpo do Texto", flags: fmtBody, setter: setFmtBody },
                      { label: "Versículo Bíblico", flags: fmtVerse, setter: setFmtVerse },
                      { label: "Assinaturas e Cargos", flags: fmtSignatures, setter: setFmtSignatures },
                    ].map((row) => (
                      <div key={row.label} className="flex items-center justify-between gap-2 py-0.5">
                        <span className="text-[10.5px] font-semibold text-slate-700 dark:text-slate-300 truncate">
                          {row.label}
                        </span>
                        {renderFmtButtons(row.flags, row.setter)}
                      </div>
                    ))}
                  </div>
                </div>

                {/* Tamanhos de Todas as Informações do Certificado */}
                <div className="bg-white dark:bg-slate-800/80 p-3 rounded-xl border shadow-2xs space-y-2.5">
                  <div className="flex items-center justify-between border-b pb-1.5">
                    <Label className="text-[11px] font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                      <Sliders className="w-3.5 h-3.5 text-amber-600" />
                      Tamanhos das Informações (px):
                    </Label>
                    <div className="flex items-center gap-1">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => adjustAllFontSizes(-1)}
                        className="h-6 px-2 text-[10px] font-bold"
                        title="Diminuir todas as fontes"
                      >
                        A- Tudo
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => adjustAllFontSizes(1)}
                        className="h-6 px-2 text-[10px] font-bold"
                        title="Aumentar todas as fontes"
                      >
                        A+ Tudo
                      </Button>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <div className="space-y-1">
                      <Label className="text-[9px] text-muted-foreground font-semibold">Cabeçalho ({fontSizeHeader}px):</Label>
                      <Input
                        type="number"
                        min={9}
                        max={26}
                        value={fontSizeHeader}
                        onChange={(e) => setFontSizeHeader(Number(e.target.value) || 13)}
                        className="h-7 text-xs text-center"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[9px] text-muted-foreground font-semibold">Título ({fontSizeTitle}px):</Label>
                      <Input
                        type="number"
                        min={16}
                        max={56}
                        value={fontSizeTitle}
                        onChange={(e) => setFontSizeTitle(Number(e.target.value) || 28)}
                        className="h-7 text-xs text-center"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[9px] text-muted-foreground font-semibold">Introdução ({fontSizeIntro}px):</Label>
                      <Input
                        type="number"
                        min={10}
                        max={26}
                        value={fontSizeIntro}
                        onChange={(e) => setFontSizeIntro(Number(e.target.value) || 14)}
                        className="h-7 text-xs text-center"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[9px] text-muted-foreground font-semibold">Nome ({fontSizeName}px):</Label>
                      <Input
                        type="number"
                        min={20}
                        max={72}
                        value={fontSizeName}
                        onChange={(e) => setFontSizeName(Number(e.target.value) || 36)}
                        className="h-7 text-xs text-center"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[9px] text-muted-foreground font-semibold">Corpo ({fontSizeBody}px):</Label>
                      <Input
                        type="number"
                        min={10}
                        max={28}
                        value={fontSizeBody}
                        onChange={(e) => setFontSizeBody(Number(e.target.value) || 15)}
                        className="h-7 text-xs text-center"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[9px] text-muted-foreground font-semibold">Filiação/Vers. ({fontSizeDetails}px):</Label>
                      <Input
                        type="number"
                        min={9}
                        max={22}
                        value={fontSizeDetails}
                        onChange={(e) => setFontSizeDetails(Number(e.target.value) || 12)}
                        className="h-7 text-xs text-center"
                      />
                    </div>
                    <div className="space-y-1 col-span-2 sm:col-span-2">
                      <Label className="text-[9px] text-muted-foreground font-semibold">Assinaturas ({fontSizeSignatures}px):</Label>
                      <Input
                        type="number"
                        min={9}
                        max={20}
                        value={fontSizeSignatures}
                        onChange={(e) => setFontSizeSignatures(Number(e.target.value) || 11)}
                        className="h-7 text-xs text-center"
                      />
                    </div>
                  </div>
                </div>

                {/* Cores das Fontes e Paletas Rápida */}
                <div className="bg-white dark:bg-slate-800/80 p-3 rounded-xl border shadow-2xs space-y-2.5">
                  <Label className="text-[11px] font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5 border-b pb-1">
                    <Brush className="w-3.5 h-3.5 text-amber-600" />
                    Cores das Fontes & Detalhes:
                  </Label>

                  {/* Color Pickers em Linha */}
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <Label className="text-[10px] text-muted-foreground font-semibold">Cor do Título:</Label>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="color"
                          value={safeColorInputHex(colorTitle, "#9A3412")}
                          onChange={(e) => setColorTitle(e.target.value)}
                          className="w-7 h-7 rounded border cursor-pointer p-0.5"
                        />
                        <Input
                          value={colorTitle}
                          onChange={(e) => setColorTitle(e.target.value)}
                          className="h-7 text-xs font-mono uppercase"
                        />
                      </div>
                    </div>

                    <div className="space-y-1">
                      <Label className="text-[10px] text-muted-foreground font-semibold">Cor do Nome:</Label>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="color"
                          value={safeColorInputHex(colorName, "#78350F")}
                          onChange={(e) => setColorName(e.target.value)}
                          className="w-7 h-7 rounded border cursor-pointer p-0.5"
                        />
                        <Input
                          value={colorName}
                          onChange={(e) => setColorName(e.target.value)}
                          className="h-7 text-xs font-mono uppercase"
                        />
                      </div>
                    </div>

                    <div className="space-y-1">
                      <Label className="text-[10px] text-muted-foreground font-semibold">Cor do Corpo:</Label>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="color"
                          value={safeColorInputHex(colorBody, "#1F2937")}
                          onChange={(e) => setColorBody(e.target.value)}
                          className="w-7 h-7 rounded border cursor-pointer p-0.5"
                        />
                        <Input
                          value={colorBody}
                          onChange={(e) => setColorBody(e.target.value)}
                          className="h-7 text-xs font-mono uppercase"
                        />
                      </div>
                    </div>

                    <div className="space-y-1">
                      <Label className="text-[10px] text-muted-foreground font-semibold">Cor das Bordas:</Label>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="color"
                          value={safeColorInputHex(colorAccentBorder, "#D97706")}
                          onChange={(e) => setColorAccentBorder(e.target.value)}
                          className="w-7 h-7 rounded border cursor-pointer p-0.5"
                        />
                        <Input
                          value={colorAccentBorder}
                          onChange={(e) => setColorAccentBorder(e.target.value)}
                          className="h-7 text-xs font-mono uppercase"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Paleta de Cores Pré-definida Eclesiástica */}
                  <div className="pt-1 space-y-1">
                    <Label className="text-[10px] text-muted-foreground font-semibold">Paleta Rápida Eclesiástica:</Label>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {[
                        { name: "Ouro Nobre", title: "#92400E", nameC: "#78350F", border: "#D97706" },
                        { name: "Azul Royal", title: "#1E40AF", nameC: "#1E3A8A", border: "#2563EB" },
                        { name: "Vinho Imperial", title: "#831843", nameC: "#9F1239", border: "#BE185D" },
                        { name: "Esmeralda", title: "#065F46", nameC: "#047857", border: "#059669" },
                        { name: "Preto Solene", title: "#111827", nameC: "#000000", border: "#374151" }
                      ].map((p, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => {
                            setColorTitle(p.title);
                            setColorName(p.nameC);
                            setColorAccentBorder(p.border);
                            toast.success(`Paleta ${p.name} aplicada!`);
                          }}
                          className="px-2 py-1 rounded text-[10px] font-bold border transition-all flex items-center gap-1 bg-white hover:bg-slate-100 dark:bg-slate-800"
                        >
                          <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: p.border }} />
                          {p.name}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Efeitos de Texto */}
                <div className="bg-white dark:bg-slate-800/80 p-3 rounded-xl border shadow-2xs space-y-2">
                  <Label className="text-[11px] font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5 border-b pb-1">
                    <Sparkles className="w-3.5 h-3.5 text-amber-600" />
                    Efeito Visual no Título e Nome:
                  </Label>

                  <div className="grid grid-cols-2 gap-1.5">
                    {[
                      { id: "none", label: "Padrão Liso" },
                      { id: "shadow", label: "Sombra Elegante" },
                      { id: "gold_glow", label: "Brilho Dourado" },
                      { id: "emboss", label: "Relevo (Emboss)" }
                    ].map((eff) => (
                      <button
                        key={eff.id}
                        type="button"
                        onClick={() => setTextEffect(eff.id as any)}
                        className={`py-1.5 px-2 rounded-lg text-xs font-bold border transition-all ${
                          textEffect === eff.id
                            ? "bg-amber-500 text-white border-amber-600 shadow-xs"
                            : "bg-background hover:bg-muted text-slate-700 dark:text-slate-300"
                        }`}
                      >
                        {eff.label}
                      </button>
                    ))}
                  </div>
                </div>
              </TabsContent>

              {/* TAB 3: BANCO DE PANOS DE FUNDO, LOGO, TEXTURAS, BORDAS & SELOS */}
              <TabsContent value="estilo" className="space-y-3 pt-2">
                {/* Banco de Panos de Fundo Organizado por Modelo (Salvo na Nuvem / Firestore) */}
                <div className="bg-white dark:bg-slate-800/80 p-3 rounded-xl border shadow-2xs space-y-2.5">
                  <div className="flex items-center justify-between border-b pb-1 gap-1">
                    <Label className="text-[11px] font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                      <Database className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                      <span className="truncate">Banco de Panos de Fundo</span>
                    </Label>
                    {savedBgModels.some((m) => !m.isCloud) ? (
                      <button
                        type="button"
                        onClick={() => void syncPendingBgModelsToCloud(true)}
                        className="text-[9px] px-2 py-0.5 rounded-full border bg-amber-50 text-amber-800 border-amber-300 font-bold shrink-0 hover:bg-amber-100"
                        title="Clique para enviar os fundos salvos localmente para o banco na nuvem"
                      >
                        Gravado ({savedBgModels.filter((m) => !m.isCloud).length} local) • Sincronizar
                      </button>
                    ) : (
                      <Badge variant="outline" className="text-[9px] bg-emerald-50 text-emerald-800 border-emerald-300 font-bold shrink-0">
                        Salvo no Banco
                      </Badge>
                    )}
                  </div>

                  <div className="space-y-2 rounded-lg bg-slate-50 dark:bg-slate-900/70 p-2.5 border">
                    <div className="space-y-1">
                      <Label className="text-[10px] text-muted-foreground font-semibold">Nome do Pano de Fundo:</Label>
                      <Input
                        value={bgUploadName}
                        onChange={(e) => setBgUploadName(e.target.value)}
                        placeholder={`Ex: Fundo ${DOC_TYPE_LABELS[docType]}`}
                        className="h-7 text-xs bg-white dark:bg-slate-800"
                      />
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-center justify-between">
                        <Label className="text-[10px] text-muted-foreground font-semibold">Vincular aos Modelos:</Label>
                        <button
                          type="button"
                          onClick={() =>
                            setBgTargetModels(
                              bgTargetModels.length === ALL_DOC_TYPES.length ? [docType] : [...ALL_DOC_TYPES]
                            )
                          }
                          className="text-[9.5px] font-bold text-amber-700 hover:underline"
                        >
                          {bgTargetModels.length === ALL_DOC_TYPES.length ? "Só atual" : "Todos"}
                        </button>
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {ALL_DOC_TYPES.map((t) => {
                          const selected = bgTargetModels.includes(t);
                          return (
                            <button
                              key={t}
                              type="button"
                              onClick={() =>
                                setBgTargetModels((prev) =>
                                  prev.includes(t)
                                    ? prev.length > 1
                                      ? prev.filter((x) => x !== t)
                                      : prev
                                    : [...prev, t]
                                )
                              }
                              className={`px-1.5 py-0.5 rounded text-[9.5px] font-bold border transition-colors ${
                                selected
                                  ? "bg-amber-600 text-white border-amber-700"
                                  : "bg-white dark:bg-slate-800 hover:bg-muted text-slate-600 dark:text-slate-300"
                              }`}
                            >
                              {DOC_TYPE_LABELS[t].split(" ")[0]}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-0.5">
                      <span className="text-[10px] font-semibold text-slate-700 dark:text-slate-300">
                        Carregar automaticamente ao abrir o modelo
                      </span>
                      <Switch checked={bgSetAsDefault} onCheckedChange={setBgSetAsDefault} />
                    </div>

                    <div className="space-y-1.5">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={bgSaving}
                        onClick={() => fileInputRef.current?.click()}
                        className="w-full h-8 text-xs font-bold border-dashed border-amber-500 hover:bg-amber-50 dark:hover:bg-slate-800 text-amber-900 dark:text-amber-200 flex items-center justify-center gap-2"
                      >
                        {bgSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-600" /> : <Upload className="w-3.5 h-3.5 text-amber-600" />}
                        {bgSaving ? (bgUploadStatus || "Salvando no banco...") : "Adicionar 1 ou Vários Panos de Fundo"}
                      </Button>
                      <p className="text-[9.5px] text-muted-foreground text-center leading-tight">
                        Você pode selecionar várias imagens de uma vez no seletor de arquivos para montar sua biblioteca.
                      </p>
                    </div>
                  </div>

                  {/* Galeria Organizada do Banco de Fundos */}
                  <div className="space-y-1.5 pt-1">
                    <div className="flex items-center justify-between gap-1">
                      <Label className="text-[10px] text-muted-foreground font-semibold">
                        Acervo Salvo ({savedBgModels.length}):
                      </Label>
                      <div className="flex items-center gap-1 bg-muted p-0.5 rounded-md border text-[9.5px]">
                        <button
                          type="button"
                          onClick={() => setBgGalleryFilter("current")}
                          className={`px-1.5 py-0.5 rounded font-bold ${
                            bgGalleryFilter === "current" ? "bg-amber-600 text-white" : "text-muted-foreground"
                          }`}
                        >
                          Deste Modelo
                        </button>
                        <button
                          type="button"
                          onClick={() => setBgGalleryFilter("all")}
                          className={`px-1.5 py-0.5 rounded font-bold ${
                            bgGalleryFilter === "all" ? "bg-amber-600 text-white" : "text-muted-foreground"
                          }`}
                        >
                          Todos
                        </button>
                      </div>
                    </div>

                    {(() => {
                      const visibleBgs =
                        bgGalleryFilter === "all"
                          ? savedBgModels
                          : savedBgModels.filter(
                              (m) =>
                                !m.assignedModels ||
                                m.assignedModels.length === 0 ||
                                m.assignedModels.includes(docType) ||
                                m.defaultForModels?.includes(docType)
                            );

                      if (visibleBgs.length === 0) {
                        return (
                          <p className="text-[10px] text-muted-foreground text-center py-2.5 border rounded-lg bg-slate-50/70 dark:bg-slate-900/40">
                            Nenhum pano de fundo salvo para {DOC_TYPE_LABELS[docType]}. Envie acima ou alterne para &quot;Todos&quot;.
                          </p>
                        );
                      }

                      return (
                        <div className="grid grid-cols-2 gap-2 max-h-48 overflow-y-auto p-1 border rounded-lg bg-slate-50 dark:bg-slate-900">
                          {visibleBgs.map((model) => {
                            const isDefaultForCurrent = Boolean(model.defaultForModels?.includes(docType));
                            const isActivePreview = bgType === "custom_img" && customBgImageUrl === model.url;
                            return (
                              <div
                                key={model.id}
                                onClick={() => handleSelectBgModel(model)}
                                className={`p-1.5 rounded-lg border cursor-pointer relative group transition-all flex flex-col text-left ${
                                  isActivePreview
                                    ? "bg-amber-500/15 border-amber-500 ring-2 ring-amber-500"
                                    : "bg-white dark:bg-slate-800 hover:border-amber-400"
                                }`}
                              >
                                <img src={model.url} alt={model.name} className="h-12 w-full object-cover rounded border mb-1" />
                                <span className="text-[10px] font-bold truncate w-full">{model.name}</span>
                                <div className="flex items-center justify-between gap-1 mt-1">
                                  <button
                                    type="button"
                                    onClick={(e) => handleSetDefaultBgForCurrentModel(model, e)}
                                    className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[8.5px] font-bold border ${
                                      isDefaultForCurrent
                                        ? "bg-amber-500 text-white border-amber-600"
                                        : "bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 hover:bg-amber-100"
                                    }`}
                                    title={`Usar como padrão automático em ${DOC_TYPE_LABELS[docType]}`}
                                  >
                                    <Star className={`w-2.5 h-2.5 ${isDefaultForCurrent ? "fill-white" : ""}`} />
                                    {isDefaultForCurrent ? "Padrão" : "Fixar"}
                                  </button>
                                  <span className="text-[8.5px] text-muted-foreground truncate">
                                    {(model.assignedModels?.length || 0) > 1
                                      ? `${model.assignedModels?.length} mod.`
                                      : model.assignedModels?.[0]
                                        ? DOC_TYPE_LABELS[model.assignedModels[0]].split(" ")[0]
                                        : "Livre"}
                                  </span>
                                </div>
                                <button
                                  type="button"
                                  onClick={(e) => handleDeleteBgModel(model.id, e)}
                                  className="absolute top-1 right-1 p-1 bg-red-600 text-white rounded-full opacity-0 group-hover:opacity-100 transition-opacity"
                                  title="Excluir pano de fundo"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      );
                    })()}
                  </div>

                  {/* Ajuste de Enquadramento, Tamanho, Opacidade e Coloração da Imagem Carregada */}
                  {bgType === "custom_img" && (
                    <div className="space-y-2.5 pt-2 border-t">
                      <div className="space-y-1">
                        <Label className="text-[10px] text-muted-foreground font-semibold">Ajuste de Enquadramento no Certificado:</Label>
                        <div className="grid grid-cols-3 gap-1">
                          {[
                            { id: "cover", label: "Adaptar 100% (Cobrir)" },
                            { id: "fill", label: "Esticar 100% (Folha Toda)" },
                            { id: "contain", label: "Centralizado (Escala)" }
                          ].map((fit) => (
                            <button
                              key={fit.id}
                              type="button"
                              onClick={() => setBgImageFit(fit.id as any)}
                              className={`py-1 px-1 rounded text-[9.5px] font-bold border leading-tight ${
                                bgImageFit === fit.id ? "bg-amber-600 text-white border-amber-700" : "bg-background hover:bg-muted"
                              }`}
                            >
                              {fit.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div className="space-y-1">
                          <div className="flex justify-between text-[10px] font-semibold text-muted-foreground">
                            <span>{bgImageFit === "contain" ? "Tamanho do Fundo:" : "Área Ocupada:"}</span>
                            <span>{bgImageFit === "contain" ? `${customBgScale}%` : "100% Folha"}</span>
                          </div>
                          <input
                            type="range"
                            min="20"
                            max="160"
                            step="5"
                            disabled={bgImageFit !== "contain"}
                            value={bgImageFit === "contain" ? customBgScale : 100}
                            onChange={(e) => setCustomBgScale(Number(e.target.value))}
                            className="w-full accent-amber-600 h-1.5 bg-slate-200 rounded-lg cursor-pointer disabled:opacity-50"
                          />
                        </div>
                        <div className="space-y-1">
                          <div className="flex justify-between items-center text-[10px] font-semibold text-muted-foreground">
                            <span>Destaque / Opacidade:</span>
                            <div className="flex items-center gap-1.5">
                              {customBgOpacity < 1 && (
                                <button
                                  type="button"
                                  onClick={() => setCustomBgOpacity(1)}
                                  className="text-[9px] font-bold text-amber-700 hover:underline"
                                >
                                  100%
                                </button>
                              )}
                              <span>{Math.round(customBgOpacity * 100)}%</span>
                            </div>
                          </div>
                          <input
                            type="range"
                            min="0.15"
                            max="1"
                            step="0.05"
                            value={customBgOpacity}
                            onChange={(e) => setCustomBgOpacity(parseFloat(e.target.value))}
                            className="w-full accent-amber-600 h-1.5 bg-slate-200 rounded-lg cursor-pointer"
                          />
                        </div>
                      </div>

                      <div className="space-y-1">
                        <Label className="text-[10px] text-muted-foreground font-semibold">Coloração da Imagem / Logo Carregado:</Label>
                        <div className="flex flex-wrap gap-1">
                          {[
                            { id: "original", label: "Original" },
                            { id: "grayscale", label: "P&B" },
                            { id: "sepia", label: "Sépia" },
                            { id: "gold", label: "Dourado" },
                            { id: "blue", label: "Azul" },
                            { id: "wine", label: "Vinho" },
                            { id: "emerald", label: "Esmeralda" },
                            { id: "custom", label: "Personalizada" },
                          ].map((c) => (
                            <button
                              key={c.id}
                              type="button"
                              onClick={() => setCustomBgColorMode(c.id as any)}
                              className={`px-2 py-0.5 rounded text-[9.5px] font-bold border ${
                                customBgColorMode === c.id
                                  ? "bg-amber-600 text-white border-amber-700"
                                  : "bg-background hover:bg-muted text-slate-700 dark:text-slate-300"
                              }`}
                            >
                              {c.label}
                            </button>
                          ))}
                        </div>
                        {customBgColorMode === "custom" && (
                          <div className="flex items-center gap-2 pt-1">
                            <input
                              type="color"
                              value={safeColorInputHex(customBgColorHex, "#92400E")}
                              onChange={(e) => setCustomBgColorHex(e.target.value)}
                              className="w-7 h-7 rounded border cursor-pointer p-0.5"
                            />
                            <Input
                              value={customBgColorHex}
                              onChange={(e) => setCustomBgColorHex(e.target.value)}
                              className="h-7 text-xs font-mono uppercase flex-1"
                            />
                          </div>
                        )}
                      </div>

                      <div className="grid grid-cols-2 gap-1.5">
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          onClick={handleApplyBgToAllModels}
                          className="w-full h-7 text-[10px] font-bold px-2"
                        >
                          <Layers className="w-3 h-3 mr-1 text-amber-600 shrink-0" />
                          <span className="truncate">Aplicar em todos</span>
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => handleSelectTextureBg("pergaminho")}
                          className="w-full h-7 text-[10px] font-bold px-2 text-red-700 hover:bg-red-50"
                        >
                          <Eraser className="w-3 h-3 mr-1 shrink-0" />
                          <span className="truncate">Limpar deste modelo</span>
                        </Button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Controle de Tamanho, Upload, Remoção de Fundo Branco e Coloração do Logo da Igreja */}
                <div className="bg-white dark:bg-slate-800/80 p-3 rounded-xl border shadow-2xs space-y-2.5">
                  <div className="flex items-center justify-between border-b pb-1">
                    <Label className="text-[11px] font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                      <ImageIcon className="w-3.5 h-3.5 text-amber-600" />
                      Logo da Igreja (Cabeçalho & Marca d&apos;Água):
                    </Label>
                    {customHeaderLogoUrl && (
                      <button
                        type="button"
                        onClick={() => setCustomHeaderLogoUrl("")}
                        className="text-[9.5px] font-bold text-red-600 hover:underline"
                      >
                        Usar padrão
                      </button>
                    )}
                  </div>

                  <input
                    type="file"
                    ref={headerLogoInputRef}
                    accept="image/*"
                    onChange={handleHeaderLogoUpload}
                    className="hidden"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => headerLogoInputRef.current?.click()}
                    className="w-full h-8 text-xs font-bold border-dashed border-amber-500 hover:bg-amber-50 dark:hover:bg-slate-800 text-amber-900 dark:text-amber-200"
                  >
                    <Upload className="w-3.5 h-3.5 mr-1.5 text-amber-600" />
                    Fazer Upload de Logo para o Cabeçalho
                  </Button>

                  {/* Remover fundo branco da logo (Anexo 1) */}
                  <div className="rounded-lg border bg-amber-50/50 dark:bg-slate-900/60 p-2 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10.5px] font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                        <Eraser className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                        Remover fundo branco da logo
                      </span>
                      <Switch checked={removeLogoBg} onCheckedChange={setRemoveLogoBg} />
                    </div>
                    {removeLogoBg && (
                      <div className="space-y-1 pt-0.5">
                        <div className="flex justify-between text-[9.5px] font-semibold text-muted-foreground">
                          <span>Sensibilidade de remoção:</span>
                          <span>{logoBgTolerance}</span>
                        </div>
                        <input
                          type="range"
                          min="10"
                          max="65"
                          step="2"
                          value={logoBgTolerance}
                          onChange={(e) => setLogoBgTolerance(Number(e.target.value))}
                          className="w-full accent-amber-600 h-1.5 bg-slate-200 rounded-lg cursor-pointer"
                        />
                      </div>
                    )}
                  </div>

                  <div className="space-y-1">
                    <div className="flex justify-between items-center text-[10px] font-semibold text-muted-foreground">
                      <span>Tamanho do Logo: {headerLogoSize}px</span>
                      <div className="flex items-center gap-0.5">
                        <button type="button" onClick={() => setHeaderLogoSize(v => Math.max(24, v - 4))} className="px-1.5 py-0.5 rounded border bg-white dark:bg-slate-800 hover:bg-muted font-bold" title="Diminuir logo">-</button>
                        <button type="button" onClick={() => setHeaderLogoSize(v => Math.min(220, v + 4))} className="px-1.5 py-0.5 rounded border bg-white dark:bg-slate-800 hover:bg-muted font-bold" title="Aumentar logo">+</button>
                        {headerLogoSize !== 60 && <button type="button" onClick={() => setHeaderLogoSize(60)} className="px-1 text-[9px] font-bold text-amber-700">Padrão</button>}
                      </div>
                    </div>
                    <input
                      type="range"
                      min="24"
                      max="220"
                      step="2"
                      value={headerLogoSize}
                      onChange={(e) => setHeaderLogoSize(Number(e.target.value))}
                      className="w-full accent-amber-600 h-1.5 bg-slate-200 rounded-lg cursor-pointer"
                    />
                  </div>

                  {/* Posição Rápida do Logo e Textos na Aba Fundos */}
                  <div className="rounded-lg border bg-slate-50 dark:bg-slate-900/60 p-2 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold text-slate-800 dark:text-slate-200">
                        Posição da Logo &amp; Textos (↑ ↓):
                      </span>
                      {(logoOffsetY !== 0 || headerTextOffsetY !== 0 || logoOffsetX !== 0) && (
                        <button type="button" onClick={resetAllPositions} className="text-[9px] font-bold text-amber-700 hover:underline">
                          Zerar
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[9px] font-semibold text-muted-foreground">
                          <span>Logo (↑↓): {logoOffsetY}px</span>
                          <div className="flex gap-0.5">
                            <button type="button" onClick={() => setLogoOffsetY(v => Math.max(-80, v - 4))} className="px-1 py-0.5 rounded border bg-white dark:bg-slate-800"><ArrowUp className="w-2.5 h-2.5" /></button>
                            <button type="button" onClick={() => setLogoOffsetY(v => Math.min(180, v + 4))} className="px-1 py-0.5 rounded border bg-white dark:bg-slate-800"><ArrowDown className="w-2.5 h-2.5" /></button>
                          </div>
                        </div>
                        <input
                          type="range"
                          min="-80"
                          max="180"
                          step="2"
                          value={logoOffsetY}
                          onChange={(e) => setLogoOffsetY(Number(e.target.value))}
                          className="w-full accent-amber-600 h-1.5 bg-slate-200 rounded-lg cursor-pointer"
                        />
                      </div>
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[9px] font-semibold text-muted-foreground">
                          <span>Textos (↑↓): {headerTextOffsetY}px</span>
                          <div className="flex gap-0.5">
                            <button type="button" onClick={() => setHeaderTextOffsetY(v => Math.max(-80, v - 4))} className="px-1 py-0.5 rounded border bg-white dark:bg-slate-800"><ArrowUp className="w-2.5 h-2.5" /></button>
                            <button type="button" onClick={() => setHeaderTextOffsetY(v => Math.min(180, v + 4))} className="px-1 py-0.5 rounded border bg-white dark:bg-slate-800"><ArrowDown className="w-2.5 h-2.5" /></button>
                          </div>
                        </div>
                        <input
                          type="range"
                          min="-80"
                          max="180"
                          step="2"
                          value={headerTextOffsetY}
                          onChange={(e) => setHeaderTextOffsetY(Number(e.target.value))}
                          className="w-full accent-amber-600 h-1.5 bg-slate-200 rounded-lg cursor-pointer"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <Label className="text-[10px] text-muted-foreground font-semibold">Coloração do Logo:</Label>
                    <div className="flex flex-wrap gap-1">
                      {[
                        { id: "original", label: "Original" },
                        { id: "grayscale", label: "P&B" },
                        { id: "sepia", label: "Sépia" },
                        { id: "gold", label: "Dourado" },
                        { id: "blue", label: "Azul" },
                        { id: "wine", label: "Vinho" },
                        { id: "emerald", label: "Esmeralda" },
                        { id: "custom", label: "Personalizada" },
                      ].map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => setHeaderLogoColorMode(c.id as any)}
                          className={`px-2 py-0.5 rounded text-[9.5px] font-bold border ${
                            headerLogoColorMode === c.id
                              ? "bg-amber-600 text-white border-amber-700"
                              : "bg-background hover:bg-muted text-slate-700 dark:text-slate-300"
                          }`}
                        >
                          {c.label}
                        </button>
                      ))}
                    </div>
                    {headerLogoColorMode === "custom" && (
                      <div className="flex items-center gap-2 pt-1">
                        <input
                          type="color"
                          value={safeColorInputHex(headerLogoColorHex, "#92400E")}
                          onChange={(e) => setHeaderLogoColorHex(e.target.value)}
                          className="w-7 h-7 rounded border cursor-pointer p-0.5"
                        />
                        <Input
                          value={headerLogoColorHex}
                          onChange={(e) => setHeaderLogoColorHex(e.target.value)}
                          className="h-7 text-xs font-mono uppercase flex-1"
                        />
                      </div>
                    )}
                  </div>
                </div>

                {/* Estilos Tradicionais e Texturas de Fundo */}
                <div className="bg-white dark:bg-slate-800/80 p-3 rounded-xl border shadow-2xs space-y-2">
                  <Label className="text-[11px] font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5 border-b pb-1">
                    <Layers className="w-3.5 h-3.5 text-amber-600" />
                    Texturas Pré-definidas do Sistema:
                  </Label>

                  <div className="grid grid-cols-2 gap-1.5">
                    {[
                      { id: "pergaminho", label: "📜 Pergaminho Antigo" },
                      { id: "marfim", label: "📜 Marfim Imperial" },
                      { id: "white", label: "📄 Branco Diplomático" },
                      { id: "ouro_soft", label: "✨ Ouro Suave Solene" },
                      { id: "azul_royal", label: "🔷 Azul Royal Eclesiástico" },
                      { id: "vinho_imperial", label: "🍷 Vinho Imperial" },
                      { id: "esmeralda", label: "🟢 Esmeralda Festivo" }
                    ].map((bg) => (
                      <button
                        key={bg.id}
                        type="button"
                        onClick={() => handleSelectTextureBg(bg.id as any)}
                        className={`py-1.5 px-2 rounded-lg text-xs font-bold border text-left truncate transition-all ${
                          bgType === bg.id
                            ? "bg-amber-500/10 border-amber-500 text-amber-900 dark:text-amber-200 ring-1 ring-amber-500"
                            : "bg-background hover:bg-muted text-slate-700 dark:text-slate-300"
                        }`}
                      >
                        {bg.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Molduras e Bordas Ornamentais */}
                <div className="bg-white dark:bg-slate-800/80 p-3 rounded-xl border shadow-2xs space-y-2.5">
                  <div className="flex items-center justify-between border-b pb-1.5">
                    <Label className="text-[11px] font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                      <ShieldCheck className="w-3.5 h-3.5 text-amber-600" />
                      Colocar Borda no Certificado:
                    </Label>
                    <Switch
                      checked={borderPattern !== "none"}
                      onCheckedChange={handleToggleBorder}
                    />
                  </div>

                  {borderPattern !== "none" ? (
                    <Select
                      value={borderPattern}
                      onValueChange={(v: any) => {
                        setBorderPattern(v);
                        if (v !== "none") setLastBorderPattern(v);
                      }}
                    >
                      <SelectTrigger className="h-8 text-xs font-semibold">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="gold_double">🥇 Borda Dupla Solene com Filigrana</SelectItem>
                        <SelectItem value="filigrana_royal">👑 Filigrana Royal Trabalhada</SelectItem>
                        <SelectItem value="moldura_tripla">🛡️ Moldura Tripla Acadêmica</SelectItem>
                        <SelectItem value="minimalista">✏️ Borda Fina Minimalista</SelectItem>
                        <SelectItem value="none">🚫 Sem Borda Externa</SelectItem>
                      </SelectContent>
                    </Select>
                  ) : (
                    <p className="text-[10px] text-muted-foreground italic">
                      Borda desativada. Ideal quando o pano de fundo enviado já possui moldura própria.
                    </p>
                  )}
                </div>

                {/* Selo / Fita Decorativa Opcional */}
                <div className="bg-white dark:bg-slate-800/80 p-3 rounded-xl border shadow-2xs space-y-2">
                  <Label className="text-[11px] font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5 border-b pb-1">
                    <Award className="w-3.5 h-3.5 text-amber-600" />
                    Emblema / Fita Decorativa (Opcional):
                  </Label>

                  <Select value={sealType} onValueChange={(v: any) => setSealType(v)}>
                    <SelectTrigger className="h-8 text-xs font-semibold">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Sem Selo / Emblema (Limpo)</SelectItem>
                      <SelectItem value="red_ribbon">🎗️ Fita de Gala Vermelha Imperial</SelectItem>
                      <SelectItem value="silver_badge">🥈 Distintivo Prateado de Excelência</SelectItem>
                      <SelectItem value="emerald_seal">🟢 Selo Esmeralda Sacro</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {/* Marca d'Água do Logo da Igreja */}
                <div className="bg-white dark:bg-slate-800/80 p-3 rounded-xl border shadow-2xs space-y-2">
                  <div className="flex items-center justify-between">
                    <Label className="text-[11px] font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1">
                      <ImageIcon className="w-3.5 h-3.5 text-amber-600" />
                      Marca d'Água Central do Logo:
                    </Label>
                    <Switch checked={showWatermark} onCheckedChange={setShowWatermark} />
                  </div>

                  {showWatermark && (
                    <div className="space-y-2 pt-1">
                      <div className="space-y-1">
                        <div className="flex justify-between text-[10px] font-semibold text-muted-foreground">
                          <span>Opacidade da Marca d'Água:</span>
                          <span>{Math.round(watermarkOpacity * 100)}%</span>
                        </div>
                        <input
                          type="range"
                          min="0.01"
                          max="0.35"
                          step="0.01"
                          value={watermarkOpacity}
                          onChange={(e) => setWatermarkOpacity(parseFloat(e.target.value))}
                          className="w-full accent-amber-600 h-1.5 bg-slate-200 rounded-lg cursor-pointer"
                        />
                      </div>
                      <div className="space-y-1">
                        <div className="flex justify-between text-[10px] font-semibold text-muted-foreground">
                          <span>Tamanho da Marca d'Água:</span>
                          <span>{watermarkScale}%</span>
                        </div>
                        <input
                          type="range"
                          min="40"
                          max="160"
                          step="5"
                          value={watermarkScale}
                          onChange={(e) => setWatermarkScale(Number(e.target.value))}
                          className="w-full accent-amber-600 h-1.5 bg-slate-200 rounded-lg cursor-pointer"
                        />
                      </div>
                    </div>
                  )}

                  <div className="flex items-center justify-between pt-2 border-t">
                    <span className="text-[11px] font-medium text-slate-700 dark:text-slate-300">Incluir Assinaturas Digitais:</span>
                    <Switch checked={includeDigitalSignatures} onCheckedChange={setIncludeDigitalSignatures} />
                  </div>
                </div>
              </TabsContent>

              {/* TAB 4: EMISSÃO EM LOTE (VÁRIOS NOMES EM 1 PDF) */}
              <TabsContent value="lote" className="space-y-3 pt-2">
                {(() => {
                  const filteredBatchMembers = members.filter((m) =>
                    m.name.toLowerCase().includes(batchSearchTerm.trim().toLowerCase())
                  );
                  const manualCount = batchManualLines
                    .split(/\r?\n/)
                    .map(s => s.trim())
                    .filter(Boolean).length;
                  const totalBatchCount = batchSelectedMemberIds.length + manualCount;

                  return (
                    <div className="space-y-3">
                      <div className="bg-white dark:bg-slate-800/80 p-3 rounded-xl border shadow-2xs space-y-2.5">
                        <div className="flex items-center justify-between border-b pb-1.5">
                          <Label className="text-[11px] font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                            <Users className="w-3.5 h-3.5 text-amber-600" />
                            Emissão em Lote ({DOC_TYPE_LABELS[docType]})
                          </Label>
                          <Badge variant="outline" className="text-[10px] bg-amber-50 text-amber-900 border-amber-300 font-bold">
                            {totalBatchCount} selecionado(s)
                          </Badge>
                        </div>

                        <p className="text-[10.5px] text-muted-foreground leading-snug">
                          Ideal para dias de batismo, apresentação coletiva, consagração ou formatura de turma. Gera um único PDF A4 Paisagem com um certificado por página usando o layout visual atual.
                        </p>

                        {/* Busca & Selecionar Todos */}
                        <div className="flex items-center gap-1.5">
                          <div className="relative flex-1">
                            <Search className="w-3.5 h-3.5 absolute left-2 top-2 text-muted-foreground" />
                            <Input
                              value={batchSearchTerm}
                              onChange={(e) => setBatchSearchTerm(e.target.value)}
                              placeholder="Filtrar membros do rol..."
                              className="h-7 pl-7 text-xs"
                            />
                          </div>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => setBatchSelectedMemberIds(filteredBatchMembers.map(m => m.id))}
                            className="h-7 px-2 text-[10px] font-bold"
                          >
                            Todos
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => setBatchSelectedMemberIds([])}
                            className="h-7 px-2 text-[10px] font-bold"
                          >
                            Limpar
                          </Button>
                        </div>

                        {/* Lista com checkboxes */}
                        <div className="max-h-44 overflow-y-auto border rounded-lg p-1.5 bg-slate-50 dark:bg-slate-900 space-y-1">
                          {filteredBatchMembers.length === 0 ? (
                            <p className="text-[11px] text-muted-foreground text-center py-4">
                              Nenhum membro encontrado para o filtro.
                            </p>
                          ) : (
                            filteredBatchMembers.map((m) => {
                              const checked = batchSelectedMemberIds.includes(m.id);
                              return (
                                <label
                                  key={m.id}
                                  className={`flex items-center justify-between gap-2 px-2 py-1.5 rounded-md cursor-pointer text-xs transition-colors ${
                                    checked
                                      ? "bg-amber-500/15 border border-amber-400 font-semibold text-amber-950 dark:text-amber-200"
                                      : "hover:bg-white dark:hover:bg-slate-800"
                                  }`}
                                >
                                  <span className="flex items-center gap-2 min-w-0">
                                    <input
                                      type="checkbox"
                                      checked={checked}
                                      onChange={() =>
                                        setBatchSelectedMemberIds((prev) =>
                                          prev.includes(m.id)
                                            ? prev.filter(id => id !== m.id)
                                            : [...prev, m.id]
                                        )
                                      }
                                      className="accent-amber-600 rounded w-3.5 h-3.5 shrink-0"
                                    />
                                    <span className="truncate">{m.name}</span>
                                  </span>
                                  {m.baptismDate && docType === "batismo" && (
                                    <span className="text-[9.5px] text-muted-foreground shrink-0 font-mono">
                                      {m.baptismDate}
                                    </span>
                                  )}
                                </label>
                              );
                            })
                          )}
                        </div>

                        {/* Lista Manual Adicional (1 nome por linha) */}
                        <div className="space-y-1 pt-1">
                          <Label className="text-[10px] text-muted-foreground font-semibold">
                            Nomes Adicionais Manuais (1 por linha{docType === "casamento" ? " — use 'Nome 1 & Nome 2'" : ""}):
                          </Label>
                          <Textarea
                            value={batchManualLines}
                            onChange={(e) => setBatchManualLines(e.target.value)}
                            placeholder={
                              docType === "casamento"
                                ? "João da Silva & Maria Oliveira\nPedro Souza & Ana Paula"
                                : "Carlos Eduardo Pereira\nAna Beatriz Souza"
                            }
                            rows={3}
                            className="text-xs resize-none"
                          />
                        </div>

                        <Button
                          type="button"
                          onClick={handleGenerateBatchPdf}
                          disabled={batchGenerating || totalBatchCount === 0}
                          className="w-full h-9 text-xs font-bold bg-amber-600 hover:bg-amber-700 text-white shadow-xs"
                        >
                          {batchGenerating ? (
                            <>
                              <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
                              Gerando página {batchProgress?.current || 1} de {batchProgress?.total || totalBatchCount}...
                            </>
                          ) : (
                            <>
                              <Download className="w-4 h-4 mr-1.5" />
                              Gerar PDF Único em Lote ({totalBatchCount} {totalBatchCount === 1 ? "certificado" : "certificados"})
                            </>
                          )}
                        </Button>
                      </div>
                    </div>
                  );
                })()}
              </TabsContent>

              {/* TAB 5: HISTÓRICO DE EMISSÕES & MODELOS FAVORITOS SALVOS */}
              <TabsContent value="historico" className="space-y-3 pt-2">
                {/* Modelos Favoritos Salvos */}
                <div className="bg-white dark:bg-slate-800/80 p-3 rounded-xl border shadow-2xs space-y-2.5">
                  <div className="flex items-center justify-between border-b pb-1">
                    <Label className="text-[11px] font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                      <Bookmark className="w-3.5 h-3.5 text-amber-600" />
                      Estilos Favoritos (Fontes, Cores & Fundo):
                    </Label>
                    <Badge variant="outline" className="text-[9px] font-bold">
                      {favoritePresets.length} salvo(s)
                    </Badge>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <Input
                      value={newPresetName}
                      onChange={(e) => setNewPresetName(e.target.value)}
                      placeholder="Ex.: Padrão Ouro Batismo"
                      className="h-7 text-xs flex-1"
                    />
                    <Button
                      type="button"
                      size="sm"
                      onClick={handleSaveFavoritePreset}
                      className="h-7 px-2.5 text-[10.5px] font-bold bg-amber-600 hover:bg-amber-700 text-white"
                    >
                      Salvar Estilo
                    </Button>
                  </div>

                  {favoritePresets.length === 0 ? (
                    <p className="text-[10.5px] text-muted-foreground italic py-1">
                      Nenhum estilo salvo ainda. Configure fontes, cores e fundo e salve acima para reutilizar com 1 clique.
                    </p>
                  ) : (
                    <div className="space-y-1.5 max-h-36 overflow-y-auto pr-0.5">
                      {favoritePresets.map((preset) => (
                        <div
                          key={preset.id}
                          className="flex items-center justify-between gap-2 p-2 rounded-lg border bg-slate-50 dark:bg-slate-900"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-bold truncate text-slate-900 dark:text-slate-100">
                              {preset.name}
                            </div>
                            <div className="text-[9.5px] text-muted-foreground flex items-center gap-1.5">
                              <span>{DOC_TYPE_LABELS[preset.docType] || preset.docType}</span>
                              <span
                                className="w-2.5 h-2.5 rounded-full inline-block border"
                                style={{ backgroundColor: preset.style?.colorAccentBorder || "#D97706" }}
                              />
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => handleApplyFavoritePreset(preset)}
                              className="h-6 px-2 text-[10px] font-bold text-amber-800 border-amber-300 hover:bg-amber-50"
                            >
                              Aplicar
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              onClick={() => handleDeleteFavoritePreset(preset.id)}
                              className="h-6 w-6 p-0 text-red-600 hover:bg-red-50"
                              title="Excluir estilo favorito"
                            >
                              <Trash2 className="w-3 h-3" />
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Histórico Automático de Certificados Emitidos */}
                <div className="bg-white dark:bg-slate-800/80 p-3 rounded-xl border shadow-2xs space-y-2.5">
                  <div className="flex items-center justify-between border-b pb-1">
                    <Label className="text-[11px] font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                      <History className="w-3.5 h-3.5 text-amber-600" />
                      Histórico de Certificados Emitidos:
                    </Label>
                    <Badge variant="outline" className="text-[9px] font-bold">
                      {historyItems.length} registro(s)
                    </Badge>
                  </div>

                  <div className="relative">
                    <Search className="w-3.5 h-3.5 absolute left-2 top-2 text-muted-foreground" />
                    <Input
                      value={historySearch}
                      onChange={(e) => setHistorySearch(e.target.value)}
                      placeholder="Buscar por nome, casal ou tipo..."
                      className="h-7 pl-7 text-xs"
                    />
                  </div>

                  {(() => {
                    const q = historySearch.trim().toLowerCase();
                    const filteredHistory = historyItems.filter((item) => {
                      if (!q) return true;
                      return (
                        item.candidateName.toLowerCase().includes(q) ||
                        (item.spouseName || "").toLowerCase().includes(q) ||
                        (DOC_TYPE_LABELS[item.docType] || "").toLowerCase().includes(q)
                      );
                    });

                    if (filteredHistory.length === 0) {
                      return (
                        <p className="text-[10.5px] text-muted-foreground italic text-center py-4">
                          Nenhum certificado registrado no histórico ainda. Ao imprimir, baixar PDF, PNG ou gerar em lote, o registro aparecerá aqui automaticamente.
                        </p>
                      );
                    }

                    return (
                      <div className="space-y-1.5 max-h-60 overflow-y-auto pr-0.5">
                        {filteredHistory.map((item) => {
                          const displayItemName =
                            item.docType === "casamento" && item.spouseName
                              ? `${item.candidateName} & ${item.spouseName}`
                              : item.candidateName;
                          const issuedLabel = item.issuedAt
                            ? new Date(item.issuedAt).toLocaleString("pt-BR", {
                                day: "2-digit",
                                month: "2-digit",
                                year: "numeric",
                                hour: "2-digit",
                                minute: "2-digit",
                              })
                            : "";
                          return (
                            <div
                              key={item.id}
                              className="p-2 rounded-lg border bg-slate-50 dark:bg-slate-900 space-y-1.5"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0 flex-1">
                                  <div className="text-xs font-bold truncate text-slate-900 dark:text-slate-100">
                                    {displayItemName}
                                  </div>
                                  <div className="flex flex-wrap items-center gap-1 mt-0.5">
                                    <Badge variant="outline" className="text-[9px] py-0 px-1.5 bg-amber-50 text-amber-900 border-amber-300">
                                      {DOC_TYPE_LABELS[item.docType] || item.docType}
                                    </Badge>
                                    <Badge variant="outline" className="text-[9px] py-0 px-1.5 uppercase">
                                      {item.actionType}
                                    </Badge>
                                    {issuedLabel && (
                                      <span className="text-[9.5px] text-muted-foreground">{issuedLabel}</span>
                                    )}
                                  </div>
                                </div>
                              </div>
                              <div className="flex items-center justify-end gap-1.5 pt-0.5 border-t border-slate-200/70 dark:border-slate-800">
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  onClick={() => handleRestoreFromHistory(item)}
                                  className="h-6 px-2 text-[10px] font-bold text-amber-800 border-amber-300 hover:bg-amber-50"
                                >
                                  <RotateCcw className="w-2.5 h-2.5 mr-1" />
                                  2ª Via / Reemitir
                                </Button>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => handleDeleteHistoryItem(item.id)}
                                  className="h-6 w-6 p-0 text-red-600 hover:bg-red-50"
                                  title="Remover do histórico"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </Button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    );
                  })()}
                </div>
              </TabsContent>
            </Tabs>
          </div>

          {/* PAINEL DIREITO: VISUALIZADOR REAL EM TAMANHO A4 AJUSTADO POR INTEIRO (7 colunas) */}
          <div className="lg:col-span-7 flex flex-col items-center justify-start bg-slate-200/90 dark:bg-slate-950 p-3 rounded-2xl border overflow-hidden min-h-[440px] lg:h-[78vh] lg:max-h-[78vh]">
            {/* BARRA SUPERIOR DE AÇÕES DO PREVIEW */}
            <div className="w-full flex flex-wrap items-center justify-between gap-2 pb-2.5 mb-2 border-b border-slate-300 dark:border-slate-800 shrink-0">
              <span className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-amber-600" />
                Pré-visualização A4 (297 × 210 mm • {Math.round(previewScale * 100)}%)
              </span>

              <div className="flex flex-wrap items-center gap-1.5">
                <label
                  className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-md border bg-white dark:bg-slate-800 text-[11px] font-bold text-slate-700 dark:text-slate-200 cursor-pointer select-none shadow-2xs"
                  title="Ativar ou remover borda ornamental do certificado"
                >
                  <span>Borda</span>
                  <Switch
                    checked={borderPattern !== "none"}
                    onCheckedChange={handleToggleBorder}
                    className="scale-75"
                  />
                </label>
                <Button size="sm" onClick={handlePrint} className="h-8 text-xs font-bold bg-amber-600 hover:bg-amber-700 text-white shadow-xs">
                  <Printer className="w-3.5 h-3.5 mr-1" /> Imprimir A4
                </Button>
                <Button size="sm" variant="outline" onClick={handleDownloadPdf} className="h-8 text-xs font-semibold bg-white dark:bg-slate-800">
                  <Download className="w-3.5 h-3.5 mr-1" /> Baixar PDF
                </Button>
                <Button size="sm" variant="secondary" onClick={handleSavePng} className="h-8 text-xs font-semibold">
                  <FileImage className="w-3.5 h-3.5 mr-1" /> PNG HD
                </Button>
              </div>
            </div>

            {/* VIEWPORT AUTO-AJUSTÁVEL PARA EXIBIR O CERTIFICADO POR INTEIRO SEM CORTAR */}
            <div ref={previewViewportRef} className="flex-1 w-full min-h-0 flex items-center justify-center overflow-hidden p-1">
              <div
                style={{
                  width: `${Math.round(1122.52 * previewScale)}px`,
                  height: `${Math.round(793.7 * previewScale)}px`,
                  position: "relative",
                  flexShrink: 0,
                }}
              >
                <div
                  style={{
                    width: "297mm",
                    height: "210mm",
                    transform: `scale(${previewScale})`,
                    transformOrigin: "top left",
                  }}
                >
                  <div
                    id="certificado-print-container"
                    className="text-slate-900 shadow-2xl relative select-none overflow-hidden w-[297mm] min-w-[297mm] h-[210mm] min-h-[210mm]"
                    style={{
                      boxSizing: "border-box",
                      ...getBackgroundStyle()
                    }}
                  >
                    {/* FILTROS SVG INLINE PARA COLORAÇÃO PERSONALIZADA DO LOGO E FUNDO */}
                    <svg
                      aria-hidden="true"
                      width="0"
                      height="0"
                      style={{ position: "absolute", width: 0, height: 0, overflow: "hidden", pointerEvents: "none" }}
                    >
                      <defs>
                        <filter id={headerLogoFilterId} colorInterpolationFilters="sRGB">
                          <feColorMatrix type="matrix" values={buildColorTintMatrix(headerLogoColorHex)} />
                        </filter>
                        <filter id={customBgFilterId} colorInterpolationFilters="sRGB">
                          <feColorMatrix type="matrix" values={buildColorTintMatrix(customBgColorHex)} />
                        </filter>
                      </defs>
                    </svg>

                    {/* IMAGEM / LOGO DE FUNDO CARREGADO À FRENTE DO PAPEL BASE PARA DESTAQUE NA IMPRESSÃO */}
                    {bgType === "custom_img" && customBgImageUrl && (
                      <div
                        className="absolute inset-0 flex items-center justify-center pointer-events-none z-[2] overflow-hidden"
                        style={{
                          opacity: customBgOpacity,
                          WebkitPrintColorAdjust: "exact",
                          printColorAdjust: "exact",
                        }}
                      >
                        <img
                          src={customBgImageUrl}
                          alt="Modelo de Fundo Personalizado"
                          style={{
                            width: bgImageFit === "contain" ? `${customBgScale}%` : "100%",
                            height: bgImageFit === "contain" ? `${customBgScale}%` : "100%",
                            objectFit: bgImageFit === "fill" ? "fill" : bgImageFit === "cover" ? "cover" : "contain",
                            filter: resolveImageColorFilter(customBgColorMode, customBgFilterId),
                            WebkitPrintColorAdjust: "exact",
                            printColorAdjust: "exact",
                          }}
                        />
                      </div>
                    )}

                    {/* MARCA D'ÁGUA CENTRAL EM BRANDING SUAVE */}
                    {showWatermark && effectiveLogoUrl && (
                      <div
                        className="absolute inset-0 flex items-center justify-center pointer-events-none z-[3]"
                        style={{ opacity: watermarkOpacity }}
                      >
                        <img
                          src={effectiveLogoUrl}
                          alt="Logo Marca d'Água"
                          style={{
                            width: `${Math.round(120 * (watermarkScale / 100))}mm`,
                            height: `${Math.round(120 * (watermarkScale / 100))}mm`,
                            objectFit: "contain",
                            filter: resolveImageColorFilter(headerLogoColorMode, headerLogoFilterId),
                          }}
                        />
                      </div>
                    )}

                    {/* BORDAS ORNAMENTAIS OPCIONAIS */}
                    {borderPattern !== "none" && (
                      <>
                        <div
                          className={`absolute inset-3 ${
                            borderPattern === "minimalista"
                              ? "border-2 border-solid"
                              : borderPattern === "gold_double"
                              ? "border-4 border-double"
                              : "border-4 border-solid"
                          } rounded-lg pointer-events-none z-10 flex flex-col justify-between p-3`}
                          style={{ borderColor: colorAccentBorder }}
                        >
                          {borderPattern !== "minimalista" && (
                            <>
                              <div className="flex justify-between items-center text-xs font-mono font-bold" style={{ color: colorAccentBorder }}>
                                <span>{borderPattern === "filigrana_royal" ? "♛" : "❖"}</span>
                                <span>{borderPattern === "filigrana_royal" ? "♛" : "❖"}</span>
                              </div>
                              <div className="flex justify-between items-center text-xs font-mono font-bold" style={{ color: colorAccentBorder }}>
                                <span>{borderPattern === "filigrana_royal" ? "♛" : "❖"}</span>
                                <span>{borderPattern === "filigrana_royal" ? "♛" : "❖"}</span>
                              </div>
                            </>
                          )}
                        </div>

                        {borderPattern !== "minimalista" && (
                          <div
                            className={`absolute inset-5 ${
                              borderPattern === "moldura_tripla" ? "border-2 border-solid" : "border border-dashed"
                            } rounded-md pointer-events-none z-10`}
                            style={{ borderColor: `${colorAccentBorder}90` }}
                          />
                        )}
                      </>
                    )}

                    {/* CONTEÚDO PRINCIPAL DO CERTIFICADO CENTRALIZADO */}
                    <div className="relative z-20 h-full px-10 py-7 flex flex-col justify-between items-center text-center">
                      {/* CABEÇALHO DO DOCUMENTO: LOGO E TEXTOS COM POSICIONAMENTO AJUSTÁVEL */}
                      <div className="w-full flex flex-col items-center pt-1">
                        {(() => {
                          const rawAddr = churchAddress.trim();
                          const rawBairro = churchBairro.trim();
                          const rawCity = churchCity.trim();
                          const formattedBairro = rawBairro
                            ? /^bairro\b/i.test(rawBairro)
                              ? rawBairro
                              : `Bairro ${rawBairro}`
                            : "";
                          const parts: string[] = [];
                          if (rawAddr) parts.push(rawAddr);
                          if (formattedBairro && !rawAddr.toLowerCase().includes(rawBairro.toLowerCase())) {
                            parts.push(formattedBairro);
                          }
                          if (rawCity && !rawAddr.toLowerCase().includes(rawCity.toLowerCase())) {
                            parts.push(rawCity);
                          }
                          const addressLine = parts.join(" • ");
                          const logoFilter = resolveImageColorFilter(headerLogoColorMode, headerLogoFilterId);
                          const headerFmtCss = getFmtCss(fmtHeader);
                          const headerSubFontWeight = fmtHeader.bold ? 600 : 400;

                          const textAlignClass =
                            headerTextAlign === "left"
                              ? "items-start text-left"
                              : headerTextAlign === "right"
                              ? "items-end text-right"
                              : "items-center text-center";

                          const logoAlignClass =
                            logoAlign === "left"
                              ? "justify-start"
                              : logoAlign === "right"
                              ? "justify-end"
                              : "justify-center";

                          const renderHeaderTextsBlock = (extraClass = "") => (
                            <div
                              className={`flex flex-col space-y-0.5 ${textAlignClass} ${extraClass}`}
                              style={{
                                transform: `translate(${headerTextOffsetX}px, ${headerTextOffsetY}px)`,
                              }}
                            >
                              {churchCnpj && (headerLayout === "center" || headerLayout === "bottom_logo") && (
                                <p
                                  className="text-slate-700 font-serif tracking-wide"
                                  style={{
                                    ...headerFmtCss,
                                    fontWeight: headerSubFontWeight,
                                    fontSize: `${Math.max(9, fontSizeHeader - 3)}px`,
                                  }}
                                >
                                  CNPJ: {churchCnpj}
                                </p>
                              )}
                              {churchName.trim() && (
                                <h3
                                  className="tracking-widest text-slate-800 font-serif leading-snug"
                                  style={{
                                    ...headerFmtCss,
                                    fontSize: `${fontSizeHeader}px`,
                                  }}
                                >
                                  {churchName}
                                </h3>
                              )}
                              {churchHeaderBranch && (
                                <p
                                  className="text-slate-700 tracking-wider font-serif"
                                  style={{
                                    ...headerFmtCss,
                                    fontWeight: headerSubFontWeight,
                                    fontSize: `${Math.max(9, fontSizeHeader - 2)}px`,
                                  }}
                                >
                                  {churchHeaderBranch}
                                </p>
                              )}
                              {addressLine && (
                                <p
                                  className="text-slate-600 font-serif"
                                  style={{
                                    ...headerFmtCss,
                                    fontWeight: fmtHeader.bold ? 500 : 400,
                                    fontSize: `${Math.max(9, fontSizeHeader - 3)}px`,
                                  }}
                                >
                                  {addressLine}
                                </p>
                              )}
                            </div>
                          );

                          if (headerLayout === "left_logo" || headerLayout === "right_logo") {
                            return (
                              <div
                                className={`w-full max-w-4xl flex items-center justify-center gap-5 pb-2 ${
                                  headerLayout === "right_logo" ? "flex-row-reverse" : "flex-row"
                                } ${showHeaderDivider ? "border-b border-slate-300/80" : ""}`}
                              >
                                {effectiveLogoUrl ? (
                                  <div
                                    className="shrink-0 flex flex-col items-center justify-center"
                                    style={{
                                      transform: `translate(${logoOffsetX}px, ${logoOffsetY}px)`,
                                    }}
                                  >
                                    <img
                                      src={effectiveLogoUrl}
                                      alt="Logo da Igreja"
                                      style={{ height: `${headerLogoSize}px`, filter: logoFilter }}
                                      className="w-auto object-contain"
                                    />
                                    {churchCnpj && (
                                      <span
                                        className="text-slate-700 font-serif mt-0.5"
                                        style={{
                                          ...headerFmtCss,
                                          fontWeight: headerSubFontWeight,
                                          fontSize: `${Math.max(9, fontSizeHeader - 3)}px`,
                                        }}
                                      >
                                        CNPJ: {churchCnpj}
                                      </span>
                                    )}
                                  </div>
                                ) : null}
                                {renderHeaderTextsBlock("min-w-0 flex-1 justify-center")}
                              </div>
                            );
                          }

                          const logoBlock = effectiveLogoUrl ? (
                            <div
                              className={`w-full flex ${logoAlignClass} my-0.5`}
                              style={{
                                transform: `translate(${logoOffsetX}px, ${logoOffsetY}px)`,
                              }}
                            >
                              <img
                                src={effectiveLogoUrl}
                                alt="Logo da Igreja"
                                style={{ height: `${headerLogoSize}px`, filter: logoFilter }}
                                className="w-auto object-contain"
                              />
                            </div>
                          ) : null;

                          return (
                            <div className="w-full flex flex-col space-y-0.5">
                              {headerLayout === "bottom_logo" ? (
                                <>
                                  {renderHeaderTextsBlock(
                                    `w-full pb-1.5 ${showHeaderDivider ? "border-b border-slate-300/80" : ""}`
                                  )}
                                  {logoBlock}
                                </>
                              ) : (
                                <>
                                  {logoBlock}
                                  {renderHeaderTextsBlock(
                                    `w-full pb-2 ${showHeaderDivider ? "border-b border-slate-300/80" : ""}`
                                  )}
                                </>
                              )}
                            </div>
                          );
                        })()}

                        {/* TÍTULO PRINCIPAL SOLENE */}
                        <div
                          className="pt-2.5 pb-1 relative text-center w-full"
                          style={{ transform: `translateY(${titleOffsetY}px)` }}
                        >
                          <h1
                            className="tracking-wider px-6 py-1 border-b-2 inline-block"
                            style={{
                              fontFamily: fontFamilyTitle,
                              fontSize: `${fontSizeTitle}px`,
                              color: colorTitle,
                              borderColor: colorAccentBorder,
                              ...getFmtCss(fmtTitle),
                              ...getTextEffectStyle("title"),
                            }}
                          >
                            {customTitle}
                          </h1>
                        </div>
                      </div>

                      {/* CORPO DO CERTIFICADO */}
                      {(() => {
                        const activeCandidateName = batchOverride ? batchOverride.candidateName : candidateName;
                        const activeSpouseName = batchOverride ? (batchOverride.spouseName ?? "") : spouseName;
                        const activeRole = batchOverride ? (batchOverride.candidateRole ?? "") : candidateRole;
                        const activeFatherName = batchOverride ? (batchOverride.fatherName ?? "") : fatherName;
                        const activeMotherName = batchOverride ? (batchOverride.motherName ?? "") : motherName;
                        const activeBirthDate = batchOverride ? (batchOverride.candidateBirthDate ?? "") : candidateBirthDate;
                        const activeCustomText = batchOverride ? batchOverride.customText : customText;

                        const displayTitleName =
                          docType === "casamento"
                            ? activeSpouseName.trim()
                              ? `${activeCandidateName || "Noivo(a) 1"} & ${activeSpouseName}`
                              : activeCandidateName || "Nome dos Cônjuges"
                            : activeCandidateName || "Nome do Candidato(a)";

                        return (
                          <div
                            className="w-full max-w-3xl my-auto px-4 space-y-2.5"
                            style={{ transform: `translateY(${bodyOffsetY}px)` }}
                          >
                            <p
                              className="leading-relaxed text-slate-700"
                              style={{
                                fontFamily: fontFamilyBody,
                                fontSize: `${fontSizeIntro}px`,
                                ...getFmtCss(fmtIntro),
                              }}
                            >
                              {introPhrase}
                            </p>

                            {/* NOME DO CANDIDATO / CASAL EM DESTAQUE NOBRE */}
                            <div className="py-2 border-b border-t border-slate-300/80">
                              <h2
                                className="tracking-wide text-center"
                                style={{
                                  fontFamily: fontFamilyName,
                                  fontSize: `${fontSizeName}px`,
                                  color: colorName,
                                  ...getFmtCss(fmtName),
                                  ...getTextEffectStyle("name"),
                                }}
                              >
                                {displayTitleName}
                              </h2>
                              {activeRole.trim() && (
                                <p
                                  className="font-bold text-slate-600 tracking-widest mt-1 font-serif"
                                  style={{ fontSize: `${Math.max(10, fontSizeDetails)}px` }}
                                >
                                  {activeRole}
                                </p>
                              )}
                            </div>

                            {/* TEXTO EXPLICATIVO DO CORPO DO CERTIFICADO */}
                            <p
                              className="leading-relaxed text-justify sm:text-center"
                              style={{
                                fontFamily: fontFamilyBody,
                                fontSize: `${fontSizeBody}px`,
                                color: colorBody,
                                ...getFmtCss(fmtBody),
                              }}
                            >
                              {activeCustomText}
                            </p>

                            {/* Detalhes de Filiação (Exclusivo para Apresentação de Criança) */}
                            {docType === "apresentacao" && (activeFatherName || activeMotherName) && (
                              <p
                                className="font-bold text-slate-800 tracking-wide font-serif"
                                style={{ fontSize: `${fontSizeDetails}px` }}
                              >
                                {`Filho(a) de: ${activeFatherName || "—"} ${activeMotherName ? `e ${activeMotherName}` : ""}`}
                              </p>
                            )}

                            {hasManualBodyEdit && !batchOverride && (
                              <p
                                className="font-semibold text-slate-700 font-serif"
                                style={{ fontSize: `${fontSizeDetails}px` }}
                              >
                                {docType === "batismo" && `Data do Batismo: ${formatDateBR(eventDate)}`}
                                {docType === "apresentacao" && `Data de Nascimento: ${activeBirthDate ? formatDateBR(activeBirthDate) : "____/____/________"} • Data da Apresentação: ${formatDateBR(eventDate)}`}
                                {docType === "membrasia" && `Data de Ingresso / Registro: ${formatDateBR(eventDate)}`}
                                {docType === "consagracao" && `Data da Consagração: ${formatDateBR(eventDate)}`}
                                {docType === "casamento" && `Data da Bênção Matrimonial: ${formatDateBR(eventDate)}`}
                                {docType === "curso" && `Data de Conclusão: ${formatDateBR(eventDate)}`}
                              </p>
                            )}

                            {/* Pastor Celebrante (Opcional) */}
                            {celebrantPastor && (
                              <div
                                className="font-semibold text-slate-600 tracking-wider font-serif flex items-center justify-center"
                                style={{ fontSize: `${Math.max(9, fontSizeDetails - 1)}px` }}
                              >
                                <span>Celebrante: {celebrantPastor}</span>
                              </div>
                            )}

                            {/* VERSÍCULO BÍBLICO BORDADO */}
                            {customVerse && (
                              <div
                                className="p-2 rounded-lg border text-slate-800 max-w-2xl mx-auto shadow-2xs font-serif"
                                style={{
                                  backgroundColor: "rgba(255,255,255,0.6)",
                                  borderColor: `${colorAccentBorder}60`,
                                  fontSize: `${fontSizeDetails}px`,
                                  ...getFmtCss(fmtVerse),
                                }}
                              >
                                {customVerse}
                              </div>
                            )}
                          </div>
                        );
                      })()}

                      {/* RODAPÉ DO CERTIFICADO: ASSINATURAS CENTRALIZADAS HORIZONTALMENTE */}
                      <div
                        className="w-full pt-3 border-t border-slate-300/80 flex items-end justify-center gap-12 sm:gap-20 px-4 text-xs"
                        style={{ transform: `translateY(${signaturesOffsetY}px)` }}
                      >
                        {/* Assinante 1 (Pastor) */}
                        <div className="flex flex-col items-center text-center">
                          <div className="w-44 sm:w-52 border-b border-slate-800 mb-1 flex items-end justify-center min-h-[38px]">
                            {includeDigitalSignatures && pastorSignatureUrl ? (
                              <img src={pastorSignatureUrl} alt="Assinatura Pastor" className="h-10 mx-auto object-contain mb-0.5 max-w-[160px]" />
                            ) : (
                              <div className="h-6" />
                            )}
                          </div>
                          <span
                            className="text-slate-900 font-serif"
                            style={{
                              fontSize: `${fontSizeSignatures}px`,
                              ...getFmtCss(fmtSignatures),
                            }}
                          >
                            {pastorName}
                          </span>
                          <span
                            className="text-slate-600 font-serif"
                            style={{
                              fontSize: `${Math.max(8, fontSizeSignatures - 2)}px`,
                              ...getFmtCss(fmtSignatures),
                              fontWeight: fmtSignatures.bold ? 600 : 400,
                            }}
                          >
                            {pastorTitle}
                          </span>
                        </div>

                        {/* EMBLEMA OPCIONAL CENTRAL ENTRE AS ASSINATURAS */}
                        {sealType !== "none" && (
                          <div className="flex flex-col items-center justify-center my-auto">
                            {sealType === "red_ribbon" && (
                              <div className="w-16 h-16 rounded-full bg-gradient-to-br from-red-600 via-rose-700 to-red-900 text-white shadow-lg flex flex-col items-center justify-center border-2 border-amber-300 text-[8.5px] font-black uppercase tracking-tighter p-1 text-center relative">
                                <Award className="w-5 h-5 mb-0.5 text-amber-300" />
                                <span>SELO OFICIAL</span>
                                <div className="absolute -bottom-2 w-10 h-3 bg-red-800 rounded-xs border-t border-amber-300 shadow-xs" />
                              </div>
                            )}

                            {sealType === "silver_badge" && (
                              <div className="w-16 h-16 rounded-full bg-gradient-to-br from-slate-300 via-slate-400 to-slate-600 text-slate-950 shadow-lg flex flex-col items-center justify-center border-2 border-white text-[8.5px] font-black uppercase tracking-tighter p-1 text-center">
                                <ShieldCheck className="w-5 h-5 mb-0.5 text-slate-900" />
                                <span>OFICIAL</span>
                              </div>
                            )}

                            {sealType === "emerald_seal" && (
                              <div className="w-16 h-16 rounded-full bg-gradient-to-br from-emerald-500 via-emerald-600 to-teal-800 text-white shadow-lg flex flex-col items-center justify-center border-2 border-emerald-200 text-[8.5px] font-black uppercase tracking-tighter p-1 text-center">
                                <Award className="w-5 h-5 mb-0.5 text-emerald-200" />
                                <span>COMUNHÃO</span>
                              </div>
                            )}
                          </div>
                        )}

                        {/* Assinante 2 (Secretário) */}
                        <div className="flex flex-col items-center text-center">
                          <div className="w-44 sm:w-52 border-b border-slate-800 mb-1 flex items-end justify-center min-h-[38px]">
                            {includeDigitalSignatures && secSignatureUrl ? (
                              <img src={secSignatureUrl} alt="Assinatura Secretária" className="h-10 mx-auto object-contain mb-0.5 max-w-[160px]" />
                            ) : (
                              <div className="h-6" />
                            )}
                          </div>
                          <span
                            className="text-slate-900 font-serif"
                            style={{
                              fontSize: `${fontSizeSignatures}px`,
                              ...getFmtCss(fmtSignatures),
                            }}
                          >
                            {secName}
                          </span>
                          <span
                            className="text-slate-600 font-serif"
                            style={{
                              fontSize: `${Math.max(8, fontSizeSignatures - 2)}px`,
                              ...getFmtCss(fmtSignatures),
                              fontWeight: fmtSignatures.bold ? 600 : 400,
                            }}
                          >
                            {secTitle}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
              </div>
            </div>
          </div>

        </div>
        </div>

        {/* Rodapé do Modal */}
        <DialogFooter className="border-t pt-2.5 shrink-0 flex items-center justify-between">
          <span className="text-[11px] text-muted-foreground flex items-center gap-1">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
            Certificado com layout oficial, assinaturas sincronizadas e suporte a modelos de fundo personalizados.
          </span>
          <Button variant="outline" size="sm" onClick={onClose}>
            Fechar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
