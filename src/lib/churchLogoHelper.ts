/**
 * Utilitário central para recuperação e renderização do Logo Oficial da Igreja,
 * cabeçalhos timbrados seguros com contenção de margem e assinaturas para relatórios (jsPDF).
 */
import type { jsPDF } from "jspdf"
import { isDemoSession, getDemoChurchName } from "./demoSandbox"

export const DEFAULT_OFFICIAL_CHURCH_LOGO = `data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80"><rect x="4" y="4" width="72" height="72" rx="16" fill="%230c2854"/><path d="M40 16 V56 M26 30 H54" stroke="%23cca028" stroke-width="6" stroke-linecap="round"/><path d="M22 60 H58" stroke="%23ffffff" stroke-width="4" stroke-linecap="round" opacity="0.85"/></svg>`;

export const DEFAULT_DEMO_CHURCH_LOGO = `data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 80"><rect x="4" y="8" width="64" height="64" rx="14" fill="%230f172a"/><path d="M36 20 V60 M22 34 H50" stroke="%23cca028" stroke-width="6" stroke-linecap="round"/><text x="78" y="34" font-family="sans-serif" font-size="13" font-weight="bold" fill="%230f172a">IGREJA</text><text x="78" y="54" font-family="sans-serif" font-size="14" font-weight="900" fill="%23059669">MODELO</text></svg>`;

const LEGACY_BRASIL_CRISTO_MARKER = "Igreja</text><text";

/**
 * Detecta se uma URL de logo é apenas um placeholder/fallback padrão do código
 * (ex: o SVG antigo 'Igreja Brasil CRISTO' ou placeholders genéricos), para nunca
 * sobrescrever o logotipo real configurado em Parâmetros.
 */
export function isFallbackDefaultLogo(url: string | null | undefined): boolean {
  if (!url || typeof url !== "string") return true;
  const trimmed = url.trim();
  if (!trimmed) return true;
  if (trimmed === DEFAULT_OFFICIAL_CHURCH_LOGO || trimmed === DEFAULT_DEMO_CHURCH_LOGO) {
    return true;
  }
  if (trimmed.startsWith("data:image/svg+xml")) {
    if (
      trimmed.includes(LEGACY_BRASIL_CRISTO_MARKER) ||
      (trimmed.includes("Brasil") && trimmed.includes("CRISTO")) ||
      (trimmed.includes("IGREJA") && trimmed.includes("MODELO"))
    ) {
      return true;
    }
  }
  return false;
}

export function getRegisteredChurchLogo(activeBranchId?: string): string {
  const defaultFallback = isDemoSession() ? DEFAULT_DEMO_CHURCH_LOGO : DEFAULT_OFFICIAL_CHURCH_LOGO;
  try {
    if (typeof window === "undefined" || !window.localStorage) {
      return defaultFallback;
    }

    // 1. Tenta da congregação ativa se informada (somente se for um logo real cadastrado)
    if (activeBranchId && activeBranchId !== "sede" && activeBranchId !== "all") {
      const branchRaw = localStorage.getItem(`churchConfig_${activeBranchId}`);
      if (branchRaw) {
        try {
          const parsed = JSON.parse(branchRaw);
          const logo = parsed.logoDataUrl || parsed.logoUrl || parsed.logo;
          if (logo && typeof logo === "string" && !isFallbackDefaultLogo(logo)) {
            return logo;
          }
        } catch {}
      }
    }

    // 2. Tenta da configuração global da Igreja / Parâmetros (Sede)
    const globalRaw = localStorage.getItem("churchConfig");
    if (globalRaw) {
      try {
        const parsed = JSON.parse(globalRaw);
        const logo = parsed.logoDataUrl || parsed.logoUrl || parsed.logo;
        if (logo && typeof logo === "string" && !isFallbackDefaultLogo(logo)) {
          return logo;
        }
      } catch {}
    }

    // 3. Tenta chaves diretas salvas
    const directCandidates = [
      localStorage.getItem("churchLogoDataUrl"),
      localStorage.getItem("church_logo"),
      localStorage.getItem("churchLogo")
    ];
    for (const candidate of directCandidates) {
      if (candidate && typeof candidate === "string" && !isFallbackDefaultLogo(candidate)) {
        return candidate;
      }
    }

    // 4. Varre qualquer outra congregação cadastrada que tenha logo real salvo
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith("churchConfig_")) {
        try {
          const raw = localStorage.getItem(k);
          if (raw) {
            const p = JSON.parse(raw);
            const l = p.logoDataUrl || p.logoUrl || p.logo;
            if (l && typeof l === "string" && !isFallbackDefaultLogo(l)) {
              return l;
            }
          }
        } catch {}
      }
    }

    // 5. Tenta do banco de logos personalizados armazenados
    const logosRaw = localStorage.getItem("churchLogos");
    if (logosRaw) {
      try {
        const parsed = JSON.parse(logosRaw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const active = parsed.find((l: any) => l.active && !isFallbackDefaultLogo(l?.dataUrl)) ||
            parsed.find((l: any) => !isFallbackDefaultLogo(l?.dataUrl));
          if (active?.dataUrl && typeof active.dataUrl === "string") {
            return active.dataUrl;
          }
        }
      } catch {}
    }
  } catch (err) {
    console.warn("Erro ao buscar logo da igreja:", err);
  }

  // Fallback institucional padrão quando nenhum logo foi carregado em Parâmetros
  return defaultFallback;
}

