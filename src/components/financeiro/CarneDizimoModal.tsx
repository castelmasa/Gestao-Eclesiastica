import React, { useState, useMemo, useRef } from "react";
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
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { QRCodeSVG } from "qrcode.react";
import { generatePixPayload, validateAndDetectPixKey } from "@/lib/pixHelper";
import { getRegisteredChurchLogo } from "@/lib/churchLogoHelper";
import {
  Printer,
  Copy,
  Check,
  QrCode,
  Share2,
  Download,
  Building2,
  HelpCircle,
  AlertTriangle,
  CheckCircle2,
  Wallet,
  RotateCcw,
  Palette,
  Maximize2,
  Scissors,
  Layers,
  Tag,
  Users,
  Sparkles,
  ImagePlus,
  Trash2,
  UserPen,
} from "lucide-react";
import { toast } from "sonner";
import {
  openElementInNewTabForPrint,
  printDocument,
  downloadElementAsPdf,
} from "@/lib/printUtils";

interface CarneDizimoModalProps {
  isOpen: boolean;
  onClose: () => void;
  members: any[];
  churchData?: any;
  activeBranchName?: string;
  activeBranchId?: string;
}

type ViaMode = "duas-vias-separadas" | "duas-vias-picote" | "uma-via-dizimista";
type SizePresetKey = "padrao" | "compacto" | "largo" | "grande" | "mini" | "custom";
type DocumentFormat = "carne" | "envelope";
type BorderStyleType = "dashed" | "dotted" | "solid" | "double";
type VisualThemeType = "elegante-faixa" | "classico-moldura" | "minimalista";
type LogoSizeOption = "pequena" | "media" | "grande";

type CarneCategory =
  | "dizimos-ofertas"
  | "campanha"
  | "departamento"
  | "construcao"
  | "missoes"
  | "evento"
  | "personalizado";

type PeriodSequenceType =
  | "anual"
  | "semestre1"
  | "semestre2"
  | "parcelas"
  | "avulso";

type DizimoOfertaRefOption = "ambos" | "dizimo" | "oferta";

interface CarneBladeItem {
  key: string;
  member: any;
  isBlank: boolean;
  isCustomPerson: boolean;
  memberCode: string;
  periodLabel: string;
  periodIndex: number;
  year: number;
  churchName: string;
  churchCity: string;
  churchCnpj: string;
  pixPayload: string;
  suggestedAmount?: number;
  formattedAmount?: string;
  txId: string;
  viaBadge: "VIA DA TESOURARIA" | "VIA DO OFERTANTE / DIZIMISTA" | "DUPLA VIA";
}

const MONTHS_NAMES = [
  "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
  "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro",
];

const CARNE_CATEGORIES: {
  value: CarneCategory;
  label: string;
  shortTag: string;
  defaultTitle: string;
  defaultVerse: string;
  suggestions?: string[];
}[] = [
  {
    value: "dizimos-ofertas",
    label: "Dízimos e Ofertas (Padrão)",
    shortTag: "DÍZIMOS / OFERTAS",
    defaultTitle: "DÍZIMOS E OFERTAS",
    defaultVerse: '"Deus ama ao que dá com alegria." - 2 Co 9:7',
  },
  {
    value: "campanha",
    label: "Campanha Especial / Propósito",
    shortTag: "CAMPANHA",
    defaultTitle: "CAMPANHA ESPECIAL",
    defaultVerse: '"Tudo quanto fizerdes, fazei-o de todo o coração, como ao Senhor." - Cl 3:23',
    suggestions: [
      "Campanha de Construção do Templo",
      "Campanha de Missões",
      "Campanha do Alimento / Ação Social",
      "Campanha de Evangelismo",
      "Propósito de Fé / Primícias",
    ],
  },
  {
    value: "departamento",
    label: "Mensalidade / Contribuição de Departamento",
    shortTag: "DEPARTAMENTO",
    defaultTitle: "MENSALIDADE DE DEPARTAMENTO",
    defaultVerse: '"Servi uns aos outros conforme o dom que cada um recebeu." - 1 Pe 4:10',
    suggestions: [
      "Círculo de Oração",
      "UFEBRAC",
      "Mocidade / Jovens",
      "Departamento Infantil",
      "União de Varões",
      "Grupo de Louvor / Coral",
      "Escola Bíblica Dominical (EBD)",
      "Departamento de Missões",
    ],
  },
  {
    value: "construcao",
    label: "Obras, Construção & Reforma do Templo",
    shortTag: "OBRAS / REFORMA",
    defaultTitle: "CARNÊ DE OBRAS & REFORMA",
    defaultVerse: '"Edificarei a minha igreja..." - Mt 16:18',
    suggestions: [
      "Reforma Geral do Templo",
      "Compra de Terreno / Sede",
      "Climatização & Equipamentos de Som",
      "Mobiliário / Bancos do Santuário",
    ],
  },
  {
    value: "missoes",
    label: "Missões, Evangelismo & Obra Social",
    shortTag: "MISSÕES",
    defaultTitle: "CARNÊ MISSIONÁRIO",
    defaultVerse: '"Ide por todo o mundo e pregai o evangelho." - Mc 16:15',
    suggestions: [
      "Sustento Missionário Mensal",
      "Cruzada Evangelística",
      "Projeto Cesta Básica / Ação Social",
    ],
  },
  {
    value: "evento",
    label: "Eventos, Congressos, Retiros & Festividades",
    shortTag: "EVENTO",
    defaultTitle: "EVENTOS & CONGRESSOS",
    defaultVerse: '"Oh! Quão bom e quão suave é que os irmãos vivam em união." - Sl 133:1',
    suggestions: [
      "Congresso Anual da Igreja",
      "Aniversário do Círculo de Oração",
      "Encontro / Retiro de Jovens",
      "Conferência de Casais / Família",
      "Almoço / Jantar Beneficente",
    ],
  },
  {
    value: "personalizado",
    label: "Personalizado (Escrita Livre)",
    shortTag: "PERSONALIZADO",
    defaultTitle: "CONTRIBUIÇÃO ESPECIAL",
    defaultVerse: '"Honra ao Senhor com os teus bens..." - Pv 3:9',
  },
];

const BG_COLOR_PRESETS = [
  { label: "Branco Puro", value: "#ffffff" },
  { label: "Creme / Pergaminho", value: "#fffdf5" },
  { label: "Verde Suave", value: "#f0fdf4" },
  { label: "Azul Celeste", value: "#f0f9ff" },
  { label: "Dourado Claro", value: "#fefce8" },
  { label: "Lavanda Suave", value: "#f5f3ff" },
  { label: "Rosa Claro", value: "#fff1f2" },
  { label: "Cinza Neve", value: "#f1f5f9" },
];

const ACCENT_COLOR_PRESETS = [
  { label: "Verde Igreja", value: "#065f46" },
  { label: "Azul Marinho", value: "#1e3a8a" },
  { label: "Bordô Clássico", value: "#881337" },
  { label: "Âmbar / Ouro", value: "#92400e" },
  { label: "Roxo Real", value: "#5b21b6" },
  { label: "Preto Oficial", value: "#0f172a" },
];

const SIZE_PRESETS: Record<
  Exclude<SizePresetKey, "custom">,
  { label: string; widthMm: number; heightMm: number; columns: number; gapMm: number; fontScale: number }
> = {
  padrao: { label: "Padrão (2 por linha • 90 x 60 mm)", widthMm: 90, heightMm: 60, columns: 2, gapMm: 6, fontScale: 100 },
  compacto: { label: "Compacto / Bolso (2 por linha • 85 x 48 mm)", widthMm: 85, heightMm: 48, columns: 2, gapMm: 5, fontScale: 90 },
  largo: { label: "Largo / Horizontal (1 por linha • 185 x 64 mm)", widthMm: 185, heightMm: 64, columns: 1, gapMm: 6, fontScale: 105 },
  grande: { label: "Grande / Envelope A5 (1 por linha • 185 x 88 mm)", widthMm: 185, heightMm: 88, columns: 1, gapMm: 7, fontScale: 115 },
  mini: { label: "Mini / Cartão (3 por linha • 60 x 46 mm)", widthMm: 60, heightMm: 46, columns: 3, gapMm: 4, fontScale: 82 },
};

