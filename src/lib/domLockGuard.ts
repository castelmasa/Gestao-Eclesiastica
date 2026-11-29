/**
 * Protege a interface contra travamentos intermitentes causados por overlays/modais/selects
 * do Radix UI que ocasionalmente deixam `inert`, `aria-hidden="true"`, `data-scroll-locked`,
 * `block-interactivity-*`, focus guards ou `pointer-events: none` presos no `body` ou `#root`
 * após fechar modais, navegar ou entrar/sair de tela cheia.
 */

export const CLOSE_TRANSIENT_POPUPS_EVENT = "app:close-transient-popups";

let lastTransientCloseAt = 0;

export function closeTransientPopups(): void {
  if (typeof window === "undefined") return;
  lastTransientCloseAt = performance.now();
  window.dispatchEvent(new CustomEvent(CLOSE_TRANSIENT_POPUPS_EVENT));
}

export function wasTransientPopupClosedRecently(windowMs = 250): boolean {
  if (typeof performance === "undefined") return false;
  return performance.now() - lastTransientCloseAt < windowMs;
}

const MODAL_OVERLAY_SELECTORS = [
  '[data-radix-dialog-overlay][data-state="open"]',
  '[role="alertdialog"][data-state="open"]',
  '[role="listbox"][data-state="open"]',
  '[role="dialog"][data-state="open"]',
].join(", ");

function isNonModalPopoverElement(el: HTMLElement): boolean {
  if (el.getAttribute("role") !== "dialog") return false;
  // PopoverContent do Radix define variáveis --radix-popover-* e não possui overlay modal
  return Boolean(
    el.style.getPropertyValue("--radix-popover-content-transform-origin") ||
      el.style.getPropertyValue("--radix-popover-trigger-width")
  );
}