/**
 * Insere com segurança o logotipo da igreja em um documento jsPDF.
 * Retorna true se a imagem foi adicionada com sucesso.
 */
export function drawChurchLogoInPdf(
  doc: jsPDF,
  logoUrl: string | null | undefined,
  x: number,
  y: number,
  width: number,
  height: number,
  activeBranchId?: string
): boolean {
  const registered = getRegisteredChurchLogo(activeBranchId);
  const effective =
    logoUrl && !isFallbackDefaultLogo(logoUrl)
      ? logoUrl
      : registered;
  if (!effective || typeof effective !== "string") {
    return false;
  }

  try {
    const lower = effective.toLowerCase();
    if (
      lower.startsWith("data:image/png") ||
      lower.startsWith("data:image/jpeg") ||
      lower.startsWith("data:image/jpg") ||
      lower.startsWith("data:image/webp")
    ) {
      let format = "PNG";
      if (lower.startsWith("data:image/jpeg") || lower.startsWith("data:image/jpg")) {
        format = "JPEG";
      } else if (lower.startsWith("data:image/webp")) {
        format = "WEBP";
      }
      doc.addImage(effective, format, x, y, width, height, undefined, "FAST");
      return true;
    }
  } catch (err) {
    console.warn("Aviso ao desenhar logo da igreja no PDF:", err);
  }
  return false;
}

export interface ChurchReportHeaderOptions {
  title: string
  subtitle?: string
  churchData?: any
  activeBranchId?: string
  activeBranchName?: string
  leftMargin?: number
  rightMargin?: number
  topY?: number
}

/**
 * Desenha o cabeçalho oficial institucional em jsPDF com reajuste automático
 * de tamanho de fonte e quebra de linhas, GARANTINDO que o nome da igreja e
 * os dados NUNCA ultrapassem a margem direita da folha A4 (Anexo 1).
 */
