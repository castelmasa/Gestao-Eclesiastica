import { toPng } from 'html-to-image';
import jsPDF from 'jspdf';
import { toast } from 'sonner';

async function safeToPng(
  element: HTMLElement,
  options: {
    quality?: number;
    pixelRatio?: number;
    backgroundColor?: string;
  }
): Promise<string> {
  const imgs = Array.from(element.querySelectorAll('img'));
  imgs.forEach((img) => {
    const src = img.getAttribute('src') || '';
    if (/^https?:\/\//i.test(src) && !img.hasAttribute('crossorigin')) {
      img.setAttribute('crossorigin', 'anonymous');
    }
  });

  try {
    return await toPng(element, {
      ...options,
      cacheBust: false,
    });
  } catch (firstErr) {
    console.warn('toPng falhou na primeira tentativa, tentando fallback sem fontes externas:', firstErr);
    return await toPng(element, {
      ...options,
      cacheBust: false,
      skipFonts: true,
    });
  }
}

/**
 * Robust print function that opens the browser's printer selection dialog
 * for the target document element without downloading a PDF file.
 * Must run synchronously inside the user's click gesture to prevent browser blockers.
 */
export interface PrintOptions {
  elementId?: string;
  targetElementId?: string;
  onBeforePrint?: () => void;
  onAfterPrint?: () => void;
  title?: string;
  orientation?: 'portrait' | 'landscape';
}

/**
 * Collects active document <style> and <link rel="stylesheet"> tags while excluding
 * temporary print-isolation styles that would hide content inside a new window/iframe.
 */