function isElementVisiblyOpen(el: Element): boolean {
  if (!(el instanceof HTMLElement)) return false;
  if (el.getAttribute("data-state") === "closed") return false;
  if (el.getAttribute("aria-hidden") === "true") return false;
  if (isNonModalPopoverElement(el)) return false;

  const style = window.getComputedStyle(el);
  if (style.display === "none" || style.visibility === "hidden") return false;
  if (style.pointerEvents === "none") return false;
  if (parseFloat(style.opacity || "1") <= 0.05) return false;

  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

export function hasActiveModalOverlay(): boolean {
  if (typeof document === "undefined") return false;
  const candidates = document.querySelectorAll(MODAL_OVERLAY_SELECTORS);
  for (let i = 0; i < candidates.length; i++) {
    if (isElementVisiblyOpen(candidates[i])) {
      return true;
    }
  }
  return false;
}

function hasRemoveScrollClasses(el: HTMLElement | null): boolean {
  if (!el || !el.className || typeof el.className !== "string") return false;
  return (
    el.className.includes("block-interactivity-") ||
    el.className.includes("allow-interactivity-")
  );
}

function clearRemoveScrollClasses(el: HTMLElement | null): void {
  if (!el) return;
  const classesToRemove: string[] = [];
  el.classList.forEach((cls) => {
    if (
      cls.startsWith("block-interactivity-") ||
      cls.startsWith("allow-interactivity-")
    ) {
      classesToRemove.push(cls);
    }
  });
  if (classesToRemove.length > 0) {
    el.classList.remove(...classesToRemove);
  }
}

export function hasStaleDomLock(): boolean {
  if (typeof document === "undefined") return false;
  const body = document.body;
  const html = document.documentElement;
  const root = document.getElementById("root");
  const sidebar = document.querySelector("[data-sidebar-root]");

  if (body?.style.pointerEvents === "none") return true;
  if (html?.style.pointerEvents === "none") return true;
  if (body?.hasAttribute("data-scroll-locked")) return true;
  if (body?.style.overflow === "hidden") return true;
  if (hasRemoveScrollClasses(body)) return true;
  if (root?.hasAttribute("inert") || root?.hasAttribute("data-inert-ed")) return true;
  if (root?.getAttribute("aria-hidden") === "true") return true;
  if (root?.style.pointerEvents === "none") return true;

  if (sidebar instanceof HTMLElement) {
    if (
      sidebar.hasAttribute("inert") ||
      sidebar.getAttribute("aria-hidden") === "true" ||
      sidebar.style.pointerEvents === "none"
    ) {
      return true;
    }
  }

  return false;
}

export function unlockStaleModalLocks(force = false): void {
  if (typeof document === "undefined") return;

  // Sempre protege o sidebar contra bloqueios acidentais
  document.querySelectorAll("[data-sidebar-root], aside").forEach((el) => {
    if (!(el instanceof HTMLElement)) return;
    el.removeAttribute("inert");
    el.removeAttribute("data-inert-ed");
    if (el.getAttribute("aria-hidden") === "true") {
      el.removeAttribute("aria-hidden");
    }
    el.removeAttribute("data-aria-hidden");
    if (el.style.pointerEvents === "none") {
      el.style.pointerEvents = "";
    }
  });

  if (!force && hasActiveModalOverlay()) return;

  const body = document.body;
  const html = document.documentElement;
  const root = document.getElementById("root");

  if (body) {
    if (body.style.pointerEvents === "none") {
      body.style.pointerEvents = "";
    }
    if (body.style.overflow === "hidden") {
      body.style.overflow = "";
    }
    body.removeAttribute("data-scroll-locked");
    clearRemoveScrollClasses(body);
  }

  if (html && html.style.pointerEvents === "none") {
    html.style.pointerEvents = "";
  }

  if (root) {
    root.removeAttribute("inert");
    root.removeAttribute("data-inert-ed");
    if (root.getAttribute("aria-hidden") === "true") {
      root.removeAttribute("aria-hidden");
    }
    root.removeAttribute("data-aria-hidden");
    if (root.style.pointerEvents === "none") {
      root.style.pointerEvents = "";
    }
  }

  // Remove classes residuais do react-remove-scroll em qualquer elemento
  document
    .querySelectorAll('[class*="block-interactivity-"], [class*="allow-interactivity-"]')
    .forEach((el) => {
      if (el instanceof HTMLElement) {
        clearRemoveScrollClasses(el);
      }
    });

  // Remove focus guards órfãos quando não há modal ativo
  if (!hasActiveModalOverlay()) {
    document.querySelectorAll("[data-radix-focus-guard]").forEach((guard) => {
      guard.remove();
    });
  }

  // Se o elemento focado estiver dentro de um nó oculto/inert ou for focus guard, libera o foco
  const activeEl = document.activeElement;
  if (activeEl instanceof HTMLElement) {
    const isGuard = activeEl.hasAttribute("data-radix-focus-guard");
    const isInsideHidden = Boolean(
      activeEl.closest('[aria-hidden="true"], [inert], [data-state="closed"]')
    );
    if (isGuard || isInsideHidden) {
      activeEl.blur();
    }
  }

  // Remove inert/aria-hidden residuais de quaisquer filhos dentro da árvore
  document.querySelectorAll("[inert], [data-inert-ed]").forEach((el) => {
    if (!(el instanceof HTMLElement)) return;
    if (el.closest("[data-radix-portal]")) return;
    el.removeAttribute("inert");
    el.removeAttribute("data-inert-ed");
  });

  // Limpa irmãos diretos de portals caso algum container tenha recebido inert/aria-hidden
  if (body) {
    Array.from(body.children).forEach((child) => {
      if (!(child instanceof HTMLElement)) return;
      if (child.hasAttribute("data-radix-portal")) {
        child.querySelectorAll('[data-state="closed"]').forEach((closedEl) => {
          if (closedEl instanceof HTMLElement) {
            closedEl.style.pointerEvents = "none";
          }
        });
        return;
      }
      if (child.hasAttribute("inert") || child.hasAttribute("data-inert-ed")) {
        child.removeAttribute("inert");
        child.removeAttribute("data-inert-ed");
      }
      if (child.getAttribute("aria-hidden") === "true") {
        child.removeAttribute("aria-hidden");
        child.removeAttribute("data-aria-hidden");
      }
      if (child.style.pointerEvents === "none") {
        child.style.pointerEvents = "";
      }
    });
  }
}

export function installDomLockObserver(): () => void {
  if (typeof document === "undefined" || typeof MutationObserver === "undefined") {
    return () => {};
  }

  let rafId = 0;
  const timers: number[] = [];

  const clearTimers = () => {
    while (timers.length > 0) {
      const id = timers.pop();
      if (id !== undefined) window.clearTimeout(id);
    }
  };

  const scheduleCheck = () => {
    if (rafId) cancelAnimationFrame(rafId);
    rafId = requestAnimationFrame(() => {
      unlockStaleModalLocks(false);
    });
    clearTimers();
    [60, 220, 480].forEach((delay) => {
      timers.push(
        window.setTimeout(() => {
          unlockStaleModalLocks(false);
        }, delay)
      );
    });
  };

  const recoverSynchronouslyIfLocked = () => {
    if (hasStaleDomLock() && !hasActiveModalOverlay()) {
      unlockStaleModalLocks(false);
    }
  };

  const handleFullscreenOrVisibility = () => {
    closeTransientPopups();
    unlockStaleModalLocks(false);
    scheduleCheck();
  };

  const handleResize = () => {
    if (rafId) cancelAnimationFrame(rafId);
    rafId = requestAnimationFrame(() => {
      unlockStaleModalLocks(false);
    });
  };

  const handleKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      window.setTimeout(() => unlockStaleModalLocks(false), 40);
    } else {
      recoverSynchronouslyIfLocked();
    }
  };

  window.addEventListener("pointerdown", recoverSynchronouslyIfLocked, true);
  window.addEventListener("mousedown", recoverSynchronouslyIfLocked, true);
  window.addEventListener("focusin", recoverSynchronouslyIfLocked, true);
  window.addEventListener("focus", recoverSynchronouslyIfLocked);
  window.addEventListener("pageshow", handleFullscreenOrVisibility);
  window.addEventListener("resize", handleResize);
  window.addEventListener("keydown", handleKeyDown, true);
  document.addEventListener("visibilitychange", recoverSynchronouslyIfLocked);
  document.addEventListener("fullscreenchange", handleFullscreenOrVisibility);
  document.addEventListener("webkitfullscreenchange", handleFullscreenOrVisibility);

  const bodyObserver = new MutationObserver(scheduleCheck);
  bodyObserver.observe(document.body, {
    childList: true,
    attributes: true,
    attributeFilter: ["style", "class", "data-scroll-locked", "inert", "aria-hidden"],
  });

  const root = document.getElementById("root");
  const rootObserver = root ? new MutationObserver(scheduleCheck) : null;
  if (root && rootObserver) {
    rootObserver.observe(root, {
      attributes: true,
      attributeFilter: ["inert", "aria-hidden", "data-aria-hidden", "data-inert-ed", "style"],
    });
  }

  const safetyInterval = window.setInterval(recoverSynchronouslyIfLocked, 800);

  unlockStaleModalLocks(false);

  return () => {
    if (rafId) cancelAnimationFrame(rafId);
    clearTimers();
    window.clearInterval(safetyInterval);
    window.removeEventListener("pointerdown", recoverSynchronouslyIfLocked, true);
    window.removeEventListener("mousedown", recoverSynchronouslyIfLocked, true);
    window.removeEventListener("focusin", recoverSynchronouslyIfLocked, true);
    window.removeEventListener("focus", recoverSynchronouslyIfLocked);
    window.removeEventListener("pageshow", handleFullscreenOrVisibility);
    window.removeEventListener("resize", handleResize);
    window.removeEventListener("keydown", handleKeyDown, true);
    document.removeEventListener("visibilitychange", recoverSynchronouslyIfLocked);
    document.removeEventListener("fullscreenchange", handleFullscreenOrVisibility);
    document.removeEventListener("webkitfullscreenchange", handleFullscreenOrVisibility);
    bodyObserver.disconnect();
    rootObserver?.disconnect();
  };
}