export function drawSafeChurchReportHeader(
  doc: jsPDF,
  options: ChurchReportHeaderOptions
): { nextY: number; lineY: number } {
  const leftMargin = options.leftMargin ?? 14
  const rightMargin = options.rightMargin ?? 14
  const topY = options.topY ?? 10
  const pageWidth = doc.internal.pageSize.getWidth() // 210mm
  const maxRightX = pageWidth - rightMargin // 196mm

  const isDemo = isDemoSession();
  const rawChurchName = options.churchData?.nome || (isDemo ? getDemoChurchName() : "IGREJA EVANGÉLICA PENTECOSTAL O BRASIL PARA CRISTO");
  const branchLabel = options.activeBranchName || "Sede"
  const address = options.churchData?.endereco
    ? `${options.churchData.endereco}${options.churchData?.cidade ? ` - ${options.churchData.cidade}` : ""}`
    : (isDemo ? (options.churchData?.cidade || "Modo Demonstração") : "Valparaíso - SP")
  const cnpj = options.churchData?.cnpj ? `CNPJ: ${options.churchData.cnpj}` : ""

  const explicitLogo = options.churchData?.logoDataUrl;
  const logoUrl =
    explicitLogo && !isFallbackDefaultLogo(explicitLogo)
      ? explicitLogo
      : getRegisteredChurchLogo(options.activeBranchId);
  let textX = leftMargin
  let logoAdded = false;

  // Desenha logo se disponível
  if (logoUrl) {
    const logoW = 20
    const logoH = 18
    const added = drawChurchLogoInPdf(doc, logoUrl, leftMargin, topY, logoW, logoH, options.activeBranchId)
    if (added) {
      textX = leftMargin + logoW + 4 // 38mm
      logoAdded = true;
    }
  }

  const maxTextWidth = maxRightX - textX // ~158mm

  // 1ª Linha: Nome limpo da igreja + congregação
  let cleanChurchName = rawChurchName.replace(/\s*-\s*(2ª|1ª|\d+ª)?\s*congrega[çc][ãa]o/gi, "").trim()
  let mainHeader = cleanChurchName.toUpperCase()
  if (branchLabel && branchLabel !== "Sede" && branchLabel !== "all") {
    mainHeader = `${mainHeader} - ${branchLabel.toUpperCase()}`
  }

  // Ajuste inteligente da fonte para não ultrapassar a margem à direita
  doc.setFont("helvetica", "bold")
  let headerFontSize = 11.5
  doc.setFontSize(headerFontSize)
  while (doc.getTextWidth(mainHeader) > maxTextWidth && headerFontSize > 8) {
    headerFontSize -= 0.5
    doc.setFontSize(headerFontSize)
  }

  doc.setTextColor(0, 0, 0)
  if (doc.getTextWidth(mainHeader) > maxTextWidth) {
    // Se ainda for muito longo mesmo em 8pt, quebra em linhas elegantes
    const lines = doc.splitTextToSize(mainHeader, maxTextWidth)
    doc.text(lines, textX, topY + 4, { lineHeightFactor: 1.15 })
  } else {
    doc.text(mainHeader, textX, topY + 4.5)
  }

  // 2ª Linha: Endereço e CNPJ
  const addressLine = `${address}${cnpj ? ` | ${cnpj}` : ""}`
  doc.setFont("helvetica", "normal")
  let subFontSize = 8
  doc.setFontSize(subFontSize)
  while (doc.getTextWidth(addressLine) > maxTextWidth && subFontSize > 6.5) {
    subFontSize -= 0.5
    doc.setFontSize(subFontSize)
  }
  doc.setTextColor(60, 60, 60)
  if (doc.getTextWidth(addressLine) > maxTextWidth) {
    const addressLines = doc.splitTextToSize(addressLine, maxTextWidth)
    doc.text(addressLines, textX, topY + 10.5, { lineHeightFactor: 1.15 })
  } else {
    doc.text(addressLine, textX, topY + 10.5)
  }

  // Linhas divisórias timbradas A4 (preto sólido + cinza sutil)
  const lineY = logoAdded ? topY + 20 : topY + 16
  doc.setDrawColor(0, 0, 0)
  doc.setLineWidth(0.6)
  doc.line(leftMargin, lineY, maxRightX, lineY)

  doc.setDrawColor(180, 180, 180)
  doc.setLineWidth(0.2)
  doc.line(leftMargin, lineY + 1, maxRightX, lineY + 1)

  // Título e Subtítulo do Relatório
  let currentY = lineY + 7
  doc.setFont("helvetica", "bold")
  doc.setFontSize(11)
  doc.setTextColor(0, 0, 0)
  doc.text(options.title, leftMargin, currentY, { maxWidth: pageWidth - 2 * leftMargin })

  if (options.subtitle) {
    currentY += 5
    doc.setFont("helvetica", "normal")
    doc.setFontSize(8.5)
    doc.setTextColor(60, 60, 60)
    doc.text(options.subtitle, leftMargin, currentY, { maxWidth: pageWidth - 2 * leftMargin })
  }

  return {
    nextY: currentY + 6,
    lineY: lineY
  }
}

/**
 * Desenha o bloco padrão e elegante de assinaturas do Pastor e do Tesoureiro
/**
 * Insere imagem de assinatura digital com segurança no PDF
 */
function drawDigitalSignatureInPdf(
  doc: jsPDF,
  dataUrl: string | undefined | null,
  centerX: number,
  lineY: number,
  maxWidth = 36,
  maxHeight = 12
): boolean {
  if (!dataUrl || typeof dataUrl !== "string" || !dataUrl.startsWith("data:image")) {
    return false
  }
  try {
    let format = "PNG"
    if (dataUrl.startsWith("data:image/jpeg") || dataUrl.startsWith("data:image/jpg")) {
      format = "JPEG"
    } else if (dataUrl.startsWith("data:image/webp")) {
      format = "WEBP"
    }
    const x = centerX - (maxWidth / 2)
    const y = lineY - maxHeight - 1
    doc.addImage(dataUrl, format, x, y, maxWidth, maxHeight, undefined, "FAST")
    return true
  } catch (err) {
    console.warn("Aviso ao desenhar assinatura digital no PDF:", err)
    return false
  }
}