function isDarkHexColor(hex: string): boolean {
  const clean = (hex || "#ffffff").replace("#", "");
  if (clean.length !== 6) return false;
  const r = parseInt(clean.substring(0, 2), 16);
  const g = parseInt(clean.substring(2, 4), 16);
  const b = parseInt(clean.substring(4, 6), 16);
  if (isNaN(r) || isNaN(g) || isNaN(b)) return false;
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance < 0.52;
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = (hex || "#065f46").replace("#", "");
  if (clean.length !== 6) return `rgba(6, 95, 70, ${alpha})`;
  const r = parseInt(clean.substring(0, 2), 16);
  const g = parseInt(clean.substring(2, 4), 16);
  const b = parseInt(clean.substring(4, 6), 16);
  if (isNaN(r) || isNaN(g) || isNaN(b)) return `rgba(6, 95, 70, ${alpha})`;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function parseCurrencyInput(raw: string): number | undefined {
  const trimmed = (raw || "").trim();
  if (!trimmed) return undefined;
  const cleaned = trimmed.replace(/[R$\s]/g, "");
  if (!cleaned) return undefined;

  let normalized = cleaned;
  if (cleaned.includes(",")) {
    normalized = cleaned.replace(/\./g, "").replace(",", ".");
  } else if (/^\d{1,3}(\.\d{3})+$/.test(cleaned)) {
    normalized = cleaned.replace(/\./g, "");
  }

  const parsed = parseFloat(normalized);
  if (isNaN(parsed) || parsed <= 0) return undefined;
  return parsed;
}

export function CarneDizimoModal({
  isOpen,
  onClose,
  members,
  churchData,
  activeBranchName = "Sede",
  activeBranchId,
}: CarneDizimoModalProps) {
  const [selectedMemberId, setSelectedMemberId] = useState<string>("all");
  const [customPersonName, setCustomPersonName] = useState<string>("");
  const [customPersonInfo, setCustomPersonInfo] = useState<string>("");

  const [targetYear, setTargetYear] = useState<number>(new Date().getFullYear());
  const [periodType, setPeriodType] = useState<PeriodSequenceType>("semestre2");
  const [installmentsCount, setInstallmentsCount] = useState<number>(6);

  // Modalidade e Flexibilidade do Carnê / Envelope
  const [docFormat, setDocFormat] = useState<DocumentFormat>("carne");
  const [carneCategory, setCarneCategory] = useState<CarneCategory>("dizimos-ofertas");
  const [dizimoOfertaOption, setDizimoOfertaOption] = useState<DizimoOfertaRefOption>("ambos");
  const [campaignOrEventName, setCampaignOrEventName] = useState<string>("");
  const [departmentName, setDepartmentName] = useState<string>("Círculo de Oração");
  const [departmentLeader, setDepartmentLeader] = useState<string>("");
  const [departmentTreasurer, setDepartmentTreasurer] = useState<string>("");
  const [customTitle, setCustomTitle] = useState<string>("CARNÊ DE CONTRIBUIÇÃO");
  const [customReferenceText, setCustomReferenceText] = useState<string>("Contribuição Voluntária");
  const [customVerseText, setCustomVerseText] = useState<string>('"Deus ama ao que dá com alegria." - 2 Co 9:7');

  // Vias do carnê
  const [viaMode, setViaMode] = useState<ViaMode>("duas-vias-picote");
  const [customSecondViaLabel, setCustomSecondViaLabel] = useState<string>("VIA DO OFERTANTE / DIZIMISTA");

  // Logo customizável para os cupons
  const [customLogoDataUrl, setCustomLogoDataUrl] = useState<string | null>(null);
  const [showLogoInBlades, setShowLogoInBlades] = useState<boolean>(true);
  const [logoSize, setLogoSize] = useState<LogoSizeOption>("media");
  const logoInputRef = useRef<HTMLInputElement>(null);

  // Borda e Estilo Visual Elegante
  const [borderWidthPx, setBorderWidthPx] = useState<number>(1.5);
  const [borderStyle, setBorderStyle] = useState<BorderStyleType>("dashed");
  const [roundedCorners, setRoundedCorners] = useState<boolean>(true);
  const [visualTheme, setVisualTheme] = useState<VisualThemeType>("elegante-faixa");

  // Pix e Valor Recebido / Previsto
  const [includePix, setIncludePix] = useState<boolean>(true);
  const [pixKeyInput, setPixKeyInput] = useState<string>(() => {
    try {
      const savedKey = localStorage.getItem(`carne_custom_pix_key_${activeBranchId || "all"}`);
      if (savedKey !== null && savedKey.trim() !== "") return savedKey;
    } catch {}
    return churchData?.pixKey || churchData?.cnpj || "51.105.484/0001-74";
  });
  const [customQrCodeDataUrl, setCustomQrCodeDataUrl] = useState<string | null>(() => {
    try {
      return localStorage.getItem(`carne_custom_qr_${activeBranchId || "all"}`) || null;
    } catch {
      return null;
    }
  });
  const qrCodeInputRef = useRef<HTMLInputElement>(null);
  const [suggestedValue, setSuggestedValue] = useState<string>("");

  // Tamanho flexível do carnê
  const [sizePreset, setSizePreset] = useState<SizePresetKey>("largo");
  const [carneWidthMm, setCarneWidthMm] = useState<number>(185);
  const [carneHeightMm, setCarneHeightMm] = useState<number>(64);
  const [columnsCount, setColumnsCount] = useState<number>(1);
  const [gridGapMm, setGridGapMm] = useState<number>(6);
  const [fontScalePct, setFontScalePct] = useState<number>(105);

  // Cores flexíveis
  const [bgColor, setBgColor] = useState<string>("#fcfdfd");
  const [accentColor, setAccentColor] = useState<string>("#065f46");
  const [pageBgColor, setPageBgColor] = useState<string>("#ffffff");

  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [isExportingPdf, setIsExportingPdf] = useState(false);

  const printAreaRef = useRef<HTMLDivElement>(null);
  const registeredLogo = useMemo(
    () => churchData?.logoDataUrl || churchData?.logo || getRegisteredChurchLogo(activeBranchId || "all"),
    [churchData, activeBranchId]
  );
  const effectiveLogo = customLogoDataUrl || registeredLogo;
  const logoPx = logoSize === "pequena" ? 20 : logoSize === "grande" ? 34 : 26;

  const pixValidation = useMemo(() => {
    return validateAndDetectPixKey(pixKeyInput, churchData?.cnpj);
  }, [pixKeyInput, churchData]);

  const activeCategoryConfig = useMemo(() => {
    return CARNE_CATEGORIES.find((c) => c.value === carneCategory) || CARNE_CATEGORIES[0];
  }, [carneCategory]);

  const isBlankCarne = selectedMemberId === "blank";
  const isCustomPerson = selectedMemberId === "custom-person";

  const selectedMember = useMemo(() => {
    if (selectedMemberId === "all" || selectedMemberId === "blank" || selectedMemberId === "custom-person") {
      return null;
    }
    return members.find((m) => m.id === selectedMemberId) || null;
  }, [selectedMemberId, members]);

  const activeSequence = useMemo(() => {
    if (periodType === "semestre1") {
      return MONTHS_NAMES.slice(0, 6).map((name, idx) => ({
        periodLabel: name,
        periodIndex: idx + 1,
      }));
    }
    if (periodType === "semestre2") {
      return MONTHS_NAMES.slice(6, 12).map((name, idx) => ({
        periodLabel: name,
        periodIndex: idx + 7,
      }));
    }
    if (periodType === "parcelas") {
      const total = Math.max(1, Math.min(24, installmentsCount || 6));
      return Array.from({ length: total }, (_, idx) => ({
        periodLabel: `Parcela ${String(idx + 1).padStart(2, "0")}/${String(total).padStart(2, "0")}`,
        periodIndex: idx + 1,
      }));
    }
    if (periodType === "avulso") {
      const total = Math.max(1, Math.min(12, installmentsCount || 2));
      return Array.from({ length: total }, (_, idx) => ({
        periodLabel: total === 1 ? "Único" : `Unidade ${String(idx + 1).padStart(2, "0")}`,
        periodIndex: idx + 1,
      }));
    }
    return MONTHS_NAMES.map((name, idx) => ({
      periodLabel: name,
      periodIndex: idx + 1,
    }));
  }, [periodType, installmentsCount]);

  const resolvedDocumentTitle = useMemo(() => {
    const prefix = docFormat === "envelope" ? "ENVELOPE" : "CARNÊ";
    switch (carneCategory) {
      case "dizimos-ofertas":
        return `${prefix} DE DÍZIMOS E OFERTAS`;
      case "campanha":
        return campaignOrEventName.trim()
          ? `${prefix} DE CAMPANHA • ${campaignOrEventName.trim().toUpperCase()}`
          : `${prefix} DE CAMPANHA ESPECIAL`;
      case "departamento":
        return departmentName.trim()
          ? `${prefix} • DEPTO: ${departmentName.trim().toUpperCase()}`
          : `${prefix} DE DEPARTAMENTO`;
      case "construcao":
        return campaignOrEventName.trim()
          ? `${prefix} DE OBRAS • ${campaignOrEventName.trim().toUpperCase()}`
          : `${prefix} DE OBRAS & REFORMA`;
      case "missoes":
        return campaignOrEventName.trim()
          ? `${prefix} MISSIONÁRIO • ${campaignOrEventName.trim().toUpperCase()}`
          : `${prefix} DE MISSÕES & EVANGELISMO`;
      case "evento":
        return campaignOrEventName.trim()
          ? `${prefix} DE EVENTO • ${campaignOrEventName.trim().toUpperCase()}`
          : `${prefix} DE EVENTOS & CONGRESSOS`;
      case "personalizado":
        return customTitle.trim() ? customTitle.trim().toUpperCase() : `${prefix} PERSONALIZADO`;
    }
  }, [docFormat, carneCategory, campaignOrEventName, departmentName, customTitle]);

  const resolvedReferenceLabel = useMemo(() => {
    switch (carneCategory) {
      case "dizimos-ofertas":
        if (dizimoOfertaOption === "dizimo") return "(X) Dízimo  ( ) Oferta";
        if (dizimoOfertaOption === "oferta") return "( ) Dízimo  (X) Oferta";
        return "( ) Dízimo  ( ) Oferta";
      case "campanha":
        return campaignOrEventName.trim()
          ? `Campanha: ${campaignOrEventName.trim()}`
          : "Campanha Especial";
      case "departamento":
        return departmentName.trim()
          ? `Mensalidade • ${departmentName.trim()}`
          : "Mensalidade de Departamento";
      case "construcao":
        return campaignOrEventName.trim()
          ? `Obras: ${campaignOrEventName.trim()}`
          : "Obras / Construção";
      case "missoes":
        return campaignOrEventName.trim()
          ? `Missões: ${campaignOrEventName.trim()}`
          : "Missões / Evangelismo";
      case "evento":
        return campaignOrEventName.trim()
          ? `Evento: ${campaignOrEventName.trim()}`
          : "Evento / Congresso";
      case "personalizado":
        return customReferenceText.trim() || "Contribuição";
    }
  }, [carneCategory, dizimoOfertaOption, campaignOrEventName, departmentName, customReferenceText]);

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 3 * 1024 * 1024) {
      toast.error("A imagem da logo deve ter no máximo 3 MB.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setCustomLogoDataUrl(reader.result);
        setShowLogoInBlades(true);
        toast.success("Logo adicionada! Ela será impressa nos cupons.");
      }
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  const handleQrCodeUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 4 * 1024 * 1024) {
      toast.error("A imagem do QR Code deve ter no máximo 4 MB.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setCustomQrCodeDataUrl(reader.result);
        setIncludePix(true);
        try {
          localStorage.setItem(`carne_custom_qr_${activeBranchId || "all"}`, reader.result);
        } catch {}
        toast.success("QR Code Pix enviado! Ele será exibido em todos os cupons.");
      }
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  const handleRemoveQrCode = () => {
    setCustomQrCodeDataUrl(null);
    try {
      localStorage.removeItem(`carne_custom_qr_${activeBranchId || "all"}`);
    } catch {}
    toast.info("QR Code enviado removido. Usando geração automática pela Chave Pix.");
  };

  const handlePixKeyChange = (val: string) => {
    setPixKeyInput(val);
    try {
      localStorage.setItem(`carne_custom_pix_key_${activeBranchId || "all"}`, val);
    } catch {}
  };

  const handleCategoryChange = (nextCategory: CarneCategory) => {
    setCarneCategory(nextCategory);
    const cfg = CARNE_CATEGORIES.find((c) => c.value === nextCategory);
    if (cfg) {
      setCustomVerseText(cfg.defaultVerse);
      if (nextCategory === "campanha" && !campaignOrEventName.trim()) {
        setCampaignOrEventName("Campanha de Construção do Templo");
      } else if (nextCategory === "construcao" && !campaignOrEventName.trim()) {
        setCampaignOrEventName("Reforma Geral do Templo");
      } else if (nextCategory === "missoes" && !campaignOrEventName.trim()) {
        setCampaignOrEventName("Sustento Missionário");
      } else if (nextCategory === "evento" && !campaignOrEventName.trim()) {
        setCampaignOrEventName("Congresso Anual");
      }
      if (nextCategory === "dizimos-ofertas") {
        setCustomSecondViaLabel("VIA DO OFERTANTE / DIZIMISTA");
      } else if (nextCategory === "departamento" || nextCategory === "evento" || nextCategory === "campanha") {
        setCustomSecondViaLabel("VIA DO CONTRIBUINTE / PARTICIPANTE");
      }
    }
  };

  const handleDocFormatChange = (nextFormat: DocumentFormat) => {
    setDocFormat(nextFormat);
    if (nextFormat === "envelope" && (sizePreset === "padrao" || sizePreset === "compacto" || sizePreset === "mini")) {
      applySizePreset("grande");
    } else if (nextFormat === "carne" && sizePreset === "grande") {
      applySizePreset(viaMode === "duas-vias-picote" ? "largo" : "padrao");
    }
  };

  const applySizePreset = (preset: SizePresetKey) => {
    setSizePreset(preset);
    if (preset === "custom") return;
    const cfg = SIZE_PRESETS[preset];
    setCarneWidthMm(cfg.widthMm);
    setCarneHeightMm(cfg.heightMm);
    setColumnsCount(cfg.columns);
    setGridGapMm(cfg.gapMm);
    setFontScalePct(cfg.fontScale);
  };

  const handleViaModeChange = (mode: ViaMode) => {
    setViaMode(mode);
    if (mode === "duas-vias-picote" && (sizePreset === "padrao" || sizePreset === "compacto" || sizePreset === "mini")) {
      applySizePreset("largo");
    } else if (mode === "duas-vias-separadas" && sizePreset === "largo") {
      applySizePreset("padrao");
    }
  };

  const handleResetCarneToBlank = () => {
    setSelectedMemberId("blank");
    setCustomPersonName("");
    setCustomPersonInfo("");
    setSuggestedValue("");
    toast.success("Carnê zerado! Nome e valor limpos para preenchimento manual.");
  };

  const handleResetVisualStyle = () => {
    setBgColor("#fcfdfd");
    setAccentColor("#065f46");
    setPageBgColor("#ffffff");
    setBorderWidthPx(1.5);
    setBorderStyle("dashed");
    setRoundedCorners(true);
    setVisualTheme("elegante-faixa");
    applySizePreset(
      docFormat === "envelope" ? "grande" : viaMode === "duas-vias-picote" ? "largo" : "padrao"
    );
    toast.info("Tamanho, borda e cores restaurados ao padrão.");
  };

  // Gera lâminas base
  const baseCarneItems = useMemo(() => {
    const churchName = churchData?.nome || "Igreja Evangélica Pentecostal O Brasil para Cristo";
    const churchCity = churchData?.cidade || "Valparaíso - SP";
    const churchCnpj = churchData?.cnpj || "51.105.484/0001-74";
    const numericAmount = parseCurrencyInput(suggestedValue);
    const formattedAmount = numericAmount
      ? `R$ ${numericAmount.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
      : undefined;

    const targetMembers = isBlankCarne
      ? [{ id: "blank", name: "", nome: "", role: "Contribuinte", matricula: "" }]
      : isCustomPerson
      ? [
          {
            id: "custom_person",
            name: customPersonName.trim() || "Contribuinte (Informar Nome)",
            nome: customPersonName.trim() || "Contribuinte (Informar Nome)",
            role: "Contribuinte",
            matricula: customPersonInfo.trim(),
          },
        ]
      : selectedMember
      ? [selectedMember]
      : members.slice(0, 4);

    return targetMembers.flatMap((mem) => {
      const memberCode = isBlankCarne
        ? ""
        : isCustomPerson
        ? customPersonInfo.trim()
        : mem.matricula || mem.id?.slice(0, 8).toUpperCase() || "MB-001";
      const cleanTxId = isBlankCarne || isCustomPerson
        ? `IG${targetYear}`
        : `IG${memberCode.replace(/[^a-zA-Z0-9]/g, "")}`;

      return activeSequence.map((seq) => {
        let pixPayload = "";
        if (includePix && pixValidation.isValid) {
          pixPayload = generatePixPayload({
            pixKey: pixKeyInput,
            merchantName: churchName.slice(0, 25),
            merchantCity: churchCity.slice(0, 15),
            amount: numericAmount,
            txId: cleanTxId,
            description: `${activeCategoryConfig.shortTag} ${seq.periodLabel}`.slice(0, 40),
          });
        }

        return {
          member: mem,
          isBlank: isBlankCarne,
          isCustomPerson,
          memberCode,
          periodLabel: seq.periodLabel,
          periodIndex: seq.periodIndex,
          year: targetYear,
          churchName,
          churchCity,
          churchCnpj,
          pixPayload,
          suggestedAmount: numericAmount,
          formattedAmount,
          txId: cleanTxId,
        };
      });
    });
  }, [
    isBlankCarne,
    isCustomPerson,
    customPersonName,
    customPersonInfo,
    selectedMember,
    members,
    activeSequence,
    targetYear,
    pixKeyInput,
    suggestedValue,
    churchData,
    includePix,
    pixValidation.isValid,
    activeCategoryConfig.shortTag,
  ]);

  // Expande conforme modo de vias para impressão/PDF
  const printBlades: CarneBladeItem[] = useMemo(() => {
    return baseCarneItems.flatMap((item): CarneBladeItem[] => {
      if (viaMode === "duas-vias-separadas") {
        return [
          {
            ...item,
            key: `${item.member.id}_${item.periodIndex}_tesouraria`,
            viaBadge: "VIA DA TESOURARIA",
          },
          {
            ...item,
            key: `${item.member.id}_${item.periodIndex}_ofertante`,
            viaBadge: "VIA DO OFERTANTE / DIZIMISTA",
          },
        ];
      }
      if (viaMode === "duas-vias-picote") {
        return [
          {
            ...item,
            key: `${item.member.id}_${item.periodIndex}_dupla`,
            viaBadge: "DUPLA VIA",
          },
        ];
      }
      return [
        {
          ...item,
          key: `${item.member.id}_${item.periodIndex}_unica`,
          viaBadge: "VIA DO OFERTANTE / DIZIMISTA",
        },
      ];
    });
  }, [baseCarneItems, viaMode]);

  // Paginação segura em folhas A4 para nunca cortar lâminas ao meio
  const paginatedPrintPages = useMemo(() => {
    const safeH = Math.max(36, Math.min(150, carneHeightMm));
    const safeGap = Math.max(2, Math.min(16, gridGapMm));
    const safeCols = Math.max(1, Math.min(3, columnsCount));

    const rowsFirst = Math.max(1, Math.floor((244 + safeGap) / (safeH + safeGap)));
    const rowsNext = Math.max(1, Math.floor((266 + safeGap) / (safeH + safeGap)));
    const firstCap = rowsFirst * safeCols;
    const nextCap = rowsNext * safeCols;

    const pages: CarneBladeItem[][] = [];
    if (printBlades.length === 0) return pages;

    pages.push(printBlades.slice(0, firstCap));
    let cursor = firstCap;
    while (cursor < printBlades.length) {
      pages.push(printBlades.slice(cursor, cursor + nextCap));
      cursor += nextCap;
    }
    return pages;
  }, [printBlades, carneHeightMm, gridGapMm, columnsCount]);

  const cardIsDark = isDarkHexColor(bgColor);
  const cardTextPrimary = cardIsDark ? "#f8fafc" : "#0f172a";
  const cardTextSecondary = cardIsDark ? "#cbd5e1" : "#475569";
  const cardDividerColor = cardIsDark ? "rgba(255,255,255,0.22)" : "#cbd5e1";
  const cardSoftBoxBg = cardIsDark ? "rgba(255,255,255,0.06)" : hexToRgba(accentColor, 0.05);
  const pageIsDark = isDarkHexColor(pageBgColor);
  const pageHeaderMuted = pageIsDark ? "#cbd5e1" : "#475569";
  const cardBorderRadius = roundedCorners ? "10px" : "0px";
  const outerBorderCss = `${borderWidthPx}px ${borderStyle} ${accentColor}`;

  const handleCopyPix = (payload: string, id: string) => {
    if (!payload) return;
    navigator.clipboard.writeText(payload);
    setCopiedCode(id);
    toast.success("Código Pix Copia e Cola copiado com sucesso!");
    setTimeout(() => setCopiedCode(null), 2500);
  };

  const handlePrintCarne = () => {
    const printArea = printAreaRef.current;
    if (!printArea) {
      toast.error("Área de impressão não encontrada.");
      return;
    }

    const memberSlug = isBlankCarne
      ? "Zerado"
      : isCustomPerson
      ? (customPersonName.trim() || "Avulso").replace(/\s+/g, "_")
      : selectedMember
      ? (selectedMember.name || selectedMember.nome || "Membro").replace(/\s+/g, "_")
      : "Igreja";
    const title = `${docFormat === "envelope" ? "Envelope" : "Carne"}_${memberSlug}_${targetYear}`;

    try {
      const winOpened = openElementInNewTabForPrint("carne-dizimo-print-area", title, { returnWindowStatus: true });
      if (winOpened) {
        toast.info("Prévia de impressão aberta! Se a janela da impressora não abrir automaticamente, clique em 'Imprimir Agora'.");
        return;
      }
      const printed = printDocument({ elementId: "carne-dizimo-print-area", title });
      if (!printed) {
        handleDownloadPdf();
      }
    } catch (e) {
      console.warn("Erro ao abrir impressão do carnê:", e);
      handleDownloadPdf();
    }
  };

  const handleDownloadPdf = async () => {
    const printArea = printAreaRef.current;
    if (!printArea) return;

    setIsExportingPdf(true);
    const memberSlug = isBlankCarne
      ? "Zerado"
      : isCustomPerson
      ? (customPersonName.trim() || "Avulso").replace(/\s+/g, "_")
      : selectedMember
      ? (selectedMember.name || selectedMember.nome || "Membro").replace(/\s+/g, "_")
      : "Igreja";
    try {
      await downloadElementAsPdf(
        printArea,
        `${docFormat === "envelope" ? "Envelope" : "Carne"}_${memberSlug}_${targetYear}.pdf`
      );
    } finally {
      setIsExportingPdf(false);
    }
  };

  const fScale = fontScalePct / 100;
  const headerChurchTitle = churchData?.nome || "Igreja Evangélica Pentecostal O Brasil para Cristo";
  const showSeparateBranchInSubtitle =
    Boolean(activeBranchName) &&
    headerChurchTitle.trim().toLowerCase() !== activeBranchName.trim().toLowerCase();

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="w-[96vw] sm:max-w-[1020px] max-h-[93vh] flex flex-col p-4 sm:p-6 overflow-hidden rounded-2xl border-emerald-900/50">
        <DialogHeader className="border-b pb-3 shrink-0">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-emerald-600/15 text-emerald-700 dark:text-emerald-400 flex items-center justify-center border border-emerald-500/30 shrink-0">
                <QrCode className="w-6 h-6" />
              </div>
              <div className="min-w-0">
                <DialogTitle className="text-lg sm:text-xl font-bold flex flex-wrap items-center gap-2 text-slate-900 dark:text-slate-100">
                  Central Flexível de Carnês & Envelopes
                  <Badge className="bg-emerald-600 text-white font-semibold text-[10px]">
                    {activeCategoryConfig.shortTag}
                  </Badge>
                  {isBlankCarne && (
                    <Badge variant="outline" className="border-amber-500 text-amber-700 dark:text-amber-300 font-semibold text-[10px]">
                      CARNÊ ZERADO
                    </Badge>
                  )}
                </DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground">
                  Canhoto separado com picote serrilhado, logo nos cupons, pessoa cadastrada ou nome livre, bordas e cores personalizadas.
                </DialogDescription>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleResetCarneToBlank}
                className="border-amber-500/70 text-amber-800 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/40 font-semibold gap-1.5 shadow-xs"
                title="Limpa membro e valor para imprimir o carnê em branco"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Zerar Carnê
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleDownloadPdf}
                disabled={isExportingPdf}
                className="border-emerald-600 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950 font-semibold gap-1.5 shadow-xs"
              >
                <Download className="w-4 h-4" />
                <span className="hidden sm:inline">Baixar</span> PDF (A4)
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={handlePrintCarne}
                className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold gap-1.5 shadow-sm"
              >
                <Printer className="w-4 h-4" />
                Imprimir (A4)
              </Button>
            </div>
          </div>
        </DialogHeader>

        {/* Corpo com Configurações e Visualização das Lâminas */}
        <div className="flex-1 overflow-y-auto space-y-4 py-2 pr-1">
          <div className="p-4 bg-slate-50 dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3.5">
            {/* 1. MODALIDADE / FINALIDADE FLEXÍVEL */}
            <div className="bg-white dark:bg-slate-950 p-3 rounded-lg border border-emerald-200 dark:border-emerald-900/60 space-y-3">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="md:col-span-2 space-y-1">
                  <Label className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                    <Tag className="w-3.5 h-3.5 text-emerald-600" />
                    Finalidade / Modalidade do Carnê ou Envelope:
                  </Label>
                  <Select value={carneCategory} onValueChange={(v: CarneCategory) => handleCategoryChange(v)}>
                    <SelectTrigger className="h-9 text-xs font-semibold">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {CARNE_CATEGORIES.map((cat) => (
                        <SelectItem key={cat.value} value={cat.value}>
                          {cat.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1">
                  <Label className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-emerald-600" />
                    Tipo de Impresso:
                  </Label>
                  <Select value={docFormat} onValueChange={(v: DocumentFormat) => handleDocFormatChange(v)}>
                    <SelectTrigger className="h-9 text-xs font-semibold">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="carne">Carnê (Talões / Parcelas)</SelectItem>
                      <SelectItem value="envelope">Envelope Personalizado</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {carneCategory === "dizimos-ofertas" && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <div className="space-y-1">
                    <Label className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                      Referente a (aparece no talão junto ao valor):
                    </Label>
                    <Select value={dizimoOfertaOption} onValueChange={(v: DizimoOfertaRefOption) => setDizimoOfertaOption(v)}>
                      <SelectTrigger className="h-8 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="ambos">( ) Dízimo  ( ) Oferta — Marcar na entrega</SelectItem>
                        <SelectItem value="dizimo">(X) Dízimo — Pré-marcado</SelectItem>
                        <SelectItem value="oferta">(X) Oferta — Pré-marcado</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                      Versículo / Frase no Talão (Editável):
                    </Label>
                    <Input
                      value={customVerseText}
                      onChange={(e) => setCustomVerseText(e.target.value)}
                      className="h-8 text-xs"
                      placeholder="Digite um versículo ou mensagem..."
                    />
                  </div>
                </div>
              )}

              {(carneCategory === "campanha" ||
                carneCategory === "construcao" ||
                carneCategory === "missoes" ||
                carneCategory === "evento") && (
                <div className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label className="text-[11px] font-bold text-slate-800 dark:text-slate-200">
                        {carneCategory === "campanha"
                          ? "Nome da Campanha:"
                          : carneCategory === "construcao"
                          ? "Nome do Projeto / Obra:"
                          : carneCategory === "missoes"
                          ? "Nome do Projeto Missionário:"
                          : "Nome do Evento / Congresso:"}
                      </Label>
                      <Input
                        value={campaignOrEventName}
                        onChange={(e) => setCampaignOrEventName(e.target.value)}
                        placeholder="Digite livremente o nome..."
                        className="h-8 text-xs font-semibold"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                        Versículo / Mensagem (Editável):
                      </Label>
                      <Input
                        value={customVerseText}
                        onChange={(e) => setCustomVerseText(e.target.value)}
                        className="h-8 text-xs"
                      />
                    </div>
                  </div>
                  {activeCategoryConfig.suggestions && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[10px] font-semibold text-muted-foreground mr-1">
                        Sugestões rápidas:
                      </span>
                      {activeCategoryConfig.suggestions.map((sug) => (
                        <button
                          key={sug}
                          type="button"
                          onClick={() => setCampaignOrEventName(sug)}
                          className={`text-[10px] px-2 py-0.5 rounded-md border transition-colors ${
                            campaignOrEventName === sug
                              ? "bg-emerald-600 text-white border-emerald-600 font-semibold"
                              : "bg-slate-50 dark:bg-slate-900 hover:bg-emerald-50 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700"
                          }`}
                        >
                          {sug}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {carneCategory === "departamento" && (
                <div className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="space-y-1">
                      <Label className="text-[11px] font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1">
                        <Users className="w-3 h-3 text-emerald-600" />
                        Nome do Departamento:
                      </Label>
                      <Input
                        value={departmentName}
                        onChange={(e) => setDepartmentName(e.target.value)}
                        placeholder="Ex: UFEBRAC, Círculo de Oração..."
                        className="h-8 text-xs font-semibold"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[11px] font-bold text-slate-800 dark:text-slate-200">
                        Líder do Departamento:
                      </Label>
                      <Input
                        value={departmentLeader}
                        onChange={(e) => setDepartmentLeader(e.target.value)}
                        placeholder="Digite o nome do(a) líder..."
                        className="h-8 text-xs"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[11px] font-bold text-slate-800 dark:text-slate-200">
                        Tesoureiro(a) do Departamento:
                      </Label>
                      <Input
                        value={departmentTreasurer}
                        onChange={(e) => setDepartmentTreasurer(e.target.value)}
                        placeholder="Digite o nome do(a) tesoureiro(a)..."
                        className="h-8 text-xs"
                      />
                    </div>
                  </div>
                  {activeCategoryConfig.suggestions && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[10px] font-semibold text-muted-foreground mr-1">
                        Departamentos:
                      </span>
                      {activeCategoryConfig.suggestions.map((sug) => (
                        <button
                          key={sug}
                          type="button"
                          onClick={() => setDepartmentName(sug)}
                          className={`text-[10px] px-2 py-0.5 rounded-md border transition-colors ${
                            departmentName === sug
                              ? "bg-emerald-600 text-white border-emerald-600 font-semibold"
                              : "bg-slate-50 dark:bg-slate-900 hover:bg-emerald-50 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700"
                          }`}
                        >
                          {sug}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {carneCategory === "personalizado" && (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <div className="space-y-1">
                    <Label className="text-[11px] font-bold text-slate-800 dark:text-slate-200">
                      Título Livre do Carnê / Envelope:
                    </Label>
                    <Input
                      value={customTitle}
                      onChange={(e) => setCustomTitle(e.target.value)}
                      placeholder="Ex: CARNÊ DA CANTINA / PROJETO X"
                      className="h-8 text-xs font-semibold"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px] font-bold text-slate-800 dark:text-slate-200">
                      Referente a (Linha de Referência):
                    </Label>
                    <Input
                      value={customReferenceText}
                      onChange={(e) => setCustomReferenceText(e.target.value)}
                      placeholder="Ex: Cota / Mensalidade / Oferta Livre"
                      className="h-8 text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                      Versículo / Observação:
                    </Label>
                    <Input
                      value={customVerseText}
                      onChange={(e) => setCustomVerseText(e.target.value)}
                      className="h-8 text-xs"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* 2. MEMBRO / PESSOA AVULSA, PARCELAMENTO, ANO E VALOR */}
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Contribuinte / Pessoa:
                  </Label>
                  <Select value={selectedMemberId} onValueChange={setSelectedMemberId}>
                    <SelectTrigger className="h-9 text-xs bg-white dark:bg-slate-950">
                      <SelectValue placeholder="Selecione ou digite um nome" />
                    </SelectTrigger>
                    <SelectContent className="max-h-64">
                      <SelectItem value="custom-person">✍️ Informar Nome da Pessoa (Livre)</SelectItem>
                      <SelectItem value="blank">📄 Carnê Zerado (Em Branco / Manual)</SelectItem>
                      <SelectItem value="all">👥 Primeiros 4 Membros (Amostra)</SelectItem>
                      {members.map((m) => (
                        <SelectItem key={m.id} value={m.id}>
                          {m.name || m.nome} ({m.role || "Membro"})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1">
                  <Label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Período / Parcelamento:
                  </Label>
                  <Select value={periodType} onValueChange={(v: PeriodSequenceType) => setPeriodType(v)}>
                    <SelectTrigger className="h-9 text-xs bg-white dark:bg-slate-950">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="semestre1">1º Semestre (Jan a Jun)</SelectItem>
                      <SelectItem value="semestre2">2º Semestre (Jul a Dez)</SelectItem>
                      <SelectItem value="anual">Ano Completo (12 Meses)</SelectItem>
                      <SelectItem value="parcelas">Parcelas Numeradas (01/N)</SelectItem>
                      <SelectItem value="avulso">Avulso / Envelopes Iguais</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {periodType === "parcelas" || periodType === "avulso" ? (
                  <div className="space-y-1">
                    <Label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      {periodType === "parcelas" ? "Qtd. Parcelas:" : "Qtd. Unidades:"}
                    </Label>
                    <Input
                      type="number"
                      min={1}
                      max={24}
                      value={installmentsCount}
                      onChange={(e) => setInstallmentsCount(Math.max(1, Math.min(24, Number(e.target.value) || 1)))}
                      className="h-9 text-xs font-bold bg-white dark:bg-slate-950"
                    />
                  </div>
                ) : (
                  <div className="space-y-1">
                    <Label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Ano de Exercício:
                    </Label>
                    <Input
                      type="number"
                      value={targetYear}
                      onChange={(e) => setTargetYear(Number(e.target.value) || new Date().getFullYear())}
                      className="h-9 text-xs font-bold bg-white dark:bg-slate-950"
                    />
                  </div>
                )}

                {(periodType === "parcelas" || periodType === "avulso") && (
                  <div className="space-y-1">
                    <Label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Ano:
                    </Label>
                    <Input
                      type="number"
                      value={targetYear}
                      onChange={(e) => setTargetYear(Number(e.target.value) || new Date().getFullYear())}
                      className="h-9 text-xs font-bold bg-white dark:bg-slate-950"
                    />
                  </div>
                )}

                <div className={`space-y-1 ${periodType === "parcelas" || periodType === "avulso" ? "" : "lg:col-span-2"}`}>
                  <Label className="text-xs font-bold text-emerald-800 dark:text-emerald-300">
                    Valor Recebido / Previsto (R$):
                  </Label>
                  <div className="relative">
                    <span className="absolute left-2.5 top-2 text-xs font-bold text-slate-400">R$</span>
                    <Input
                      placeholder="Ex: 25,00 (ou vazio p/ preencher à mão)"
                      value={suggestedValue}
                      onChange={(e) => setSuggestedValue(e.target.value)}
                      className="h-9 text-xs pl-8 font-semibold bg-white dark:bg-slate-950"
                    />
                  </div>
                </div>
              </div>

              {/* Campos extras quando usuário escolhe Informar Nome da Pessoa */}
              {isCustomPerson && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-white dark:bg-slate-950 p-3 rounded-lg border border-emerald-300 dark:border-emerald-800">
                  <div className="space-y-1">
                    <Label className="text-xs font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
                      <UserPen className="w-3.5 h-3.5" />
                      Nome da Pessoa que Sairá nos Carnês:
                    </Label>
                    <Input
                      value={customPersonName}
                      onChange={(e) => setCustomPersonName(e.target.value)}
                      placeholder="Ex: Maria Aparecida da Silva"
                      className="h-8 text-xs font-semibold"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Telefone / Matrícula / Observação (Opcional):
                    </Label>
                    <Input
                      value={customPersonInfo}
                      onChange={(e) => setCustomPersonInfo(e.target.value)}
                      placeholder="Ex: (18) 99999-0000 ou Congregada"
                      className="h-8 text-xs"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* 3. CONTROLE DE VIAS E LOGO NOS CUPONS */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-emerald-600" />
                  Controle de Vias & Canhoto:
                </Label>
                <Select value={viaMode} onValueChange={(v: ViaMode) => handleViaModeChange(v)}>
                  <SelectTrigger className="h-9 text-xs bg-white dark:bg-slate-950">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="duas-vias-picote">
                      Canhoto + Frente c/ Picote Serrilhado ✂
                    </SelectItem>
                    <SelectItem value="duas-vias-separadas">
                      2 Vias Separadas (Tesouraria + Contribuinte)
                    </SelectItem>
                    <SelectItem value="uma-via-dizimista">
                      1 Via Única (Somente Via do Contribuinte)
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                  <Scissors className="w-3.5 h-3.5 text-emerald-600" />
                  Identificação da Via da Frente:
                </Label>
                <Select value={customSecondViaLabel} onValueChange={setCustomSecondViaLabel}>
                  <SelectTrigger className="h-9 text-xs bg-white dark:bg-slate-950">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="VIA DO OFERTANTE / DIZIMISTA">Via do Ofertante / Dizimista</SelectItem>
                    <SelectItem value="VIA DO DIZIMISTA">Via do Dizimista</SelectItem>
                    <SelectItem value="VIA DO OFERTANTE">Via do Ofertante</SelectItem>
                    <SelectItem value="VIA DO CONTRIBUINTE / PARTICIPANTE">Via do Contribuinte / Participante</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {/* Adicionar / Gerenciar Logo para os Cupons */}
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <ImagePlus className="w-3.5 h-3.5 text-emerald-600" />
                    Logo nos Cupons:
                  </span>
                  <span className="flex items-center gap-1.5 text-[11px] font-normal">
                    <Switch
                      checked={showLogoInBlades}
                      onCheckedChange={setShowLogoInBlades}
                      id="show-logo-switch"
                    />
                    <label htmlFor="show-logo-switch" className="cursor-pointer">
                      {showLogoInBlades ? "Visível" : "Oculta"}
                    </label>
                  </span>
                </Label>
                <div className="flex items-center gap-2 bg-white dark:bg-slate-950 border rounded-md px-2 h-9">
                  {effectiveLogo && (
                    <img
                      src={effectiveLogo}
                      alt="Logo Cupom"
                      className="w-6 h-6 object-contain rounded border border-slate-200 bg-white shrink-0"
                    />
                  )}
                  <input
                    ref={logoInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/svg+xml"
                    onChange={handleLogoUpload}
                    className="hidden"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => logoInputRef.current?.click()}
                    className="h-6 text-[11px] px-2 gap-1"
                  >
                    <ImagePlus className="w-3 h-3" />
                    {customLogoDataUrl ? "Trocar Logo" : "Adicionar Logo"}
                  </Button>
                  {customLogoDataUrl && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setCustomLogoDataUrl(null)}
                      title="Voltar para a logo padrão da igreja"
                      className="h-6 text-[10px] px-1.5 text-rose-600 hover:text-rose-700"
                    >
                      <Trash2 className="w-3 h-3" />
                    </Button>
                  )}
                  <Select value={logoSize} onValueChange={(v: LogoSizeOption) => setLogoSize(v)}>
                    <SelectTrigger className="h-6 text-[10px] w-[78px] ml-auto">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="pequena">Peq.</SelectItem>
                      <SelectItem value="media">Méd.</SelectItem>
                      <SelectItem value="grande">Grd.</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </div>

            {/* 4. TAMANHO, BORDA, ESTILO ELEGANTE & CORES DE FUNDO */}
            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-3">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <span className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                  <Maximize2 className="w-3.5 h-3.5 text-emerald-600" />
                  Tamanho, Borda, Estilo Elegante & Cores (Flexível)
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handleResetVisualStyle}
                  className="h-7 text-[11px] text-slate-600 dark:text-slate-300 hover:text-slate-900"
                >
                  Restaurar Padrão Visual
                </Button>
              </div>

              {/* Medidas */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 bg-white dark:bg-slate-950 p-3 rounded-lg border">
                <div className="lg:col-span-2 space-y-1">
                  <Label className="text-[11px] font-semibold">Modelo / Tamanho Rápido:</Label>
                  <Select value={sizePreset} onValueChange={(v: SizePresetKey) => applySizePreset(v)}>
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {Object.entries(SIZE_PRESETS).map(([k, cfg]) => (
                        <SelectItem key={k} value={k}>
                          {cfg.label}
                        </SelectItem>
                      ))}
                      <SelectItem value="custom">⚙️ Personalizado (Medidas Livres)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1">
                  <Label className="text-[11px] font-semibold">Largura (mm):</Label>
                  <Input
                    type="number"
                    min={50}
                    max={195}
                    value={carneWidthMm}
                    onChange={(e) => {
                      setCarneWidthMm(Math.max(50, Math.min(195, Number(e.target.value) || 90)));
                      setSizePreset("custom");
                    }}
                    className="h-8 text-xs font-mono"
                  />
                </div>

                <div className="space-y-1">
                  <Label className="text-[11px] font-semibold">Altura (mm):</Label>
                  <Input
                    type="number"
                    min={36}
                    max={140}
                    value={carneHeightMm}
                    onChange={(e) => {
                      setCarneHeightMm(Math.max(36, Math.min(140, Number(e.target.value) || 60)));
                      setSizePreset("custom");
                    }}
                    className="h-8 text-xs font-mono"
                  />
                </div>

                <div className="space-y-1">
                  <Label className="text-[11px] font-semibold">Por Linha (A4):</Label>
                  <Select
                    value={String(columnsCount)}
                    onValueChange={(val) => {
                      setColumnsCount(Number(val));
                      setSizePreset("custom");
                    }}
                  >
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="1">1 por linha</SelectItem>
                      <SelectItem value="2">2 por linha</SelectItem>
                      <SelectItem value="3">3 por linha</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1">
                  <Label className="text-[11px] font-semibold">Fonte ({fontScalePct}%):</Label>
                  <Select
                    value={String(fontScalePct)}
                    onValueChange={(val) => {
                      setFontScalePct(Number(val));
                      setSizePreset("custom");
                    }}
                  >
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="82">Compacta (82%)</SelectItem>
                      <SelectItem value="90">Pequena (90%)</SelectItem>
                      <SelectItem value="100">Normal (100%)</SelectItem>
                      <SelectItem value="105">Média (105%)</SelectItem>
                      <SelectItem value="115">Grande (115%)</SelectItem>
                      <SelectItem value="120">Extra (120%)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {/* Borda (Largura & Estilo) + Acabamento Elegante */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 bg-white dark:bg-slate-950 p-3 rounded-lg border">
                <div className="space-y-1">
                  <Label className="text-[11px] font-semibold">Estilo da Borda Externa:</Label>
                  <Select value={borderStyle} onValueChange={(v: BorderStyleType) => setBorderStyle(v)}>
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="dashed">Serrilhada / Tracejada (- - -)</SelectItem>
                      <SelectItem value="dotted">Pontilhada (• • • •)</SelectItem>
                      <SelectItem value="solid">Linha Direta / Contínua (───)</SelectItem>
                      <SelectItem value="double">Borda Dupla Clássica (═══)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1">
                  <Label className="text-[11px] font-semibold">Largura / Espessura da Borda:</Label>
                  <Select
                    value={String(borderWidthPx)}
                    onValueChange={(v) => setBorderWidthPx(Number(v))}
                  >
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="0.5">Ultrafina (0.5 px)</SelectItem>
                      <SelectItem value="1">Fina (1 px)</SelectItem>
                      <SelectItem value="1.5">Padrão (1.5 px)</SelectItem>
                      <SelectItem value="2">Média (2 px)</SelectItem>
                      <SelectItem value="3">Larga (3 px)</SelectItem>
                      <SelectItem value="4">Destaque (4 px)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1">
                  <Label className="text-[11px] font-semibold">Estilo Visual do Cupom:</Label>
                  <Select value={visualTheme} onValueChange={(v: VisualThemeType) => setVisualTheme(v)}>
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="elegante-faixa">✨ Elegante c/ Faixa Superior</SelectItem>
                      <SelectItem value="classico-moldura">🏛️ Clássico Editorial (Suave)</SelectItem>
                      <SelectItem value="minimalista">📄 Minimalista (Econômico em Tinta)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1">
                  <Label className="text-[11px] font-semibold">Cantos do Cupom:</Label>
                  <Select
                    value={roundedCorners ? "rounded" : "square"}
                    onValueChange={(v) => setRoundedCorners(v === "rounded")}
                  >
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="rounded">Arredondados (Elegante)</SelectItem>
                      <SelectItem value="square">Retos (Corte Reto)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {/* Seletores Flexíveis de Cor */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 bg-white dark:bg-slate-950 p-3 rounded-lg border">
                <div className="space-y-1.5">
                  <Label className="text-[11px] font-semibold flex items-center gap-1.5">
                    <Palette className="w-3.5 h-3.5 text-emerald-600" />
                    Cor de Fundo do Talão:
                  </Label>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {BG_COLOR_PRESETS.map((c) => (
                      <button
                        key={c.value}
                        type="button"
                        onClick={() => setBgColor(c.value)}
                        title={c.label}
                        className={`w-6 h-6 rounded-full border transition-transform ${
                          bgColor.toLowerCase() === c.value.toLowerCase()
                            ? "ring-2 ring-emerald-600 scale-110 border-slate-900"
                            : "border-slate-300 hover:scale-105"
                        }`}
                        style={{ backgroundColor: c.value }}
                      />
                    ))}
                    <label className="flex items-center gap-1 text-[10px] font-mono border rounded-md px-1.5 py-0.5 cursor-pointer bg-slate-50 dark:bg-slate-900">
                      <input
                        type="color"
                        value={bgColor}
                        onChange={(e) => setBgColor(e.target.value)}
                        className="w-4 h-4 p-0 border-0 bg-transparent cursor-pointer"
                        title="Escolher qualquer cor de fundo"
                      />
                      <span>{bgColor.toUpperCase()}</span>
                    </label>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-[11px] font-semibold">Cor da Borda e Cabeçalho:</Label>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {ACCENT_COLOR_PRESETS.map((c) => (
                      <button
                        key={c.value}
                        type="button"
                        onClick={() => setAccentColor(c.value)}
                        title={c.label}
                        className={`w-6 h-6 rounded-full border transition-transform ${
                          accentColor.toLowerCase() === c.value.toLowerCase()
                            ? "ring-2 ring-offset-1 ring-slate-900 scale-110 border-white"
                            : "border-slate-300 hover:scale-105"
                        }`}
                        style={{ backgroundColor: c.value }}
                      />
                    ))}
                    <label className="flex items-center gap-1 text-[10px] font-mono border rounded-md px-1.5 py-0.5 cursor-pointer bg-slate-50 dark:bg-slate-900">
                      <input
                        type="color"
                        value={accentColor}
                        onChange={(e) => setAccentColor(e.target.value)}
                        className="w-4 h-4 p-0 border-0 bg-transparent cursor-pointer"
                        title="Escolher qualquer cor de borda/destaque"
                      />
                      <span>{accentColor.toUpperCase()}</span>
                    </label>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-[11px] font-semibold">Cor de Fundo da Folha (A4):</Label>
                  <div className="flex items-center gap-2 flex-wrap">
                    {[
                      { label: "Branco", value: "#ffffff" },
                      { label: "Creme", value: "#fefce8" },
                      { label: "Verde Suave", value: "#ecfdf5" },
                      { label: "Azul Suave", value: "#eff6ff" },
                    ].map((c) => (
                      <button
                        key={c.value}
                        type="button"
                        onClick={() => setPageBgColor(c.value)}
                        title={c.label}
                        className={`w-6 h-6 rounded-full border transition-transform ${
                          pageBgColor.toLowerCase() === c.value.toLowerCase()
                            ? "ring-2 ring-emerald-600 scale-110 border-slate-900"
                            : "border-slate-300 hover:scale-105"
                        }`}
                        style={{ backgroundColor: c.value }}
                      />
                    ))}
                    <label className="flex items-center gap-1 text-[10px] font-mono border rounded-md px-1.5 py-0.5 cursor-pointer bg-slate-50 dark:bg-slate-900">
                      <input
                        type="color"
                        value={pageBgColor}
                        onChange={(e) => setPageBgColor(e.target.value)}
                        className="w-4 h-4 p-0 border-0 bg-transparent cursor-pointer"
                        title="Escolher qualquer cor de fundo da folha"
                      />
                      <span>{pageBgColor.toUpperCase()}</span>
                    </label>
                  </div>
                </div>
              </div>
            </div>

            {/* 5. SEÇÃO PIX */}
            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-3">
              <div className="bg-white dark:bg-slate-950 p-3 rounded-lg border space-y-3">
                <div className="flex items-center gap-3">
                  <Switch
                    id="include-pix-switch"
                    checked={includePix}
                    onCheckedChange={setIncludePix}
                  />
                  <div>
                    <Label htmlFor="include-pix-switch" className="text-xs font-bold text-slate-900 dark:text-slate-100 cursor-pointer">
                      Incluir Chave Pix e QR Code no Carnê
                    </Label>
                    <p className="text-[11px] text-muted-foreground">
                      {includePix
                        ? "Informe a Chave Pix e/ou faça upload do QR Code do seu banco para exibir nos cupons."
                        : "Modo Tradicional ativado: talões com valor recebido, referência e visto da tesouraria."}
                    </p>
                  </div>
                </div>

                {includePix && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <div className="space-y-1">
                      <Label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                        Chave Pix da Igreja:
                      </Label>
                      <Input
                        value={pixKeyInput}
                        onChange={(e) => handlePixKeyChange(e.target.value)}
                        placeholder="Digite CNPJ, CPF, E-mail, Celular ou Chave Aleatória"
                        className={`h-9 text-xs font-mono bg-white dark:bg-slate-900 ${
                          pixValidation.isValid || customQrCodeDataUrl
                            ? "border-emerald-500 text-emerald-800 dark:text-emerald-300"
                            : "border-rose-400 text-rose-700"
                        }`}
                      />
                      <p className="text-[10px] text-muted-foreground">
                        Exibida para cópia e usada para gerar o QR Code automático quando não houver imagem enviada.
                      </p>
                    </div>

                    <div className="space-y-1">
                      <Label className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                        <QrCode className="w-3.5 h-3.5 text-emerald-600" />
                        Upload do QR Code Pix (Imagem):
                      </Label>
                      <div className="flex items-center gap-2 bg-slate-50 dark:bg-slate-900 border rounded-md px-2.5 h-9">
                        {customQrCodeDataUrl ? (
                          <img
                            src={customQrCodeDataUrl}
                            alt="QR Code Pix"
                            className="w-7 h-7 object-contain rounded border border-emerald-300 bg-white shrink-0"
                          />
                        ) : (
                          <div className="w-7 h-7 rounded border border-dashed border-slate-300 bg-white dark:bg-slate-950 flex items-center justify-center shrink-0">
                            <QrCode className="w-4 h-4 text-slate-400" />
                          </div>
                        )}
                        <input
                          ref={qrCodeInputRef}
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/svg+xml"
                          onChange={handleQrCodeUpload}
                          className="hidden"
                        />
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => qrCodeInputRef.current?.click()}
                          className="h-7 text-[11px] px-2.5 gap-1.5 font-semibold"
                        >
                          <ImagePlus className="w-3.5 h-3.5 text-emerald-600" />
                          {customQrCodeDataUrl ? "Trocar QR Code" : "Fazer Upload do QR Code"}
                        </Button>
                        {customQrCodeDataUrl && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={handleRemoveQrCode}
                            title="Remover QR Code enviado e voltar para geração automática"
                            className="h-7 text-[11px] px-2 text-rose-600 hover:text-rose-700 hover:bg-rose-50 ml-auto gap-1"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Remover
                          </Button>
                        )}
                      </div>
                      <p className="text-[10px] text-muted-foreground">
                        {customQrCodeDataUrl
                          ? "QR Code personalizado ativo! Será impresso no lugar do código automático."
                          : "Opcional: envie a imagem PNG/JPG do QR Code do banco da igreja."}
                      </p>
                    </div>
                  </div>
                )}
              </div>

              {includePix && (
                customQrCodeDataUrl ? (
                  <div className="p-3 rounded-lg text-xs flex items-center justify-between gap-2 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300/80 text-emerald-900 dark:text-emerald-200">
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                      <div>
                        <span className="font-bold mr-1">✓ QR Code Pix Enviado:</span>
                        <span>
                          A imagem do QR Code enviada será exibida em todos os cupons do carnê
                          {pixKeyInput.trim() ? ` • Chave Pix: ${pixKeyInput.trim()}` : ""}.
                        </span>
                      </div>
                    </div>
                    <Badge
                      variant="outline"
                      className="bg-emerald-100 text-emerald-800 border-emerald-400 font-bold shrink-0 text-[10px]"
                    >
                      QR CODE ENVIADO
                    </Badge>
                  </div>
                ) : (
                  <div className={`p-3 rounded-lg text-xs flex items-center justify-between gap-2 transition-all ${
                    pixValidation.isValid
                      ? "bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300/80 text-emerald-900 dark:text-emerald-200"
                      : "bg-rose-50 dark:bg-rose-950/40 border border-rose-300/80 text-rose-900 dark:text-rose-200"
                  }`}>
                    <div className="flex items-center gap-2">
                      {pixValidation.isValid ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                      ) : (
                        <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                      )}
                      <div>
                        <span className="font-bold mr-1">
                          {pixValidation.isValid ? "✓ Chave Pix Válida & Conferida:" : "Atenção:"}
                        </span>
                        <span>{pixValidation.message}</span>
                        {pixValidation.isValid && pixValidation.bankName && (
                          <div className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 mt-0.5">
                            Instituição: {pixValidation.bankName} • Tipo: {pixValidation.typeLabel}
                          </div>
                        )}
                      </div>
                    </div>

                    <Badge
                      variant="outline"
                      className={
                        pixValidation.isValid
                          ? "bg-emerald-100 text-emerald-800 border-emerald-400 font-bold shrink-0 text-[10px]"
                          : "bg-rose-100 text-rose-800 border-rose-400 font-bold shrink-0 text-[10px]"
                      }
                    >
                      {pixValidation.isValid ? "QR CODE ATIVO" : "QR CODE BLOQUEADO"}
                    </Badge>
                  </div>
                )
              )}
            </div>
          </div>

          {/* Grid de Visualização das Lâminas do Carnê na Tela */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between text-xs font-semibold text-muted-foreground px-1 gap-2">
              <span className="min-w-0">
                Prévia ({printBlades.length} {printBlades.length === 1 ? "lâmina" : "lâminas"} • {paginatedPrintPages.length} {paginatedPrintPages.length === 1 ? "folha A4" : "folhas A4"} • {carneWidthMm}x{carneHeightMm}mm • Borda {borderWidthPx}px):
              </span>
              <span className="text-[11px] font-semibold text-right" style={{ color: accentColor }}>
                {resolvedDocumentTitle}
              </span>
            </div>

            <div
              className="grid gap-3.5 p-3 rounded-xl border border-slate-200 dark:border-slate-800"
              style={{
                backgroundColor: pageBgColor,
                gridTemplateColumns:
                  columnsCount === 1
                    ? "minmax(0, 1fr)"
                    : columnsCount === 3
                    ? "repeat(auto-fit, minmax(220px, 1fr))"
                    : "repeat(auto-fit, minmax(300px, 1fr))",
              }}
            >
              {printBlades.map((item) => {
                const isCopied = copiedCode === item.key;
                const badgeLabel =
                  item.viaBadge === "VIA DO OFERTANTE / DIZIMISTA"
                    ? customSecondViaLabel
                    : item.viaBadge;

                if (viaMode === "duas-vias-picote") {
                  return (
                    <div
                      key={item.key}
                      className="shadow-xs flex flex-col justify-between overflow-hidden"
                      style={{
                        backgroundColor: bgColor,
                        border: outerBorderCss,
                        borderRadius: cardBorderRadius,
                        color: cardTextPrimary,
                        minHeight: `${Math.max(175, Math.round(carneHeightMm * 2.95))}px`,
                      }}
                    >
                      <div
                        className="h-full flex-1"
                        style={{
                          display: "grid",
                          gridTemplateColumns: "37% 20px minmax(0, 1fr)",
                        }}
                      >
                        {/* 1ª VIA: CANHOTO TESOURARIA (SEPARADO) */}
                        <div className="p-3 flex flex-col justify-between">
                          <div>
                            <div
                              className="flex items-center justify-between gap-1 px-2 py-1 rounded mb-2"
                              style={{
                                backgroundColor:
                                  visualTheme === "elegante-faixa" ? accentColor : cardSoftBoxBg,
                                color: visualTheme === "elegante-faixa" ? "#ffffff" : accentColor,
                                borderBottom:
                                  visualTheme === "elegante-faixa" ? "none" : `1px solid ${cardDividerColor}`,
                              }}
                            >
                              <span className="text-[9px] font-extrabold uppercase tracking-wide">
                                1ª VIA • CANHOTO
                              </span>
                              <span className="text-[9.5px] font-bold">
                                {item.periodLabel}/{item.year}
                              </span>
                            </div>

                            <div className="flex items-center gap-1.5 mb-1.5">
                              {showLogoInBlades && effectiveLogo && (
                                <img
                                  src={effectiveLogo}
                                  alt="Logo"
                                  style={{ width: `${Math.max(16, logoPx - 6)}px`, height: `${Math.max(16, logoPx - 6)}px` }}
                                  className="object-contain rounded bg-white p-0.5 border border-slate-200 shrink-0"
                                />
                              )}
                              <div className="min-w-0">
                                <div className="text-[9.5px] font-extrabold uppercase truncate" style={{ color: accentColor }}>
                                  {resolvedDocumentTitle}
                                </div>
                                <div className="text-[8.5px] truncate" style={{ color: cardTextSecondary }}>
                                  {activeBranchName || item.churchName}
                                </div>
                              </div>
                            </div>

                            <div
                              className="p-2 rounded-md space-y-1"
                              style={{
                                backgroundColor: visualTheme === "minimalista" ? "transparent" : cardSoftBoxBg,
                                border: visualTheme === "minimalista" ? "none" : `1px solid ${cardDividerColor}`,
                              }}
                            >
                              {item.isBlank ? (
                                <div className="space-y-1.5 text-[10.5px]" style={{ color: cardTextSecondary }}>
                                  <div>Nome: ______________________</div>
                                  <div>Mat./Tel: ____________________</div>
                                </div>
                              ) : (
                                <div>
                                  <div className="text-[8.5px] uppercase font-bold" style={{ color: cardTextSecondary }}>
                                    Contribuinte:
                                  </div>
                                  <div className="text-xs font-extrabold leading-tight">{item.member.name || item.member.nome}</div>
                                  {item.memberCode && (
                                    <div className="text-[9.5px] mt-0.5" style={{ color: cardTextSecondary }}>
                                      {item.isCustomPerson ? "Info:" : "Matrícula:"} <strong>{item.memberCode}</strong>
                                    </div>
                                  )}
                                </div>
                              )}

                              {carneCategory === "departamento" && (
                                <div className="pt-1 border-t border-dotted text-[9px] space-y-0.5" style={{ borderColor: cardDividerColor, color: cardTextSecondary }}>
                                  <div>Líder: <strong style={{ color: cardTextPrimary }}>{departmentLeader || "______________"}</strong></div>
                                  <div>Tesoureiro(a): <strong style={{ color: cardTextPrimary }}>{departmentTreasurer || "______________"}</strong></div>
                                </div>
                              )}
                            </div>
                          </div>

                          <div className="pt-2 mt-2 border-t border-dashed text-[9.5px] space-y-0.5" style={{ borderColor: cardDividerColor, color: cardTextSecondary }}>
                            <div className="font-semibold truncate" style={{ color: cardTextPrimary }}>
                              Ref.: {resolvedReferenceLabel}
                            </div>
                            <div className="flex items-center justify-between gap-1 flex-wrap">
                              <span>Data: ___/___/{item.year}</span>
                              <span className="font-extrabold" style={{ color: accentColor }}>
                                {item.formattedAmount || "R$ _______"}
                              </span>
                            </div>
                            <div>Visto Tesouraria: ____________</div>
                          </div>
                        </div>

                        {/* CANAL SERRILHADO DE RECORTE (SEPARAÇÃO DO CANHOTO E FOLHA DA FRENTE) */}
                        <div className="relative flex flex-col items-center justify-between py-1 select-none">
                          <span className="text-[11px] leading-none" style={{ color: accentColor }} title="Recorte aqui">
                            ✂
                          </span>
                          <div
                            className="flex-1 my-1"
                            style={{
                              width: 0,
                              borderLeft: `1.5px dashed ${accentColor}`,
                            }}
                          />
                          <span
                            className="text-[7px] font-extrabold uppercase tracking-widest"
                            style={{
                              color: accentColor,
                              writingMode: "vertical-rl",
                              transform: "rotate(180deg)",
                              opacity: 0.75,
                            }}
                          >
                            RECORTE AQUI
                          </span>
                          <div
                            className="flex-1 my-1"
                            style={{
                              width: 0,
                              borderLeft: `1.5px dashed ${accentColor}`,
                            }}
                          />
                          <span className="text-[11px] leading-none" style={{ color: accentColor }}>
                            ✂
                          </span>
                        </div>

                        {/* 2ª VIA: FOLHA DA FRENTE (OFERTANTE / DIZIMISTA) */}
                        <div className="p-3 flex flex-col justify-between">
                          <div>
                            {/* Cabeçalho elegante com Logo */}
                            <div
                              className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md mb-2"
                              style={{
                                backgroundColor:
                                  visualTheme === "elegante-faixa" ? accentColor : cardSoftBoxBg,
                                color: visualTheme === "elegante-faixa" ? "#ffffff" : cardTextPrimary,
                                border:
                                  visualTheme === "elegante-faixa" ? "none" : `1px solid ${cardDividerColor}`,
                              }}
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                {showLogoInBlades && effectiveLogo && (
                                  <img
                                    src={effectiveLogo}
                                    alt="Logo"
                                    style={{ width: `${logoPx}px`, height: `${logoPx}px` }}
                                    className="object-contain rounded bg-white p-0.5 shrink-0"
                                  />
                                )}
                                <div className="min-w-0">
                                  <div
                                    className="text-[10px] font-black uppercase truncate"
                                    style={{ color: visualTheme === "elegante-faixa" ? "#ffffff" : accentColor }}
                                  >
                                    {resolvedDocumentTitle}
                                  </div>
                                  <div className="text-[8.5px] opacity-90 truncate">
                                    {activeBranchName || item.churchName}
                                  </div>
                                </div>
                              </div>

                              <div className="text-right shrink-0">
                                <div
                                  className="text-[8px] font-extrabold uppercase px-1.5 py-0.5 rounded"
                                  style={{
                                    backgroundColor:
                                      visualTheme === "elegante-faixa" ? "rgba(255,255,255,0.2)" : accentColor,
                                    color: "#ffffff",
                                  }}
                                >
                                  2ª VIA • {customSecondViaLabel}
                                </div>
                                <div
                                  className="text-[10px] font-black mt-0.5"
                                  style={{ color: visualTheme === "elegante-faixa" ? "#ffffff" : accentColor }}
                                >
                                  {item.periodLabel} / {item.year}
                                </div>
                              </div>
                            </div>

                            <div className="flex items-stretch justify-between gap-2.5 my-1.5">
                              <div
                                className="flex-1 p-2 rounded-md flex flex-col justify-center space-y-1"
                                style={{
                                  backgroundColor: visualTheme === "minimalista" ? "transparent" : cardSoftBoxBg,
                                  border: visualTheme === "minimalista" ? "none" : `1px solid ${cardDividerColor}`,
                                }}
                              >
                                {item.isBlank ? (
                                  <div className="space-y-1.5 text-[11px]" style={{ color: cardTextSecondary }}>
                                    <div>Contribuinte: ________________________</div>
                                    <div>Matrícula / Tel: ______________________</div>
                                  </div>
                                ) : (
                                  <>
                                    <div className="text-[8.5px] uppercase font-bold" style={{ color: cardTextSecondary }}>
                                      Contribuinte / Participante:
                                    </div>
                                    <div className="text-sm font-extrabold leading-tight">{item.member.name || item.member.nome}</div>
                                    {item.memberCode && (
                                      <div className="text-[10.5px]" style={{ color: cardTextSecondary }}>
                                        {item.isCustomPerson ? "Info:" : "Matrícula:"} <strong style={{ color: cardTextPrimary }}>{item.memberCode}</strong>
                                      </div>
                                    )}
                                  </>
                                )}
                                {carneCategory === "departamento" && (
                                  <div className="text-[10px] pt-0.5 space-y-0.5" style={{ color: cardTextSecondary }}>
                                    <div>Líder: <strong style={{ color: cardTextPrimary }}>{departmentLeader || "______________"}</strong> • Tesoureiro(a): <strong style={{ color: cardTextPrimary }}>{departmentTreasurer || "______________"}</strong></div>
                                  </div>
                                )}
                                <p className="text-[9.5px] italic pt-0.5" style={{ color: accentColor }}>
                                  {customVerseText}
                                </p>
                              </div>

                              <div
                                className="flex flex-col items-center justify-center p-2 rounded-lg border bg-white text-slate-900 shrink-0"
                                style={{ borderColor: accentColor, minWidth: "88px" }}
                              >
                                {includePix && (customQrCodeDataUrl || pixValidation.isValid) ? (
                                  <>
                                    {customQrCodeDataUrl ? (
                                      <img
                                        src={customQrCodeDataUrl}
                                        alt="QR Code Pix"
                                        className="w-[56px] h-[56px] object-contain"
                                      />
                                    ) : (
                                      <QRCodeSVG value={item.pixPayload} size={56} level="M" />
                                    )}
                                    <span className="text-[7px] font-bold mt-0.5 uppercase" style={{ color: accentColor }}>
                                      {item.formattedAmount ? `PIX ${item.formattedAmount}` : "PIX CONCILIADO"}
                                    </span>
                                  </>
                                ) : (
                                  <div className="text-center space-y-1">
                                    <span className="text-[7.5px] font-black block uppercase" style={{ color: accentColor }}>
                                      {activeCategoryConfig.shortTag}
                                    </span>
                                    <span className="text-[8.5px] font-semibold block">
                                      {carneCategory === "dizimos-ofertas" ? resolvedReferenceLabel : "Valor Recebido:"}
                                    </span>
                                    <span className="text-[11px] font-black block pt-1 border-t border-slate-200" style={{ color: accentColor }}>
                                      {item.formattedAmount || "R$ ________"}
                                    </span>
                                  </div>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="border-t pt-2 mt-1 flex flex-wrap items-center justify-between gap-2 text-[10px]" style={{ borderColor: cardDividerColor }}>
                            <div style={{ color: cardTextSecondary }}>
                              Ref.: <strong style={{ color: cardTextPrimary }}>{resolvedReferenceLabel}</strong>
                              {includePix && pixKeyInput.trim() ? (
                                <span> • Chave Pix: <strong className="font-mono" style={{ color: cardTextPrimary }}>{pixKeyInput.trim()}</strong></span>
                              ) : (
                                <span> • Visto {carneCategory === "departamento" ? "Tesoureiro(a)" : "Tesouraria"}: __________</span>
                              )}
                            </div>
                            <div className="flex items-center gap-2 font-bold" style={{ color: cardTextPrimary }}>
                              <span>Valor Recebido: <span style={{ color: accentColor }}>{item.formattedAmount || "R$ ________"}</span></span>
                              {includePix && (item.pixPayload || pixKeyInput.trim()) && (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  onClick={() => handleCopyPix(item.pixPayload || pixKeyInput.trim(), item.key)}
                                  className="h-6 text-[10px] gap-1 px-2"
                                >
                                  {isCopied ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                                  {isCopied ? "Copiado!" : "Copiar Pix"}
                                </Button>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                }

                return (
                  <div
                    key={item.key}
                    className="p-3.5 shadow-xs flex flex-col justify-between transition-all"
                    style={{
                      backgroundColor: bgColor,
                      border: outerBorderCss,
                      borderRadius: cardBorderRadius,
                      color: cardTextPrimary,
                      minHeight: `${Math.max(170, Math.round(carneHeightMm * 2.85))}px`,
                    }}
                  >
                    <div>
                      {/* Cabeçalho elegante com Logo */}
                      <div
                        className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md mb-2"
                        style={{
                          backgroundColor:
                            visualTheme === "elegante-faixa" ? accentColor : cardSoftBoxBg,
                          color: visualTheme === "elegante-faixa" ? "#ffffff" : cardTextPrimary,
                          border:
                            visualTheme === "elegante-faixa" ? "none" : `1px solid ${cardDividerColor}`,
                        }}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          {showLogoInBlades && effectiveLogo ? (
                            <img
                              src={effectiveLogo}
                              alt="Logo"
                              style={{ width: `${logoPx}px`, height: `${logoPx}px` }}
                              className="object-contain rounded bg-white p-0.5 shrink-0"
                            />
                          ) : (
                            <Building2
                              className="w-5 h-5 shrink-0"
                              style={{ color: visualTheme === "elegante-faixa" ? "#ffffff" : accentColor }}
                            />
                          )}
                          <div className="min-w-0">
                            <h4
                              className="text-[10.5px] font-black uppercase tracking-tight truncate"
                              style={{ color: visualTheme === "elegante-faixa" ? "#ffffff" : accentColor }}
                            >
                              {resolvedDocumentTitle}
                            </h4>
                            <div className="text-[9.5px] opacity-90 truncate">
                              {activeBranchName || item.churchName}
                            </div>
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <span
                            className="inline-block text-[8px] font-extrabold uppercase px-1.5 py-0.5 rounded"
                            style={{
                              backgroundColor:
                                visualTheme === "elegante-faixa"
                                  ? "rgba(255,255,255,0.22)"
                                  : item.viaBadge === "VIA DA TESOURARIA"
                                  ? accentColor
                                  : "transparent",
                              color:
                                visualTheme === "elegante-faixa"
                                  ? "#ffffff"
                                  : item.viaBadge === "VIA DA TESOURARIA"
                                  ? "#ffffff"
                                  : accentColor,
                              border:
                                visualTheme === "elegante-faixa" ? "none" : `1px solid ${accentColor}`,
                            }}
                          >
                            {badgeLabel}
                          </span>
                          <div
                            className="text-[10px] font-black mt-0.5"
                            style={{ color: visualTheme === "elegante-faixa" ? "#ffffff" : accentColor }}
                          >
                            {item.periodLabel} / {item.year}
                          </div>
                        </div>
                      </div>

                      {/* Corpo estruturado */}
                      <div className="grid grid-cols-3 gap-2.5 items-stretch my-2">
                        <div
                          className="col-span-2 p-2 rounded-md flex flex-col justify-center space-y-1"
                          style={{
                            backgroundColor: visualTheme === "minimalista" ? "transparent" : cardSoftBoxBg,
                            border: visualTheme === "minimalista" ? "none" : `1px solid ${cardDividerColor}`,
                          }}
                        >
                          <span className="text-[9.5px] uppercase font-bold block" style={{ color: cardTextSecondary }}>
                            {item.isBlank ? "Contribuinte / Participante:" : "Contribuinte:"}
                          </span>
                          {item.isBlank ? (
                            <div className="space-y-1.5 pt-0.5 text-xs" style={{ color: cardTextPrimary }}>
                              <div className="border-b border-dashed pb-0.5" style={{ borderColor: cardDividerColor }}>
                                Nome: __________________________________
                              </div>
                              <div className="border-b border-dashed pb-0.5 text-[11px]" style={{ borderColor: cardDividerColor }}>
                                Matrícula / Tel: _________________________
                              </div>
                            </div>
                          ) : (
                            <>
                              <span className="text-sm font-extrabold block leading-tight">
                                {item.member.name || item.member.nome}
                              </span>
                              <div className="flex items-center gap-2 text-[10.5px] pt-0.5" style={{ color: cardTextSecondary }}>
                                {item.memberCode && (
                                  <span>
                                    {item.isCustomPerson ? "Info:" : "Matrícula:"}{" "}
                                    <strong style={{ color: cardTextPrimary }}>{item.memberCode}</strong>
                                  </span>
                                )}
                                {!item.isCustomPerson && (
                                  <Badge variant="outline" className="text-[9px] py-0 px-1.5" style={{ borderColor: cardDividerColor, color: cardTextPrimary }}>
                                    {item.member.role || "Membro"}
                                  </Badge>
                                )}
                              </div>
                            </>
                          )}

                          {carneCategory === "departamento" && (
                            <div className="text-[10px] pt-1 space-y-0.5" style={{ color: cardTextSecondary }}>
                              <div>Líder: <strong style={{ color: cardTextPrimary }}>{departmentLeader || "____________________"}</strong></div>
                              <div>Tesoureiro(a): <strong style={{ color: cardTextPrimary }}>{departmentTreasurer || "____________________"}</strong></div>
                            </div>
                          )}

                          <p className="text-[9.5px] italic pt-0.5" style={{ color: accentColor }}>
                            {customVerseText}
                          </p>
                        </div>

                        <div className="flex flex-col items-center justify-center p-2 bg-white rounded-xl border text-slate-900" style={{ borderColor: accentColor }}>
                          {includePix && (customQrCodeDataUrl || pixValidation.isValid) ? (
                            <>
                              {customQrCodeDataUrl ? (
                                <img
                                  src={customQrCodeDataUrl}
                                  alt="QR Code Pix"
                                  className="w-[58px] h-[58px] object-contain"
                                />
                              ) : (
                                <QRCodeSVG value={item.pixPayload} size={58} level="M" />
                              )}
                              <span className="text-[8px] font-bold mt-1 uppercase" style={{ color: accentColor }}>
                                {item.formattedAmount ? `PIX ${item.formattedAmount}` : "PIX CONCILIADO"}
                              </span>
                            </>
                          ) : (
                            <div className="text-center py-1 px-1 space-y-1 w-full">
                              <Wallet className="w-4 h-4 mx-auto opacity-80" style={{ color: accentColor }} />
                              <span className="text-[8px] font-black block uppercase" style={{ color: accentColor }}>
                                {activeCategoryConfig.shortTag}
                              </span>
                              <span className="text-[8.5px] text-slate-800 block font-semibold leading-tight">
                                {carneCategory === "dizimos-ofertas" ? resolvedReferenceLabel : "Valor Recebido:"}
                              </span>
                              <span className="text-[10.5px] font-extrabold block pt-0.5 border-t border-slate-200" style={{ color: accentColor }}>
                                {item.formattedAmount || "R$ ________"}
                              </span>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="border-t pt-2 mt-1.5 space-y-1.5" style={{ borderColor: cardDividerColor }}>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px]">
                        <span style={{ color: cardTextSecondary }}>
                          Ref.: <strong style={{ color: cardTextPrimary }}>{resolvedReferenceLabel}</strong>
                        </span>
                        <span className="font-extrabold" style={{ color: cardTextPrimary }}>
                          Valor Recebido: <span style={{ color: accentColor }}>{item.formattedAmount || "R$ ____________"}</span>
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2 text-[10px]">
                        <div className="truncate" style={{ color: cardTextSecondary }}>
                          {includePix && (customQrCodeDataUrl || pixValidation.isValid) ? (
                            <span>
                              {pixKeyInput.trim() ? `Pix: ${pixKeyInput.trim()} • ` : ""}
                              ID: <strong className="font-mono" style={{ color: cardTextPrimary }}>{item.txId}</strong> • Data: ___/___/{item.year}
                            </span>
                          ) : (
                            <span>
                              Data: ___/___/{item.year} •{" "}
                              {item.viaBadge === "VIA DA TESOURARIA"
                                ? "Ass. Contribuinte: __________"
                                : carneCategory === "departamento"
                                ? "Visto Tesoureiro(a): __________"
                                : "Visto Tesouraria: __________"}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {includePix && (item.pixPayload || pixKeyInput.trim()) && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => handleCopyPix(item.pixPayload || pixKeyInput.trim(), item.key)}
                              className="h-6 text-[10px] gap-1 px-2"
                            >
                              {isCopied ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                              {isCopied ? "Copiado!" : "Copiar Pix"}
                            </Button>
                          )}

                          {!item.isBlank && (
                            <Button
                              type="button"
                              size="sm"
                              onClick={() => {
                                const valTxt = item.formattedAmount ? `\n💵 *Valor:* ${item.formattedAmount}` : "";
                                const deptTxt =
                                  carneCategory === "departamento"
                                    ? `\n👤 *Líder:* ${departmentLeader || "-"}\n💼 *Tesoureiro(a):* ${departmentTreasurer || "-"}`
                                    : "";
                                const codeTxt = item.memberCode ? ` (${item.memberCode})` : "";
                                let msg = "";
                                if (includePix && (item.pixPayload || pixKeyInput.trim())) {
                                  msg = `🕊️ *${resolvedDocumentTitle} - ${item.periodLabel.toUpperCase()}/${item.year}*
🏛 *Igreja:* ${item.churchName}
👤 *Contribuinte:* ${item.member.name || item.member.nome}${codeTxt}${deptTxt}${valTxt}
${pixKeyInput.trim() ? `🔑 *Chave Pix:* ${pixKeyInput.trim()}\n` : ""}🔒 *Identificador TXID:* ${item.txId}
${item.pixPayload ? `\n*Código Pix Copia e Cola:*\n\`\`\`${item.pixPayload}\`\`\`` : ""}

_${customVerseText}_`;
                                } else {
                                  msg = `🕊️ *${resolvedDocumentTitle} - ${item.periodLabel.toUpperCase()}/${item.year}*
🏛 *Igreja:* ${item.churchName}
👤 *Contribuinte:* ${item.member.name || item.member.nome}${codeTxt}${deptTxt}${valTxt}
📌 *Referente a:* ${resolvedReferenceLabel}
Que Deus abençoe grandemente!`;
                                }
                                window.open(`https://api.whatsapp.com/send?text=${encodeURIComponent(msg)}`, "_blank");
                              }}
                              className="h-6 text-[10px] text-white gap-1 px-2"
                              style={{ backgroundColor: accentColor }}
                            >
                              <Share2 className="w-3 h-3" />
                              WhatsApp
                            </Button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* CONTAINER DE IMPRESSÃO PROFISSIONAL A4 PAGINADO */}
        <div
          style={{
            position: "fixed",
            left: "-9999px",
            top: 0,
            width: "210mm",
            backgroundColor: pageBgColor,
            color: "#0f172a",
            zIndex: -100,
            visibility: "visible",
            fontFamily: "Arial, Helvetica, sans-serif",
          }}
        >
          <div ref={printAreaRef} id="carne-dizimo-print-area" style={{ width: "210mm", backgroundColor: pageBgColor }}>
            {paginatedPrintPages.map((pageItems, pageIdx) => (
              <div
                key={`carne_page_${pageIdx}`}
                className="print-page"
                style={{
                  width: "210mm",
                  minHeight: "297mm",
                  padding: "10mm",
                  boxSizing: "border-box",
                  backgroundColor: pageBgColor,
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "flex-start",
                }}
              >
                {/* Cabeçalho Oficial da Folha A4 */}
                {pageIdx === 0 ? (
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: "10px", borderBottom: `2px solid ${accentColor}`, paddingBottom: "6px", marginBottom: "8px" }}>
                    {showLogoInBlades && effectiveLogo && (
                      <img
                        src={effectiveLogo}
                        alt="Logo"
                        style={{ width: "30px", height: "30px", objectFit: "contain" }}
                      />
                    )}
                    <div style={{ textAlign: "center" }}>
                      <h2 style={{ fontSize: "14px", fontWeight: "900", textTransform: "uppercase", margin: 0, color: accentColor }}>
                        {headerChurchTitle}
                      </h2>
                      <div style={{ fontSize: "9.5px", fontWeight: "bold", color: cardTextPrimary, marginTop: "2px" }}>
                        {resolvedDocumentTitle} • EXERCÍCIO {targetYear}
                      </div>
                      <div style={{ fontSize: "8.5px", color: pageHeaderMuted, marginTop: "1px" }}>
                        {showSeparateBranchInSubtitle ? `${activeBranchName} • ` : ""}
                        CNPJ: {churchData?.cnpj || "51.105.484/0001-74"}
                        {carneCategory === "departamento" && (departmentLeader || departmentTreasurer)
                          ? ` • Líder: ${departmentLeader || "-"} • Tesoureiro(a): ${departmentTreasurer || "-"}`
                          : ""}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: `1px solid ${accentColor}`, paddingBottom: "4px", marginBottom: "8px", fontSize: "8.5px", color: pageHeaderMuted }}>
                    <strong style={{ color: accentColor, textTransform: "uppercase" }}>
                      {headerChurchTitle} • {resolvedDocumentTitle}
                    </strong>
                    <span>Exercício {targetYear} • Folha {pageIdx + 1} de {paginatedPrintPages.length}</span>
                  </div>
                )}

                {/* Grid flexível */}
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: `repeat(${columnsCount}, minmax(0, 1fr))`,
                    gap: `${gridGapMm}mm`,
                    justifyItems: "center",
                    alignContent: "start",
                  }}
                >
                  {pageItems.map((item) => {
                    const effectiveWidthMm =
                      columnsCount === 1
                        ? Math.min(190, carneWidthMm)
                        : columnsCount === 2
                        ? Math.min(93, carneWidthMm)
                        : Math.min(62, carneWidthMm);

                    const badgeLabel =
                      item.viaBadge === "VIA DO OFERTANTE / DIZIMISTA"
                        ? customSecondViaLabel
                        : item.viaBadge;

                    if (viaMode === "duas-vias-picote") {
                      return (
                        <div
                          key={`print_${item.key}`}
                          style={{
                            width: `${effectiveWidthMm}mm`,
                            minHeight: `${carneHeightMm}mm`,
                            border: outerBorderCss,
                            borderRadius: cardBorderRadius,
                            boxSizing: "border-box",
                            display: "grid",
                            gridTemplateColumns: "37% 18px minmax(0, 1fr)",
                            backgroundColor: bgColor,
                            color: cardTextPrimary,
                            breakInside: "avoid",
                            pageBreakInside: "avoid",
                            overflow: "hidden",
                          }}
                        >
                          {/* 1ª Via: Canhoto da Tesouraria */}
                          <div
                            style={{
                              padding: "6px 8px",
                              display: "flex",
                              flexDirection: "column",
                              justifyContent: "space-between",
                            }}
                          >
                            <div>
                              <div
                                style={{
                                  display: "flex",
                                  justifyContent: "space-between",
                                  alignItems: "center",
                                  padding: "3px 6px",
                                  borderRadius: "4px",
                                  marginBottom: "4px",
                                  backgroundColor: visualTheme === "elegante-faixa" ? accentColor : cardSoftBoxBg,
                                  color: visualTheme === "elegante-faixa" ? "#ffffff" : accentColor,
                                }}
                              >
                                <span style={{ fontSize: `${6.5 * fScale}px`, fontWeight: "900" }}>
                                  1ª VIA • CANHOTO
                                </span>
                                <span style={{ fontSize: `${7.2 * fScale}px`, fontWeight: "bold" }}>
                                  {item.periodLabel}/{item.year}
                                </span>
                              </div>

                              <div style={{ display: "flex", alignItems: "center", gap: "5px", marginBottom: "4px" }}>
                                {showLogoInBlades && effectiveLogo && (
                                  <img
                                    src={effectiveLogo}
                                    alt="Logo"
                                    style={{
                                      width: `${Math.max(15, logoPx - 7)}px`,
                                      height: `${Math.max(15, logoPx - 7)}px`,
                                      objectFit: "contain",
                                      backgroundColor: "#ffffff",
                                      borderRadius: "3px",
                                      padding: "1px",
                                      border: "1px solid #e2e8f0",
                                      flexShrink: 0,
                                    }}
                                  />
                                )}
                                <div style={{ minWidth: 0 }}>
                                  <div style={{ fontSize: `${7.2 * fScale}px`, fontWeight: "900", textTransform: "uppercase", color: accentColor }}>
                                    {resolvedDocumentTitle}
                                  </div>
                                  <div style={{ fontSize: `${6.4 * fScale}px`, color: cardTextSecondary }}>
                                    {activeBranchName || item.churchName}
                                  </div>
                                </div>
                              </div>

                              <div
                                style={{
                                  padding: "5px 6px",
                                  borderRadius: "4px",
                                  backgroundColor: visualTheme === "minimalista" ? "transparent" : cardSoftBoxBg,
                                  border: visualTheme === "minimalista" ? "none" : `1px solid ${cardDividerColor}`,
                                }}
                              >
                                {item.isBlank ? (
                                  <div style={{ fontSize: `${7.5 * fScale}px`, color: cardTextSecondary, lineHeight: 1.55 }}>
                                    <div>Nome: _____________________</div>
                                    <div>Mat./Tel: ___________________</div>
                                  </div>
                                ) : (
                                  <div>
                                    <div style={{ fontSize: `${6.3 * fScale}px`, textTransform: "uppercase", color: cardTextSecondary, fontWeight: "bold" }}>
                                      Contribuinte:
                                    </div>
                                    <div style={{ fontWeight: "900", fontSize: `${9 * fScale}px` }}>{item.member.name || item.member.nome}</div>
                                    {item.memberCode && (
                                      <div style={{ fontSize: `${6.8 * fScale}px`, color: cardTextSecondary }}>
                                        {item.isCustomPerson ? "Info:" : "Mat.:"} <strong>{item.memberCode}</strong>
                                      </div>
                                    )}
                                  </div>
                                )}
                                {carneCategory === "departamento" && (
                                  <div style={{ fontSize: `${6.5 * fScale}px`, color: cardTextSecondary, marginTop: "3px", paddingTop: "2px", borderTop: `1px dotted ${cardDividerColor}`, lineHeight: 1.35 }}>
                                    <div>Líder: <strong style={{ color: cardTextPrimary }}>{departmentLeader || "____________"}</strong></div>
                                    <div>Tesoureiro(a): <strong style={{ color: cardTextPrimary }}>{departmentTreasurer || "____________"}</strong></div>
                                  </div>
                                )}
                              </div>
                            </div>

                            <div style={{ borderTop: `1px dashed ${cardDividerColor}`, paddingTop: "3px", fontSize: `${6.8 * fScale}px`, color: cardTextSecondary, lineHeight: 1.4 }}>
                              <div style={{ fontWeight: "bold", color: cardTextPrimary }}>
                                Ref.: {resolvedReferenceLabel}
                              </div>
                              <div>
                                Valor Recebido: <strong style={{ color: accentColor }}>{item.formattedAmount || "R$ ________"}</strong>
                              </div>
                              <div>Data: ___/___/{item.year} • Visto: _______</div>
                            </div>
                          </div>

                          {/* Canal Serrilhado de Recorte (Canhoto x Folha da Frente) */}
                          <div
                            style={{
                              display: "flex",
                              flexDirection: "column",
                              alignItems: "center",
                              justifyContent: "space-between",
                              padding: "3px 0",
                            }}
                          >
                            <span style={{ fontSize: "9px", color: accentColor, lineHeight: 1 }}>✂</span>
                            <div style={{ flex: 1, width: 0, borderLeft: `1.5px dashed ${accentColor}`, margin: "2px 0" }} />
                            <span
                              style={{
                                fontSize: "5.5px",
                                fontWeight: "900",
                                color: accentColor,
                                writingMode: "vertical-rl",
                                transform: "rotate(180deg)",
                                letterSpacing: "0.8px",
                                opacity: 0.8,
                              }}
                            >
                              RECORTE
                            </span>
                            <div style={{ flex: 1, width: 0, borderLeft: `1.5px dashed ${accentColor}`, margin: "2px 0" }} />
                            <span style={{ fontSize: "9px", color: accentColor, lineHeight: 1 }}>✂</span>
                          </div>

                          {/* 2ª Via: Folha da Frente (Ofertante / Dizimista) */}
                          <div
                            style={{
                              padding: "6px 9px",
                              display: "flex",
                              flexDirection: "column",
                              justifyContent: "space-between",
                            }}
                          >
                            <div>
                              {/* Cabeçalho elegante com Logo */}
                              <div
                                style={{
                                  display: "flex",
                                  justifyContent: "space-between",
                                  alignItems: "center",
                                  padding: "4px 7px",
                                  borderRadius: "4px",
                                  marginBottom: "5px",
                                  backgroundColor: visualTheme === "elegante-faixa" ? accentColor : cardSoftBoxBg,
                                  color: visualTheme === "elegante-faixa" ? "#ffffff" : cardTextPrimary,
                                  border: visualTheme === "elegante-faixa" ? "none" : `1px solid ${cardDividerColor}`,
                                }}
                              >
                                <div style={{ display: "flex", alignItems: "center", gap: "6px", minWidth: 0 }}>
                                  {showLogoInBlades && effectiveLogo && (
                                    <img
                                      src={effectiveLogo}
                                      alt="Logo"
                                      style={{
                                        width: `${Math.round(logoPx * 0.9)}px`,
                                        height: `${Math.round(logoPx * 0.9)}px`,
                                        objectFit: "contain",
                                        backgroundColor: "#ffffff",
                                        borderRadius: "3px",
                                        padding: "1px",
                                        flexShrink: 0,
                                      }}
                                    />
                                  )}
                                  <div style={{ minWidth: 0 }}>
                                    <div style={{ fontSize: `${7.5 * fScale}px`, fontWeight: "900", textTransform: "uppercase", color: visualTheme === "elegante-faixa" ? "#ffffff" : accentColor }}>
                                      {resolvedDocumentTitle}
                                    </div>
                                    <div style={{ fontSize: `${6.5 * fScale}px`, opacity: 0.9 }}>
                                      {activeBranchName || item.churchName}
                                    </div>
                                  </div>
                                </div>

                                <div style={{ textAlign: "right", flexShrink: 0 }}>
                                  <div
                                    style={{
                                      fontSize: `${6 * fScale}px`,
                                      fontWeight: "900",
                                      padding: "1px 4px",
                                      borderRadius: "3px",
                                      backgroundColor: visualTheme === "elegante-faixa" ? "rgba(255,255,255,0.2)" : accentColor,
                                      color: "#ffffff",
                                    }}
                                  >
                                    2ª VIA • {customSecondViaLabel}
                                  </div>
                                  <div style={{ fontSize: `${7.8 * fScale}px`, fontWeight: "900", marginTop: "2px", color: visualTheme === "elegante-faixa" ? "#ffffff" : accentColor }}>
                                    {item.periodLabel} / {item.year}
                                  </div>
                                </div>
                              </div>

                              <div style={{ display: "flex", alignItems: "stretch", justifyContent: "space-between", gap: "8px", margin: "4px 0" }}>
                                <div
                                  style={{
                                    flex: 1,
                                    padding: "5px 7px",
                                    borderRadius: "4px",
                                    display: "flex",
                                    flexDirection: "column",
                                    justifyContent: "center",
                                    backgroundColor: visualTheme === "minimalista" ? "transparent" : cardSoftBoxBg,
                                    border: visualTheme === "minimalista" ? "none" : `1px solid ${cardDividerColor}`,
                                  }}
                                >
                                  {item.isBlank ? (
                                    <div style={{ fontSize: `${8 * fScale}px`, color: cardTextSecondary, lineHeight: 1.6 }}>
                                      <div>Contribuinte: _______________________</div>
                                      <div>Matrícula / Tel: _____________________</div>
                                    </div>
                                  ) : (
                                    <>
                                      <div style={{ color: cardTextSecondary, fontSize: `${6.5 * fScale}px`, textTransform: "uppercase", fontWeight: "bold" }}>
                                        Contribuinte / Participante:
                                      </div>
                                      <div style={{ fontWeight: "900", fontSize: `${10 * fScale}px` }}>{item.member.name || item.member.nome}</div>
                                      {item.memberCode && (
                                        <div style={{ fontSize: `${7.2 * fScale}px`, color: cardTextSecondary }}>
                                          {item.isCustomPerson ? "Info:" : "Matrícula:"} <strong>{item.memberCode}</strong>{" "}
                                          {includePix && pixValidation.isValid ? `• Ref: ${item.txId}` : ""}
                                        </div>
                                      )}
                                    </>
                                  )}
                                  {carneCategory === "departamento" && (
                                    <div style={{ fontSize: `${6.8 * fScale}px`, color: cardTextSecondary, marginTop: "2px" }}>
                                      Líder: <strong style={{ color: cardTextPrimary }}>{departmentLeader || "__________"}</strong> • Tesoureiro(a): <strong style={{ color: cardTextPrimary }}>{departmentTreasurer || "__________"}</strong>
                                    </div>
                                  )}
                                  <div style={{ fontSize: `${6.8 * fScale}px`, color: accentColor, fontStyle: "italic", marginTop: "3px" }}>
                                    {customVerseText}
                                  </div>
                                </div>

                                <div style={{ textAlign: "center", border: `1px solid ${accentColor}`, padding: "4px 6px", borderRadius: "6px", backgroundColor: "#ffffff", color: "#0f172a", display: "flex", flexDirection: "column", justifyContent: "center", alignItems: "center" }}>
                                  {includePix && (customQrCodeDataUrl || pixValidation.isValid) ? (
                                    <>
                                      {customQrCodeDataUrl ? (
                                        <img
                                          src={customQrCodeDataUrl}
                                          alt="QR Code Pix"
                                          style={{
                                            width: `${Math.round(46 * fScale)}px`,
                                            height: `${Math.round(46 * fScale)}px`,
                                            objectFit: "contain",
                                          }}
                                        />
                                      ) : (
                                        <QRCodeSVG value={item.pixPayload} size={Math.round(46 * fScale)} level="M" />
                                      )}
                                      <div style={{ fontSize: "6px", fontWeight: "bold", marginTop: "1px", color: accentColor }}>
                                        {item.formattedAmount ? `PIX ${item.formattedAmount}` : "PIX CONCILIADO"}
                                      </div>
                                    </>
                                  ) : (
                                    <div style={{ minWidth: "66px", padding: "3px 4px", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: "2px", backgroundColor: "#f8fafc", borderRadius: "4px" }}>
                                      <span style={{ fontSize: "6.5px", fontWeight: "bold", color: accentColor }}>{activeCategoryConfig.shortTag}</span>
                                      <span style={{ fontSize: "6.8px", fontWeight: "600", textAlign: "center" }}>
                                        {carneCategory === "dizimos-ofertas" ? resolvedReferenceLabel : "Valor Recebido:"}
                                      </span>
                                      <span style={{ fontSize: "8.5px", fontWeight: "900", color: accentColor, borderTop: "1px solid #cbd5e1", paddingTop: "2px", width: "100%", textAlign: "center" }}>
                                        {item.formattedAmount || "R$ _______"}
                                      </span>
                                    </div>
                                  )}
                                </div>
                              </div>
                            </div>

                            <div style={{ borderTop: `1px dashed ${cardDividerColor}`, paddingTop: "3px", display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: `${6.8 * fScale}px`, color: cardTextSecondary }}>
                              <div>
                                Ref.: <strong style={{ color: cardTextPrimary }}>{resolvedReferenceLabel}</strong>
                                {includePix && pixKeyInput.trim() ? ` • Pix: ${pixKeyInput.trim()}` : ""}
                              </div>
                              <div>
                                Valor Recebido: <strong style={{ color: accentColor }}>{item.formattedAmount || "R$ ________"}</strong> • Data: ___/___/{item.year}
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    }

                    return (
                      <div
                        key={`print_${item.key}`}
                        style={{
                          width: `${effectiveWidthMm}mm`,
                          minHeight: `${carneHeightMm}mm`,
                          border: outerBorderCss,
                          borderRadius: cardBorderRadius,
                          padding: "6px 8px",
                          boxSizing: "border-box",
                          display: "flex",
                          flexDirection: "column",
                          justifyContent: "space-between",
                          backgroundColor: bgColor,
                          color: cardTextPrimary,
                          breakInside: "avoid",
                          pageBreakInside: "avoid",
                        }}
                      >
                        <div
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            gap: "6px",
                            padding: "4px 6px",
                            borderRadius: "4px",
                            backgroundColor: visualTheme === "elegante-faixa" ? accentColor : cardSoftBoxBg,
                            color: visualTheme === "elegante-faixa" ? "#ffffff" : cardTextPrimary,
                            border: visualTheme === "elegante-faixa" ? "none" : `1px solid ${cardDividerColor}`,
                          }}
                        >
                          <div style={{ display: "flex", alignItems: "center", gap: "6px", minWidth: 0 }}>
                            {showLogoInBlades && effectiveLogo && (
                              <img
                                src={effectiveLogo}
                                alt="Logo"
                                style={{
                                  width: `${Math.round(logoPx * 0.9)}px`,
                                  height: `${Math.round(logoPx * 0.9)}px`,
                                  objectFit: "contain",
                                  backgroundColor: "#ffffff",
                                  borderRadius: "3px",
                                  padding: "1px",
                                  flexShrink: 0,
                                }}
                              />
                            )}
                            <div style={{ minWidth: 0 }}>
                              <div style={{ fontSize: `${7.8 * fScale}px`, fontWeight: "900", textTransform: "uppercase", color: visualTheme === "elegante-faixa" ? "#ffffff" : accentColor }}>
                                {resolvedDocumentTitle}
                              </div>
                              <div style={{ fontSize: `${6.5 * fScale}px`, opacity: 0.9 }}>
                                {showSeparateBranchInSubtitle
                                  ? `${item.churchName} • ${activeBranchName}`
                                  : item.churchName}
                              </div>
                            </div>
                          </div>

                          <div style={{ textAlign: "right", flexShrink: 0 }}>
                            <div
                              style={{
                                display: "inline-block",
                                fontSize: `${6 * fScale}px`,
                                fontWeight: "900",
                                textTransform: "uppercase",
                                padding: "1px 4px",
                                borderRadius: "3px",
                                backgroundColor:
                                  visualTheme === "elegante-faixa"
                                    ? "rgba(255,255,255,0.22)"
                                    : item.viaBadge === "VIA DA TESOURARIA"
                                    ? accentColor
                                    : "transparent",
                                color:
                                  visualTheme === "elegante-faixa"
                                    ? "#ffffff"
                                    : item.viaBadge === "VIA DA TESOURARIA"
                                    ? "#ffffff"
                                    : accentColor,
                                border: visualTheme === "elegante-faixa" ? "none" : `1px solid ${accentColor}`,
                              }}
                            >
                              {badgeLabel}
                            </div>
                            <div style={{ fontSize: `${7.8 * fScale}px`, fontWeight: "900", marginTop: "2px", color: visualTheme === "elegante-faixa" ? "#ffffff" : accentColor }}>
                              {item.periodLabel} / {item.year}
                            </div>
                          </div>
                        </div>

                        <div style={{ display: "flex", alignItems: "stretch", justifyContent: "space-between", gap: "8px", margin: "4px 0" }}>
                          <div
                            style={{
                              flex: 1,
                              padding: "5px 6px",
                              borderRadius: "4px",
                              fontSize: `${8 * fScale}px`,
                              display: "flex",
                              flexDirection: "column",
                              justifyContent: "center",
                              backgroundColor: visualTheme === "minimalista" ? "transparent" : cardSoftBoxBg,
                              border: visualTheme === "minimalista" ? "none" : `1px solid ${cardDividerColor}`,
                            }}
                          >
                            <div style={{ color: cardTextSecondary, fontSize: `${6.5 * fScale}px`, textTransform: "uppercase", fontWeight: "bold" }}>
                              {item.isBlank ? "Contribuinte / Participante:" : "Contribuinte:"}
                            </div>
                            {item.isBlank ? (
                              <div style={{ color: cardTextPrimary, fontSize: `${8 * fScale}px`, lineHeight: 1.55, marginTop: "1px" }}>
                                <div>Nome: __________________________</div>
                                <div>Mat./Tel: ________________________</div>
                              </div>
                            ) : (
                              <>
                                <div style={{ fontWeight: "900", fontSize: `${10 * fScale}px`, color: cardTextPrimary }}>
                                  {item.member.name || item.member.nome}
                                </div>
                                {item.memberCode && (
                                  <div style={{ fontSize: `${7.2 * fScale}px`, color: cardTextSecondary, marginTop: "1px" }}>
                                    {item.isCustomPerson ? "Info:" : "Matrícula:"} <strong>{item.memberCode}</strong>{" "}
                                    {includePix && pixValidation.isValid ? `• Ref: ${item.txId}` : ""}
                                  </div>
                                )}
                              </>
                            )}
                            {carneCategory === "departamento" && (
                              <div style={{ fontSize: `${6.8 * fScale}px`, color: cardTextSecondary, marginTop: "2px", lineHeight: 1.35 }}>
                                <div>Líder: <strong style={{ color: cardTextPrimary }}>{departmentLeader || "__________________"}</strong></div>
                                <div>Tesoureiro(a): <strong style={{ color: cardTextPrimary }}>{departmentTreasurer || "__________________"}</strong></div>
                              </div>
                            )}
                            <div style={{ fontSize: `${6.8 * fScale}px`, color: accentColor, fontStyle: "italic", marginTop: "2px" }}>
                              {customVerseText}
                            </div>
                          </div>

                          <div style={{ textAlign: "center", border: `1px solid ${accentColor}`, padding: "4px 5px", borderRadius: "6px", backgroundColor: "#ffffff", color: "#0f172a", display: "flex", flexDirection: "column", justifyContent: "center", alignItems: "center" }}>
                            {includePix && (customQrCodeDataUrl || pixValidation.isValid) ? (
                              <>
                                {customQrCodeDataUrl ? (
                                  <img
                                    src={customQrCodeDataUrl}
                                    alt="QR Code Pix"
                                    style={{
                                      width: `${Math.round(50 * fScale)}px`,
                                      height: `${Math.round(50 * fScale)}px`,
                                      objectFit: "contain",
                                    }}
                                  />
                                ) : (
                                  <QRCodeSVG value={item.pixPayload} size={Math.round(50 * fScale)} level="M" />
                                )}
                                <div style={{ fontSize: "6px", fontWeight: "bold", marginTop: "2px", color: accentColor }}>
                                  {item.formattedAmount ? `PIX ${item.formattedAmount}` : "PIX CONCILIADO"}
                                </div>
                              </>
                            ) : (
                              <div style={{ minWidth: "70px", padding: "3px 4px", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: "2px", backgroundColor: "#f8fafc", borderRadius: "4px" }}>
                                <span style={{ fontSize: "6.5px", fontWeight: "bold", color: accentColor, textTransform: "uppercase" }}>
                                  {activeCategoryConfig.shortTag}
                                </span>
                                <span style={{ fontSize: "7px", color: "#0f172a", fontWeight: "600", textAlign: "center" }}>
                                  {carneCategory === "dizimos-ofertas" ? resolvedReferenceLabel : "Valor Recebido:"}
                                </span>
                                <span style={{ fontSize: "8.5px", fontWeight: "900", color: accentColor, borderTop: "1px solid #cbd5e1", paddingTop: "2px", width: "100%", textAlign: "center" }}>
                                  {item.formattedAmount || "R$ ________"}
                                </span>
                              </div>
                            )}
                          </div>
                        </div>

                        <div style={{ borderTop: `1px dashed ${cardDividerColor}`, paddingTop: "4px", fontSize: `${7 * fScale}px`, color: cardTextSecondary, lineHeight: 1.4 }}>
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "2px" }}>
                            <span>
                              Ref.: <strong style={{ color: cardTextPrimary }}>{resolvedReferenceLabel}</strong>
                            </span>
                            <span style={{ fontWeight: "900", color: cardTextPrimary }}>
                              Valor Recebido: <strong style={{ color: accentColor }}>{item.formattedAmount || "R$ ___________"}</strong>
                            </span>
                          </div>
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                            <span>
                              {includePix && (customQrCodeDataUrl || pixValidation.isValid)
                                ? (pixKeyInput.trim() ? `Pix: ${pixKeyInput.trim()}` : `ID: ${item.txId}`)
                                : item.viaBadge === "VIA DA TESOURARIA"
                                ? "Ass. Contribuinte: ____________"
                                : carneCategory === "departamento"
                                ? "Visto Tesoureiro(a): ____________"
                                : "Visto Tesouraria: ____________"}
                            </span>
                            <span>Data: ____/____/{item.year}</span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>

        <DialogFooter className="border-t pt-3 flex flex-col sm:flex-row items-center justify-between gap-2">
          <span className="text-[11px] text-muted-foreground flex items-center gap-1">
            <HelpCircle className="w-3.5 h-3.5 text-emerald-600" />
            {includePix
              ? "Chaves Pix válidas geram QR Code com identificação individual (TXID) para conciliação no extrato bancário."
              : "Canhoto separado por linha serrilhada ✂, logo nos cupons, bordas configuráveis e nome livre."}
          </span>
          <Button variant="outline" onClick={onClose} className="text-xs">
            Fechar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