function collectCleanHeadStyles(): string {
  return Array.from(document.querySelectorAll('style, link[rel="stylesheet"]'))
    .filter((el) => {
      if (el.id === '__church_print_style_injector__') return false;
      const text = el.textContent || '';
      if (
        text.includes('#church-active-print-stage') ||
        /body\s*\*\s*\{\s*visibility\s*:\s*hidden/i.test(text)
      ) {
        return false;
      }
      return true;
    })
    .map((el) => el.outerHTML)
    .join('\n');
}

export const printDocument = (
  arg1?: (() => void) | PrintOptions | string,
  onAfterPrint?: () => void,
  targetElementId?: string
): boolean => {
  let beforeCb: (() => void) | undefined;
  let afterCb: (() => void) | undefined = onAfterPrint;
  let explicitTargetId: string | undefined = targetElementId;
  let docTitle: string | undefined;
  let orientation: 'portrait' | 'landscape' = 'portrait';

  if (typeof arg1 === 'object' && arg1 !== null) {
    explicitTargetId = arg1.elementId || arg1.targetElementId;
    beforeCb = arg1.onBeforePrint;
    if (arg1.onAfterPrint) afterCb = arg1.onAfterPrint;
    if (arg1.title) docTitle = arg1.title;
    if (arg1.orientation) orientation = arg1.orientation;
  } else if (typeof arg1 === 'string') {
    explicitTargetId = arg1;
  } else if (typeof arg1 === 'function') {
    beforeCb = arg1;
  }

  if (beforeCb) {
    try {
      beforeCb();
    } catch (e) {
      console.warn("onBeforePrint error:", e);
    }
  }

  try {
    const isVisible = (el: HTMLElement) => {
      try {
        const style = window.getComputedStyle(el);
        const rect = el.getBoundingClientRect();
        return style.display !== 'none' && style.visibility !== 'hidden' && (rect.width > 0 || el.offsetWidth > 0);
      } catch {
        return false;
      }
    };

    let printableEl: HTMLElement | null = null;

    if (explicitTargetId) {
      const elements = Array.from(document.querySelectorAll<HTMLElement>(`#${explicitTargetId}`));
      printableEl = elements.find(isVisible) || elements[elements.length - 1] || document.getElementById(explicitTargetId);
    }

    // Only fallback if no explicit target was requested
    if (!printableEl && !explicitTargetId) {
      printableEl = 
        document.getElementById('printable-standard') ||
        document.getElementById('printable-dynamic') ||
        document.getElementById('printable-ficha-pastoral') ||
        document.getElementById('printable-social-analytic') ||
        document.getElementById('printable-social-simple') ||
        document.getElementById('printable-ficha-membro') ||
        document.getElementById('financial-eco-print-area');
    }

    if (!printableEl) {
      toast.error("Documento para impressão não encontrado na tela.");
      return false;
    }

    const stageId = 'church-active-print-stage';
    let printStage = document.getElementById(stageId);
    if (!printStage) {
      printStage = document.createElement('div');
      printStage.id = stageId;
      document.body.appendChild(printStage);
    }

    // Clone target HTML & root inline styles into print stage so it's immune to parent transforms (zoom/scale)
    printStage.innerHTML = printableEl.innerHTML;
    printStage.className = printableEl.className || '';
    printStage.style.cssText = printableEl.style.cssText || '';
    printStage.style.transform = 'none';
    printStage.style.margin = '0 auto';

    // Remove any legacy inner <style> tags that had conflicting visibility rules
    const innerStyles = printStage.querySelectorAll('style');
    innerStyles.forEach(s => s.remove());

    const pageWidth = orientation === 'landscape' ? '297mm' : '210mm';
    const pageHeight = orientation === 'landscape' ? '210mm' : '297mm';

    // Inject high-priority print styles so ONLY the staging container prints cleanly on A4
    const printStyleId = '__church_print_style_injector__';
    let styleTag = document.getElementById(printStyleId) as HTMLStyleElement | null;
    if (!styleTag) {
      styleTag = document.createElement('style');
      styleTag.id = printStyleId;
      document.head.appendChild(styleTag);
    }

    styleTag.textContent = `
      @media screen {
        #${stageId} {
          display: none !important;
        }
      }
      @media print {
        @page {
          size: A4 ${orientation};
          margin: 0mm !important;
        }
        html, body {
          display: block !important;
          background: #ffffff !important;
          color: #000000 !important;
          margin: 0 !important;
          padding: 0 !important;
          width: ${pageWidth} !important;
          height: auto !important;
          overflow: visible !important;
          -webkit-print-color-adjust: exact !important;
          print-color-adjust: exact !important;
        }
        /* Oculta tudo na tela com exceção do palco oficial de impressão */
        body > *:not(#${stageId}) {
          display: none !important;
          visibility: hidden !important;
        }
        #${stageId} {
          display: block !important;
          visibility: visible !important;
          position: relative !important;
          left: auto !important;
          top: auto !important;
          width: ${pageWidth} !important;
          min-height: ${pageHeight} !important;
          margin: 0 auto !important;
          padding: 0 !important;
          box-shadow: none !important;
          transform: none !important;
          z-index: 99999999 !important;
          -webkit-print-color-adjust: exact !important;
          print-color-adjust: exact !important;
          color-adjust: exact !important;
        }
        #${stageId} * {
          visibility: visible !important;
          -webkit-print-color-adjust: exact !important;
          print-color-adjust: exact !important;
          color-adjust: exact !important;
        }
        .recibo-page {
          width: ${pageWidth} !important;
          height: ${pageHeight} !important;
          max-height: ${pageHeight} !important;
          min-height: ${pageHeight} !important;
          box-sizing: border-box !important;
          margin: 0 auto !important;
          padding: 12mm 10mm !important;
          page-break-after: always !important;
          break-after: page !important;
          page-break-inside: avoid !important;
          break-inside: avoid !important;
          display: flex !important;
          flex-direction: column !important;
          justify-content: space-between !important;
          align-items: center !important;
          overflow: hidden !important;
          background: #ffffff !important;
        }
        .print-page, .dynamic-page {
          width: ${pageWidth} !important;
          height: ${pageHeight} !important;
          max-height: ${pageHeight} !important;
          min-height: ${pageHeight} !important;
          box-sizing: border-box !important;
          margin: 0 auto !important;
          padding: 8mm !important;
          page-break-after: always !important;
          break-after: page !important;
          page-break-inside: avoid !important;
          break-inside: avoid !important;
          display: flex !important;
          flex-direction: column !important;
          justify-content: space-between !important;
          align-items: stretch !important;
          overflow: hidden !important;
          background: #ffffff !important;
        }
        .recibo-page:last-child, .print-page:last-child, .dynamic-page:last-child {
          page-break-after: auto !important;
          break-after: auto !important;
        }
      }
    `;

    const originalDocTitle = document.title;
    if (docTitle) {
      document.title = docTitle;
    }

    const cleanupPrintArtifacts = () => {
      try {
        if (docTitle) {
          document.title = originalDocTitle;
        }
        const s = document.getElementById(printStyleId);
        if (s) s.remove();
        const st = document.getElementById(stageId);
        if (st) st.remove();
      } catch {}
    };

    let printDialogActivated = false;
    const markPrinted = () => {
      printDialogActivated = true;
    };
    window.addEventListener('beforeprint', markPrinted, { once: true });

    const mediaQueryList = typeof window.matchMedia === 'function' ? window.matchMedia('print') : null;
    const handleMediaChange = (mql: MediaQueryListEvent) => {
      if (mql.matches) {
        printDialogActivated = true;
      }
    };
    if (mediaQueryList) {
      try {
        mediaQueryList.addEventListener('change', handleMediaChange);
      } catch {
        // Safari older listener fallback
        try {
          (mediaQueryList as any).addListener?.(handleMediaChange);
        } catch {}
      }
    }

    let afterPrintHandled = false;
    window.addEventListener(
      'afterprint',
      () => {
        if (afterPrintHandled) return;
        afterPrintHandled = true;
        cleanupPrintArtifacts();
        if (afterCb) afterCb();
      },
      { once: true }
    );

    const safePdfBase = (docTitle || explicitTargetId || `documento-${new Date().toISOString().slice(0, 10)}`)
      .replace(/[^a-zA-Z0-9_\-\u00C0-\u017F]+/g, '_')
      .replace(/^_+|_+$/g, '');
    const capturedPrintableEl = printableEl;

    // Trigger native print synchronously within user gesture
    let printThrew = false;
    const startMs = Date.now();
    try {
      window.focus();
      window.print();
    } catch (printErr) {
      printThrew = true;
      console.warn("window.print bloqueado ou indisponível:", printErr);
    }
    const elapsedMs = Date.now() - startMs;
    if (elapsedMs > 400) {
      // Browser blocked synchronously on the native print modal
      printDialogActivated = true;
    }

    setTimeout(() => {
      window.removeEventListener('beforeprint', markPrinted);
      if (mediaQueryList) {
        try {
          mediaQueryList.removeEventListener('change', handleMediaChange);
        } catch {
          try {
            (mediaQueryList as any).removeListener?.(handleMediaChange);
          } catch {}
        }
      }

      if (!printDialogActivated || printThrew) {
        cleanupPrintArtifacts();
        toast.info("Impressão direta bloqueada neste navegador/painel. Gerando PDF A4 pronto para imprimir...", {
          duration: 4500,
        });
        void downloadElementAsPdf(capturedPrintableEl, `${safePdfBase || 'documento'}.pdf`, { orientation }).then(() => {
          if (!afterPrintHandled && afterCb) {
            afterPrintHandled = true;
            afterCb();
          }
        });
      }
    }, 450);

    return true;
  } catch (err) {
    console.warn("Print call issue:", err);
    try {
      const targetId = explicitTargetId || 'printable-standard';
      const fallbackTitle = (docTitle || `formulario-${new Date().toISOString().slice(0, 10)}`).replace(/[^a-zA-Z0-9_\-\u00C0-\u017F]+/g, '_');
      void downloadElementAsPdf(targetId, `${fallbackTitle}.pdf`, { orientation });
      if (afterCb) afterCb();
      return true;
    } catch (fallbackErr) {
      console.error("Window print error:", fallbackErr);
      toast.error("O navegador não pôde abrir o diálogo de impressão. Tente salvar em PDF.");
      return false;
    }
  }
};

/**
 * Export any HTML element directly to a clean A4 PDF file using html-to-image and jsPDF.
 * Accepts either an element ID (string) or an HTMLElement directly.
 */
export async function downloadElementAsPdf(
  target: string | HTMLElement, 
  fileName: string = 'documento.pdf',
  options?: { orientation?: 'portrait' | 'landscape' }
): Promise<boolean> {
  let element: HTMLElement | null = null;

  if (typeof target === 'string') {
    const elements = Array.from(document.querySelectorAll<HTMLElement>(`#${target}`));
    const isVisible = (el: HTMLElement) => {
      try {
        const style = window.getComputedStyle(el);
        const rect = el.getBoundingClientRect();
        return style.display !== 'none' && style.visibility !== 'hidden' && (rect.width > 0 || el.offsetWidth > 0);
      } catch {
        return false;
      }
    };

    if (elements.length > 0) {
      element = elements.find(isVisible) || elements[elements.length - 1];
    }

    if (!element) {
      element = 
        document.getElementById('printable-standard') ||
        document.getElementById('printable-dynamic') ||
        document.getElementById('printable-ficha-pastoral') ||
        document.getElementById('church-active-print-stage');
    }
  } else {
    element = target;
  }

  if (!element) {
    console.error("Element not found for PDF export.");
    toast.error("Elemento de impressão não encontrado na tela.");
    return false;
  }

  const toastId = toast.loading("Gerando arquivo PDF de alta definição...");

  // Save current transform/zoom to restore afterwards
  const originalTransform = element.style.transform;
  const originalTransformOrigin = element.style.transformOrigin;
  const originalMarginBottom = element.style.marginBottom;
  const parentEl = element.parentElement;
  const originalParentTransform = parentEl ? parentEl.style.transform : '';

  try {
    element.style.transform = 'none';
    element.style.transformOrigin = 'top center';
    element.style.marginBottom = '0';
    if (parentEl) {
      parentEl.style.transform = 'none';
    }

    const pdfOrientation: 'portrait' | 'landscape' =
      options?.orientation ||
      (element.offsetWidth > element.offsetHeight + 40 ? 'landscape' : 'portrait');
    const pageW = pdfOrientation === 'landscape' ? 297 : 210;
    const pageH = pdfOrientation === 'landscape' ? 210 : 297;

    // Identify if there are multiple pages (.print-page, .recibo-page, .dynamic-page)
    const pages = element.querySelectorAll('.print-page, .recibo-page, .dynamic-page');
    const pdf = new jsPDF({
      orientation: pdfOrientation,
      unit: 'mm',
      format: 'a4'
    });

    if (pages.length > 0) {
      for (let i = 0; i < pages.length; i++) {
        const pageEl = pages[i] as HTMLElement;
        const dataUrl = await safeToPng(pageEl, {
          quality: 0.98,
          pixelRatio: 2,
          backgroundColor: '#ffffff'
        });
        if (i > 0) {
          pdf.addPage('a4', pdfOrientation);
        }
        const imgProps = pdf.getImageProperties(dataUrl);
        const imgWidth = pageW;
        const imgHeight = (imgProps.height * imgWidth) / imgProps.width;

        if (imgHeight >= pageH - 6) {
          pdf.addImage(dataUrl, 'PNG', 0, 0, pageW, pageH);
        } else {
          const yOffset = (pageH - imgHeight) / 2;
          pdf.addImage(dataUrl, 'PNG', 0, Math.max(0, yOffset), imgWidth, imgHeight);
        }
      }
    } else {
      const dataUrl = await safeToPng(element, {
        quality: 0.98,
        pixelRatio: 2.5,
        backgroundColor: '#ffffff'
      });
      const imgProps = pdf.getImageProperties(dataUrl);
      const imgWidth = pageW;
      const imgHeight = (imgProps.height * imgWidth) / imgProps.width;

      if (Math.abs(imgHeight - pageH) <= 6 || imgHeight >= pageH - 6) {
        pdf.addImage(dataUrl, 'PNG', 0, 0, pageW, pageH);
      } else if (imgHeight > pageH) {
        const scaledHeight = pageH;
        const scaledWidth = (imgProps.width * scaledHeight) / imgProps.height;
        const xOffset = (pageW - scaledWidth) / 2;
        pdf.addImage(dataUrl, 'PNG', xOffset, 0, scaledWidth, scaledHeight);
      } else {
        const yOffset = (pageH - imgHeight) / 2;
        pdf.addImage(dataUrl, 'PNG', 0, Math.max(0, yOffset), imgWidth, imgHeight);
      }
    }

    pdf.save(fileName);
    toast.success("PDF baixado com sucesso!", { id: toastId });
    return true;
  } catch (err) {
    console.error("Error generating PDF:", err);
    toast.error("Erro ao gerar PDF. Tente imprimir pelo navegador.", { id: toastId });
    return false;
  } finally {
    element.style.transform = originalTransform;
    element.style.transformOrigin = originalTransformOrigin;
    element.style.marginBottom = originalMarginBottom;
    if (parentEl) {
      parentEl.style.transform = originalParentTransform;
    }
  }
}

/**
 * Export any HTML element directly to a clean PNG image file using html-to-image.
 * Accepts either an element ID (string) or an HTMLElement directly.
 */
export async function downloadElementAsImage(
  target: string | HTMLElement, 
  fileName: string = 'escala.png'
): Promise<boolean> {
  let element: HTMLElement | null = null;

  if (typeof target === 'string') {
    const elements = Array.from(document.querySelectorAll<HTMLElement>(`#${target}`));
    const isVisible = (el: HTMLElement) => {
      try {
        const style = window.getComputedStyle(el);
        const rect = el.getBoundingClientRect();
        return style.display !== 'none' && style.visibility !== 'hidden' && (rect.width > 0 || el.offsetWidth > 0);
      } catch {
        return false;
      }
    };

    if (elements.length > 0) {
      element = elements.find(isVisible) || elements[elements.length - 1];
    }

    if (!element) {
      element = document.getElementById(target);
    }
  } else {
    element = target;
  }

  if (!element) {
    console.error("Element not found for Image export.");
    toast.error("Elemento para geração de imagem não encontrado.");
    return false;
  }

  const toastId = toast.loading("Gerando imagem em alta resolução (PNG)...");

  const originalTransform = element.style.transform;
  const originalTransformOrigin = element.style.transformOrigin;
  const parentEl = element.parentElement;
  const originalParentTransform = parentEl ? parentEl.style.transform : '';

  try {
    element.style.transform = 'none';
    element.style.transformOrigin = 'top center';
    if (parentEl) {
      parentEl.style.transform = 'none';
    }

    const dataUrl = await safeToPng(element, {
      quality: 0.98,
      pixelRatio: 2,
      backgroundColor: '#ffffff'
    });

    const link = document.createElement('a');
    link.download = fileName.endsWith('.png') ? fileName : `${fileName}.png`;
    link.href = dataUrl;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    toast.success("Imagem (PNG) baixada com sucesso!", { id: toastId });
    return true;
  } catch (err) {
    console.error("Error generating image:", err);
    toast.error("Erro ao gerar imagem. Tente baixar em PDF.", { id: toastId });
    return false;
  } finally {
    element.style.transform = originalTransform;
    element.style.transformOrigin = originalTransformOrigin;
    if (parentEl) {
      parentEl.style.transform = originalParentTransform;
    }
  }
}

/**
 * Opens an element in a fresh, clean window/tab to trigger printing
 * bypassing iframe security restrictions and sandbox blockers.
 */
export function openElementInNewTabForPrint(
  targetId: string,
  title: string = "Documento para Impressão",
  options?: { returnWindowStatus?: boolean }
): boolean {
  const el = document.getElementById(targetId);
  if (!el) {
    toast.error("Elemento para impressão não encontrado.");
    return false;
  }

  const headStyles = collectCleanHeadStyles();

  // Clona e sanitiza HTML interno contra estilos inline que ocultariam o body
  const clone = el.cloneNode(true) as HTMLElement;
  clone.querySelectorAll('style').forEach((s) => {
    const t = s.textContent || '';
    if (/body\s*\*\s*\{\s*visibility\s*:\s*hidden/i.test(t)) {
      s.remove();
    }
  });

  try {
    const win = window.open("", "_blank");
    if (!win) {
      if (options?.returnWindowStatus) {
        return false;
      }
      // Popups blocked, fallback to PDF download
      downloadElementAsPdf(targetId, `${title}.pdf`);
      return true;
    }

    win.document.open();
    win.document.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="utf-8">
          <title>${title}</title>
          ${headStyles}
          <style>
            @page {
              size: A4 portrait;
              margin: 8mm;
            }
            * {
              -webkit-print-color-adjust: exact !important;
              print-color-adjust: exact !important;
              color-adjust: exact !important;
              box-sizing: border-box;
            }
            body {
              background: #f8fafc !important;
              color: #0f172a !important;
              margin: 0 !important;
              padding: 12mm 8mm !important;
              display: flex !important;
              flex-direction: column !important;
              align-items: center !important;
              justify-content: flex-start !important;
              font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
            }
            .print-action-bar {
              margin-bottom: 24px;
              width: 100%;
              max-width: 820px;
              background: #ffffff;
              padding: 16px 20px;
              border-radius: 14px;
              border: 1px solid #e2e8f0;
              box-shadow: 0 4px 14px rgba(0,0,0,0.06);
              display: flex;
              flex-direction: column;
              gap: 12px;
            }
            .print-action-top {
              display: flex;
              align-items: center;
              justify-content: space-between;
              flex-wrap: wrap;
              gap: 12px;
            }
            .print-btn {
              background: #059669;
              color: white;
              border: none;
              padding: 11px 22px;
              border-radius: 9px;
              font-weight: 700;
              font-size: 14px;
              cursor: pointer;
              display: flex;
              align-items: center;
              gap: 8px;
              box-shadow: 0 2px 6px rgba(5,150,105,0.3);
              transition: background 0.2s;
            }
            .print-btn:hover {
              background: #047857;
            }
            .close-btn {
              background: #64748b;
              color: white;
              border: none;
              padding: 11px 18px;
              border-radius: 9px;
              font-weight: 600;
              font-size: 13px;
              cursor: pointer;
              transition: background 0.2s;
            }
            .close-btn:hover {
              background: #475569;
            }
            .print-tip {
              font-size: 11.5px;
              color: #475569;
              background: #f1f5f9;
              border-left: 3px solid #059669;
              padding: 8px 12px;
              border-radius: 6px;
              line-height: 1.4;
            }
            @media print {
              .print-action-bar {
                display: none !important;
              }
              html, body {
                display: block !important;
                background: #ffffff !important;
                color: #000000 !important;
                padding: 0 !important;
                margin: 0 !important;
                width: 100% !important;
                max-width: none !important;
                height: auto !important;
                overflow: visible !important;
              }
              #${targetId} {
                visibility: visible !important;
                opacity: 1 !important;
                position: static !important;
                left: auto !important;
                top: auto !important;
                transform: none !important;
                box-shadow: none !important;
                margin: 0 auto !important;
              }
              #${targetId} * {
                visibility: visible !important;
              }
            }
          </style>
        </head>
        <body>
          <div class="print-action-bar">
            <div class="print-action-top">
              <div>
                <h3 style="margin: 0; font-size: 16px; font-weight: 800; color: #0f172a;">🖨️ Prévia de Impressão Oficial • Folha A4</h3>
                <p style="margin: 3px 0 0 0; font-size: 12px; color: #64748b;">${title}</p>
              </div>
              <div style="display: flex; gap: 8px;">
                <button class="print-btn" onclick="window.print()">🖨️ Imprimir Agora</button>
                <button class="close-btn" onclick="window.close()">✕ Fechar</button>
              </div>
            </div>
            <div class="print-tip">
              💡 <strong>Dica para Impressão Perfeita:</strong> Na tela de impressão do seu navegador, selecione <strong>"Mais definições"</strong>, marque a opção <strong>"Gráficos de segundo plano"</strong> (para imprimir as cores e o brasão) e configure <strong>"Escala: Padrão (100%)"</strong>.
            </div>
          </div>
          ${clone.outerHTML}
          <script>
            window.addEventListener('load', () => {
              setTimeout(() => {
                try { window.focus(); window.print(); } catch (e) {}
              }, 450);
            });
          </script>
        </body>
      </html>
    `);
    win.document.close();
    return true;
  } catch (err) {
    console.warn("Popup blocked or error:", err);
    if (options?.returnWindowStatus) {
      return false;
    }
    downloadElementAsPdf(targetId, `${title}.pdf`);
    return true;
  }
}