/**
 * Desenha o bloco oficial de assinaturas dos responsáveis (Pastor, Tesoureiro(a), etc.)
 * de acordo com os parâmetros do sistema (Parametros.tsx / churchConfig).
 * Suporta assinaturas digitais quando cadastradas e 2 ou 3 signatários.
 */
export function drawFinancialReportSignatures(
  doc: jsPDF,
  churchConfig?: any,
  preferredY?: number,
  options?: {
    closingDate?: string
    showClosingDate?: boolean
    city?: string
    branchId?: string
  }
): number {
  const footerLimit = 276 // Limite seguro antes da linha do rodapé (283mm)

  // Carrega fallback direto do módulo Parâmetros (localStorage) se algum campo vier omitido
  let paramFallback: any = {};
  try {
    const rawGlobal = typeof window !== "undefined" ? localStorage.getItem("churchConfig") : null;
    if (rawGlobal) paramFallback = { ...JSON.parse(rawGlobal) };
    if (options?.branchId && options.branchId !== "all" && options.branchId !== "sede" && typeof window !== "undefined") {
      const rawBranch = localStorage.getItem(`churchConfig_${options.branchId}`);
      if (rawBranch) {
        const parsedBranch = JSON.parse(rawBranch);
        for (const [k, v] of Object.entries(parsedBranch)) {
          if (v !== "" && v !== null && v !== undefined) paramFallback[k] = v;
        }
      }
    }
  } catch {
    // fallback silencioso
  }

  // Monta a lista de responsáveis conforme os parâmetros do sistema
  interface Signatory {
    name: string
    cargo: string
    signatureUrl?: string
  }

  const signatories: Signatory[] = []

  // 1. Pastor Titular / Presidente / Local (sempre priorizando Parâmetros)
  const pastorName =
    churchConfig?.pastorTitular?.trim() ||
    churchConfig?.pastorLocal?.trim() ||
    churchConfig?.pastorName?.trim() ||
    churchConfig?.pastor?.trim() ||
    churchConfig?.pastorPresidente?.trim() ||
    paramFallback?.pastorTitular?.trim() ||
    paramFallback?.pastorLocal?.trim() ||
    paramFallback?.pastor?.trim() ||
    paramFallback?.pastorPresidente?.trim() ||
    "Pastor Presidente / Titular"
  const pastorSig =
    churchConfig?.pastorSignatureUrl ||
    churchConfig?.pastorSignature ||
    churchConfig?.pastorLocalSignatureUrl ||
    churchConfig?.pastorPresidenteSignatureUrl ||
    paramFallback?.pastorSignatureUrl ||
    paramFallback?.pastorSignature ||
    paramFallback?.pastorLocalSignatureUrl ||
    paramFallback?.pastorPresidenteSignatureUrl ||
    ""
  signatories.push({
    name: pastorName,
    cargo: "Pastor Presidente / Titular",
    signatureUrl: pastorSig
  })

  // 2. 1º Tesoureiro(a) (sempre priorizando Parâmetros)
  const tesoureiroName =
    churchConfig?.tesoureiro1?.trim() ||
    churchConfig?.tesoureiro?.trim() ||
    churchConfig?.tesoureiroName?.trim() ||
    paramFallback?.tesoureiro1?.trim() ||
    paramFallback?.tesoureiro?.trim() ||
    "1º Tesoureiro(a) Geral"
  const tesoureiroSig =
    churchConfig?.tesoureiro1SignatureUrl ||
    churchConfig?.tesoureiroSignatureUrl ||
    churchConfig?.tesoureiroSignature ||
    paramFallback?.tesoureiro1SignatureUrl ||
    paramFallback?.tesoureiroSignatureUrl ||
    paramFallback?.tesoureiroSignature ||
    ""
  signatories.push({
    name: tesoureiroName,
    cargo: "1º Tesoureiro(a) Geral",
    signatureUrl: tesoureiroSig
  })

  // 3. 2º Tesoureiro(a) ou Secretário(a) (se configurados nos parâmetros)
  const tesoureiro2Name =
    churchConfig?.tesoureiro2?.trim() ||
    paramFallback?.tesoureiro2?.trim() ||
    ""
  const secretario1Name =
    churchConfig?.secretario1?.trim() ||
    churchConfig?.secretaria?.trim() ||
    churchConfig?.secretaryName?.trim() ||
    churchConfig?.secretario2?.trim() ||
    paramFallback?.secretario1?.trim() ||
    paramFallback?.secretaria?.trim() ||
    paramFallback?.secretario2?.trim() ||
    ""

  if (tesoureiro2Name) {
    signatories.push({
      name: tesoureiro2Name,
      cargo: "2º Tesoureiro(a)",
      signatureUrl: churchConfig?.tesoureiro2SignatureUrl || paramFallback?.tesoureiro2SignatureUrl
    })
  } else if (secretario1Name) {
    signatories.push({
      name: secretario1Name,
      cargo: "1º Secretário(a)",
      signatureUrl:
        churchConfig?.secretario1SignatureUrl ||
        churchConfig?.secretarySignatureUrl ||
        churchConfig?.secretario2SignatureUrl ||
        paramFallback?.secretario1SignatureUrl ||
        paramFallback?.secretarySignatureUrl ||
        paramFallback?.secretario2SignatureUrl
    })
  }

  const hasAnyDigitalSig = signatories.some(s => s.signatureUrl && s.signatureUrl.startsWith("data:image"))
  const showClosingDate = Boolean(options?.showClosingDate && options?.closingDate)
  const closingDateHeight = showClosingDate ? 7 : 0
  const signatureBlockHeight = (hasAnyDigitalSig ? 27 : 23) + closingDateHeight

  let y = preferredY || (footerLimit - signatureBlockHeight)

  // Se o bloco completo (Data do Fechamento + Declaração + Assinaturas) não couber, move tudo junto para a próxima página
  if (y + signatureBlockHeight > footerLimit) {
    doc.addPage()
    y = 24
  }

  if (showClosingDate && options?.closingDate) {
    doc.setFont("helvetica", "normal")
    doc.setFontSize(9)
    doc.setTextColor(50, 50, 50)
    doc.text(`Data do Fechamento: ${options.closingDate}`, 14, y)
    y += 7
  }

  // Declaração formal de idoneidade
  doc.setFont("helvetica", "normal")
  doc.setFontSize(8)
  doc.setTextColor(70, 70, 70)
  doc.text(
    "Declaro para os devidos fins que as informações acima conferem com os livros e comprovantes arquivados na secretaria/tesouraria.",
    105,
    y,
    { maxWidth: 180, align: "center" }
  )

  const lineY = y + (hasAnyDigitalSig ? 14 : 11)
  doc.setDrawColor(0, 0, 0)
  doc.setLineWidth(0.4)

  if (signatories.length === 2) {
    const slots = [
      { start: 20, end: 95, center: 57.5, maxW: 75 },
      { start: 115, end: 190, center: 152.5, maxW: 75 }
    ]

    signatories.forEach((sig, idx) => {
      const slot = slots[idx]
      if (sig.signatureUrl) {
        drawDigitalSignatureInPdf(doc, sig.signatureUrl, slot.center, lineY, 40, 12)
      }
      doc.line(slot.start, lineY, slot.end, lineY)

      doc.setFont("helvetica", "bold")
      doc.setFontSize(8.5)
      doc.setTextColor(0, 0, 0)
      doc.text(sig.name.toUpperCase(), slot.center, lineY + 4.5, { align: "center", maxWidth: slot.maxW })

      doc.setFont("helvetica", "normal")
      doc.setFontSize(7.5)
      doc.setTextColor(80, 80, 80)
      doc.text(sig.cargo, slot.center, lineY + 8.5, { align: "center", maxWidth: slot.maxW })
    })
  } else {
    // 3 Signatários
    const slots = [
      { start: 14, end: 68, center: 41, maxW: 54 },
      { start: 76, end: 130, center: 103, maxW: 54 },
      { start: 138, end: 192, center: 165, maxW: 54 }
    ]

    signatories.slice(0, 3).forEach((sig, idx) => {
      const slot = slots[idx]
      if (sig.signatureUrl) {
        drawDigitalSignatureInPdf(doc, sig.signatureUrl, slot.center, lineY, 32, 11)
      }
      doc.line(slot.start, lineY, slot.end, lineY)

      doc.setFont("helvetica", "bold")
      doc.setFontSize(8)
      doc.setTextColor(0, 0, 0)
      doc.text(sig.name.toUpperCase(), slot.center, lineY + 4.5, { align: "center", maxWidth: slot.maxW })

      doc.setFont("helvetica", "normal")
      doc.setFontSize(7)
      doc.setTextColor(80, 80, 80)
      doc.text(sig.cargo, slot.center, lineY + 8.5, { align: "center", maxWidth: slot.maxW })
    })
  }

  return lineY + 12
}
