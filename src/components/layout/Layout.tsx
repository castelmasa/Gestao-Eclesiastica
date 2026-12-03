import { toast } from "sonner";
import { GlobalShortcuts } from "@/components/GlobalShortcuts"
import { Outlet, Link, useNavigate, useLocation } from "react-router-dom"
import { Sidebar } from "./Sidebar"
import { Breadcrumbs } from "./Breadcrumbs"
import { useState, useEffect, useMemo } from "react"
import { Bell, Maximize, Minimize, Eye, Search, FileText, User, Archive, CalendarClock, PlusCircle, Accessibility, Menu, Building2, PanelLeftClose, PanelLeftOpen, Palette, Sparkles, Sun, Moon, Laptop, Check, Clock, CheckCircle2, RotateCcw, Database } from "lucide-react"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Button } from "@/components/ui/button"
import { PWAInstallButton } from "@/components/PWAInstallButton"
import { useBranch } from "@/contexts/BranchContext"
import { useAuth, isRestrictedNewUser } from "@/contexts/AuthContext"
import { useTheme } from "@/contexts/ThemeContext"
import { useColorTheme, ColorTheme } from "@/contexts/ColorThemeContext"
import { ChurchBranchSelector } from "./ChurchBranchSelector"
import { OfflineIndicator } from "@/components/OfflineIndicator"
import { GlobalSearchCommandPalette } from "@/components/search/GlobalSearchCommandPalette"
import { ChurchLogo } from "@/components/ChurchLogo"
import { AiCreditsBadge } from "@/components/common/AiCreditsBadge"
import { AiCreditsModal } from "@/components/common/AiCreditsModal"
import { isDemoSession, resetDemoSandboxData, seedDemoSampleData } from "@/lib/demoSandbox"
import { closeTransientPopups, installDomLockObserver, unlockStaleModalLocks } from "@/lib/domLockGuard"

import { db } from "@/lib/firebase"
import { collection, onSnapshot, query, orderBy, limit, addDoc, serverTimestamp, updateDoc, doc, getDocs } from "@/lib/sandboxFirestore"


export function Layout() {

    const { user, logout } = useAuth();
    const isNovoUsuario = isRestrictedNewUser(user);

    // Controle de Período de Testes e Demonstração
    const isTrial = user?.status === 'trial' || user?.role === 'Demonstração / Testador';
    const trialDaysRemaining = useMemo(() => {
      if (!user?.expirationDate) return null;
      const exp = new Date(user.expirationDate);
      const now = new Date();
      const diff = exp.getTime() - now.getTime();
      return Math.ceil(diff / (1000 * 60 * 60 * 24));
    }, [user?.expirationDate]);

    const isTrialExpired = Boolean(
      user?.status === 'expired' || 
      (isTrial && trialDaysRemaining !== null && trialDaysRemaining <= 0)
    );
    const { colorTheme, setColorTheme } = useColorTheme();
    const { theme, setTheme } = useTheme();
  
  const [notifications, setNotifications] = useState<any[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [isNotifOpen, setIsNotifOpen] = useState(false);
  const [hideSidebar, setHideSidebar] = useState(() => localStorage.getItem("ui_hideSidebar") === "true");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const location = useLocation();

  useEffect(() => {
    setMobileMenuOpen(false);
    setIsNotifOpen(false);
    setIsSearchOpen(false);
    closeTransientPopups();
    unlockStaleModalLocks(true);
  }, [location.pathname, location.search]);

  useEffect(() => {
    return installDomLockObserver();
  }, []);

  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(() => localStorage.getItem("ui_sidebar_collapsed") === "true");

  useEffect(() => {
    const handleToggle = () => setIsSidebarCollapsed(localStorage.getItem("ui_sidebar_collapsed") === "true");
    const handleUiSetting = () => setHideSidebar(localStorage.getItem("ui_hideSidebar") === "true");
    window.addEventListener("ui_sidebar_toggle", handleToggle);
    window.addEventListener("ui_setting_changed", handleUiSetting);
    window.addEventListener("storage", handleToggle);
    return () => {
      window.removeEventListener("ui_sidebar_toggle", handleToggle);
      window.removeEventListener("ui_setting_changed", handleUiSetting);
      window.removeEventListener("storage", handleToggle);
    };
  }, []);

  const toggleCollapseSidebar = () => {
    const next = !isSidebarCollapsed;
    setIsSidebarCollapsed(next);
    localStorage.setItem("ui_sidebar_collapsed", String(next));
    window.dispatchEvent(new Event("ui_sidebar_toggle"));
  };

  useEffect(() => {
    if (!user || isNovoUsuario) {
      setNotifications([]);
      setUnreadCount(0);
      return;
    }
    // Setup real-time listener for notifications
    const q = query(collection(db, 'notifications'), orderBy('createdAt', 'desc'), limit(20));
    const unsubscribe = onSnapshot(
      q, 
      (snapshot) => {
        const notifs: any[] = [];
        let unread = 0;
        snapshot.forEach((doc) => {
          const data = doc.data();
          notifs.push({ id: doc.id, ...data });
          if (!data.read) unread++;
        });
        setNotifications(notifs);
        setUnreadCount(unread);
        
        // Request FCM permission here if we wanted full push, but for now we rely on in-app real-time via Firestore
        if ("Notification" in window && Notification.permission !== "granted" && Notification.permission !== "denied") {
            Notification.requestPermission();
        }
      },
      (error) => {
        console.warn("Notifications listener error:", error);
      }
    );

    return () => unsubscribe();
  }, [user, isNovoUsuario]);


  useEffect(() => {
    if (!user || isNovoUsuario) return;

    const checkDailyNotifications = async () => {
      const today = new Date().toISOString().split('T')[0];
      const lastChecked = localStorage.getItem('lastCheckedNotifs');
      
      if (lastChecked !== today) {
        localStorage.setItem('lastCheckedNotifs', today);
        try {
            // Fetch Members and Transactions from Firestore
            const membersSnap = await getDocs(collection(db, 'members'));
            const txsSnap = await getDocs(collection(db, 'transactions'));
            
            const members = membersSnap.docs.map(d => ({ id: d.id, ...d.data() }));
            const txs = txsSnap.docs.map(d => ({ id: d.id, ...d.data() }));

            const currentMonth = new Date().getMonth() + 1;
            const currentDay = new Date().getDate();
            const ninetyDaysAgo = new Date();
            ninetyDaysAgo.setDate(ninetyDaysAgo.getDate() - 90);
            
            members.forEach((m: any) => {
              if (m.birthDate) {
                const [, mm, d] = m.birthDate.split('-');
                if (parseInt(mm) === currentMonth && parseInt(d) === currentDay) {
                  setNotifications((prev) => [
                    {
                      id: `local_bday_${m.id}_${today}`,
                      title: "Aniversariante do Dia",
                      message: `Hoje é aniversário de ${m.name}!`,
                      link: "/secretaria",
                      read: false,
                    },
                    ...prev.filter((n) => n.id !== `local_bday_${m.id}_${today}`),
                  ]);
                  setUnreadCount((c) => c + 1);
                }
              }

              // Inactive Tither Check (90 days)
              if (m.status === 'ativo') {
                  const memberTithes = txs.filter((t: any) => t.memberId === m.id && t.type === 'entrada' && (t.category || '').toLowerCase().includes('dízimo'));
                  if (memberTithes.length > 0) {
                      const lastTitheDate = new Date(Math.max(...memberTithes.map((t: any) => new Date(t.date).getTime())));
                      if (lastTitheDate < ninetyDaysAgo) {
                          setNotifications((prev) => [
                            {
                              id: `local_inact_${m.id}_${today}`,
                              title: "Atenção Pastoral: Dizimista Inativo (>90 dias)",
                              message: `O membro ${m.name} não registra dízimos há mais de 90 dias.`,
                              link: "/financeiro",
                              read: false,
                            },
                            ...prev.filter((n) => n.id !== `local_inact_${m.id}_${today}`),
                          ]);
                      }
                  }
              }
            });

            // Pending Bills
            const todayDate = new Date();
            const in3Days = new Date();
            in3Days.setDate(todayDate.getDate() + 3);
            
            txs.forEach((t: any) => {
               if (t.type === 'saida' && t.status === 'Pendente' && t.date) {
                 const dueDate = new Date(t.date);
                 if (dueDate >= todayDate && dueDate <= in3Days) {
                   const notifId = `vencimento_${t.id}`;
                   const alreadyNotified = localStorage.getItem(notifId);
                   if (!alreadyNotified) {
                     localStorage.setItem(notifId, 'true');
                     setNotifications((prev) => [
                       {
                         id: notifId,
                         title: "Conta Próxima ao Vencimento",
                         message: `A despesa "${t.description}" (${t.amount.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}) vence em breve.`,
                         link: "/financeiro",
                         read: false,
                       },
                       ...prev.filter((n) => n.id !== notifId),
                     ]);
                     setUnreadCount((c) => c + 1);
                   }
                 }
               }
            });
        } catch (err) {
            console.error("Erro ao verificar notificações diárias", err);
        }
      }
    };
    
    // Short delay to not block initial render
    const timer = setTimeout(checkDailyNotifications, 2000);
    return () => clearTimeout(timer);
  }, [user, isNovoUsuario]);


  const markAsRead = async (id: string, link?: string) => {
     try {
       setIsNotifOpen(false);
       setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
       setUnreadCount((c) => Math.max(0, c - 1));
       if (!id.startsWith("local_") && !id.startsWith("vencimento_")) {
         await updateDoc(doc(db, 'notifications', id), { read: true });
       }
       if (link) {
         navigate(link);
       }
     } catch (error) {
       console.error("Error updating notification", error);
     }
  };

  const markAllAsRead = async () => {
     try {
        const unreadNotifs = notifications.filter(n => !n.read);
        setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
        setUnreadCount(0);
        for (const n of unreadNotifs) {
           if (!n.id.startsWith("local_") && !n.id.startsWith("vencimento_")) {
             await updateDoc(doc(db, 'notifications', n.id), { read: true });
           }
        }
     } catch (error) {
       console.error(error);
     }
  };


  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isAccessibleMode, setIsAccessibleMode] = useState(() => {
    return localStorage.getItem("theme-accessible") === "true";
  });

  const [isHighContrast, setIsHighContrast] = useState(() => {
    return localStorage.getItem('theme-high-contrast') === 'true';
  });

  
  useEffect(() => {
    if (isAccessibleMode) {
        document.documentElement.classList.add('theme-accessible');
    } else {
        document.documentElement.classList.remove('theme-accessible');
    }
    localStorage.setItem('theme-accessible', String(isAccessibleMode));
  }, [isAccessibleMode]);

  useEffect(() => {
    if (isHighContrast) {
        document.documentElement.classList.add('theme-high-contrast');
    } else {
        document.documentElement.classList.remove('theme-high-contrast');
    }
    localStorage.setItem('theme-high-contrast', String(isHighContrast));
  }, [isHighContrast]);

  
  // Automation Engine
  useEffect(() => {
    // Seed default automation rules if none exist
    if (!localStorage.getItem("churchAutomations")) {
      const defaultRules = [
        {
          id: "rule-budget",
          name: "Alerta de Limite Orçamentário",
          trigger: "BUDGET_EXCEEDED",
          action: "SEND_NOTIFICATION",
          actionParams: "Alerta ao Tesoureiro: Uma despesa ultrapassou o teto estipulado para a categoria.",
          active: true
        },
        {
          id: "rule-birthday",
          name: "Felicitações aos Aniversariantes",
          trigger: "BIRTHDAY",
          action: "SEND_WHATSAPP",
          actionParams: "Feliz Aniversário em nome de toda a igreja! Que o Senhor derrame ricas bênçãos sobre sua vida.",
          active: true
        },
        {
          id: "rule-inactive-tither",
          name: "Atenção Pastoral: Dizimista Inativo (>90 dias)",
          trigger: "INACTIVE_TITHER",
          action: "SEND_NOTIFICATION",
          actionParams: "Notificação Pastoral: Membro sem registro de contribuição de dízimo há mais de 90 dias.",
          active: true
        },
        {
          id: "rule-new-tither",
          name: "Boas-vindas ao Novo Dizimista",
          trigger: "NEW_TITHER",
          action: "SEND_WHATSAPP",
          actionParams: "Agradecemos de coração pela sua fidelidade e generosidade. Seja muito bem-vindo!",
          active: true
        }
      ];
      localStorage.setItem("churchAutomations", JSON.stringify(defaultRules));
    }

    const processRule = (triggerType: string, payload: any) => {
        const rulesStr = localStorage.getItem("churchAutomations");
        if (!rulesStr) return;
        let rules = [];
        try {
            rules = JSON.parse(rulesStr);
        } catch {
            return;
        }

        rules.filter((r: any) => r.active && r.trigger === triggerType).forEach((rule: any) => {
            const contextText = payload.name ? ` (${payload.name})` : (payload.desc ? ` (${payload.desc})` : (payload.message ? ` (${payload.message})` : ''));
            const finalMessage = rule.actionParams + contextText;
            
            if (rule.action === 'CREATE_TASK') {
                const eventsStr = localStorage.getItem("churchEvents");
                const events = eventsStr ? JSON.parse(eventsStr) : [];
                events.push({
                    id: Date.now() + Math.random(),
                    title: finalMessage,
                    date: new Date().toISOString().split('T')[0],
                    type: 'Lembrete',
                    description: 'Gerado automaticamente por automação.'
                });
                localStorage.setItem("churchEvents", JSON.stringify(events));
                window.dispatchEvent(new Event("storage"));
            } else if (rule.action === 'SEND_NOTIFICATION') {
                addDoc(collection(db, 'notifications'), {
                  title: rule.name,
                  message: finalMessage,
                  link: payload.link || "/",
                  read: false,
                  createdAt: serverTimestamp()
                }).catch((err) => console.warn("Aviso ao salvar notificação:", err));
            } else if (rule.action === 'SEND_EMAIL') {
                toast.success(`E-mail automático na fila de envio: "${finalMessage}"`);
                addDoc(collection(db, 'notifications'), {
                  title: `[E-mail Automático] ${rule.name}`,
                  message: `Enviado para: ${payload.email || 'Usuário/Contato'}. Conteúdo: ${finalMessage}`,
                  link: payload.link || "/",
                  read: false,
                  createdAt: serverTimestamp()
                }).catch((err) => console.warn("Aviso ao salvar notificação de e-mail:", err));
            } else if (rule.action === 'SEND_WHATSAPP') {
                toast.success(`Mensagem de WhatsApp na fila: "${finalMessage}"`);
                addDoc(collection(db, 'notifications'), {
                  title: `[WhatsApp Automático] ${rule.name}`,
                  message: `Enviado para: ${payload.phone || 'Usuário/Contato'}. Conteúdo: ${finalMessage}`,
                  link: payload.link || "/",
                  read: false,
                  createdAt: serverTimestamp()
                }).catch((err) => console.warn("Aviso ao salvar notificação de WhatsApp:", err));
            }
        });
    };

    const handleMemberAdded = (e: any) => processRule('MEMBER_ADDED', e.detail || {});
    const handleTxAdded = (e: any) => processRule('TRANSACTION_ADDED', e.detail || {});
    const handleDocIssued = (e: any) => processRule('DOCUMENT_ISSUED', e.detail || {});
    const handleBudgetExceeded = (e: any) => processRule('BUDGET_EXCEEDED', e.detail || {});
    const handleNewTither = (e: any) => processRule('NEW_TITHER', e.detail || {});
    const handleBirthday = (e: any) => processRule('BIRTHDAY', e.detail || {});
    const handleInactiveTither = (e: any) => processRule('INACTIVE_TITHER', e.detail || {});

    window.addEventListener('app:member-added', handleMemberAdded);
    window.addEventListener('app:tx-added', handleTxAdded);
    window.addEventListener('app:doc-issued', handleDocIssued);
    window.addEventListener('app:budget-exceeded', handleBudgetExceeded);
    window.addEventListener('app:new-tither', handleNewTither);
    window.addEventListener('app:birthday', handleBirthday);
    window.addEventListener('app:inactive-tither', handleInactiveTither);

    // Verificações periódicas automáticas de Aniversários e Dizimistas Inativos
    const runScheduledChecks = async () => {
      if (!user || isNovoUsuario) return;
      const today = new Date();
      const todayStr = today.toISOString().split('T')[0];
      const checkKey = `church_daily_auto_${todayStr}`;
      if (sessionStorage.getItem(checkKey)) return;
      sessionStorage.setItem(checkKey, "true");

      try {
        const [membersSnap, txSnap] = await Promise.all([
          getDocs(collection(db, 'members')),
          getDocs(collection(db, 'transactions'))
        ]);

        const membersList: any[] = [];
        membersSnap.forEach(d => membersList.push({ id: d.id, ...d.data() }));

        const txList: any[] = [];
        txSnap.forEach(d => txList.push({ id: d.id, ...d.data() }));

        const currentDay = today.getDate();
        const currentMonth = today.getMonth() + 1;

        // 1. Verificação de Aniversariantes do Dia
        membersList.forEach(member => {
          if (member.birthDate) {
            const parts = String(member.birthDate).split('-');
            let bDay = 0;
            let bMonth = 0;
            if (parts.length === 3) {
              bDay = parseInt(parts[2], 10);
              bMonth = parseInt(parts[1], 10);
            } else {
              const d = new Date(member.birthDate);
              bDay = d.getDate();
              bMonth = d.getMonth() + 1;
            }

            if (bDay === currentDay && bMonth === currentMonth) {
              const bkey = `bday_auto_${member.id}_${todayStr}`;
              if (!localStorage.getItem(bkey)) {
                localStorage.setItem(bkey, "true");
                processRule('BIRTHDAY', {
                  name: member.name,
                  phone: member.phone,
                  email: member.email,
                  desc: `Hoje é o aniversário de ${member.name}!`,
                  link: '/membros'
                });
              }
            }
          }
        });

        // 2. Verificação de Dizimistas Inativos (> 90 dias)
        const ninetyDaysAgo = new Date();
        ninetyDaysAgo.setDate(ninetyDaysAgo.getDate() - 90);
        const monthYearKey = `${today.getFullYear()}_${today.getMonth() + 1}`;

        membersList.forEach(member => {
          const memberTithes = txList.filter(t => 
            (t.memberId === member.id || t.memberName?.toLowerCase() === member.name?.toLowerCase()) &&
            t.type === 'entrada' &&
            (t.category?.toLowerCase().includes('dízimo') || t.category?.toLowerCase().includes('dizimo'))
          );

          let isInactive = false;
          if (memberTithes.length === 0) {
            if (member.createdAt?.seconds) {
              const joinedDate = new Date(member.createdAt.seconds * 1000);
              if (joinedDate < ninetyDaysAgo) {
                isInactive = true;
              }
            }
          } else {
            const dates = memberTithes.map(t => new Date(t.date || (t.createdAt?.seconds ? t.createdAt.seconds * 1000 : 0)).getTime());
            const lastTitheTime = Math.max(...dates);
            if (lastTitheTime < ninetyDaysAgo.getTime()) {
              isInactive = true;
            }
          }

          if (isInactive) {
            const inactKey = `inactive_tither_${member.id}_${monthYearKey}`;
            if (!localStorage.getItem(inactKey)) {
              localStorage.setItem(inactKey, "true");
              processRule('INACTIVE_TITHER', {
                name: member.name,
                phone: member.phone,
                email: member.email,
                desc: `${member.name} não contribui com dízimo há mais de 90 dias`,
                link: '/financeiro'
              });
            }
          }
        });
      } catch (err) {
        console.error("Erro nas automações agendadas:", err);
      }
    };

    runScheduledChecks();

    return () => {
        window.removeEventListener('app:member-added', handleMemberAdded);
        window.removeEventListener('app:tx-added', handleTxAdded);
        window.removeEventListener('app:doc-issued', handleDocIssued);
        window.removeEventListener('app:budget-exceeded', handleBudgetExceeded);
        window.removeEventListener('app:new-tither', handleNewTither);
        window.removeEventListener('app:birthday', handleBirthday);
        window.removeEventListener('app:inactive-tither', handleInactiveTither);
    };
  }, [user, isNovoUsuario]);

  const navigate = useNavigate();
  const [isSearchOpen, setIsSearchOpen] = useState(false);

  useEffect(() => {
    const handleFullscreenChange = () => {
      const fsEl = document.fullscreenElement || (document as any).webkitFullscreenElement;
      setIsFullscreen(!!fsEl);
      setIsNotifOpen(false);
      closeTransientPopups();
      unlockStaleModalLocks(false);
      requestAnimationFrame(() => unlockStaleModalLocks(false));
      window.setTimeout(() => {
        unlockStaleModalLocks(false);
        try {
          if (document.activeElement?.hasAttribute("data-radix-focus-guard")) {
            (document.activeElement as HTMLElement).blur();
          }
        } catch {}
      }, 150);
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange);
    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', handleFullscreenChange);
    };
  }, []);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(err => {
        console.error(`Error attempting to enable fullscreen: ${err.message}`);
      });
    } else {
      if (document.exitFullscreen) {
        document.exitFullscreen();
      }
    }
  };

  // Global Keyboard Shortcuts (centralizado e sem listeners duplicados)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsSearchOpen(open => !open);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent('app:new-record'));
        return;
      }
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 's') {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent('app:save-record'));
        return;
      }
      if (e.ctrlKey && e.shiftKey) {
        switch (e.key.toLowerCase()) {
          case 'd':
            e.preventDefault();
            navigate('/');
            break;
          case 's':
            e.preventDefault();
            navigate('/secretaria');
            break;
          case 'f':
            e.preventDefault();
            navigate('/financeiro');
            break;
          case 'a':
            e.preventDefault();
            navigate('/agenda');
            break;
          case 'p':
            e.preventDefault();
            navigate('/patrimonio');
            break;
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [navigate]);

  return (
    <div className="flex h-screen print:h-auto print:overflow-visible bg-background overflow-hidden w-full">

      {/* Mobile Sidebar Overlay */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div className="fixed inset-0 bg-black/60 backdrop-blur-xs transition-opacity" onClick={() => setMobileMenuOpen(false)}></div>
          <div className="relative z-50 flex w-72 max-w-[85vw] bg-card shadow-2xl">
             <Sidebar onNavigate={() => setMobileMenuOpen(false)} />
          </div>
        </div>
      )}

      {!hideSidebar && (
        <aside data-sidebar-root="true" className="print:hidden hidden md:block shrink-0 relative z-30 pointer-events-auto">
          <Sidebar />
        </aside>
      )}
      <div className="flex-1 flex flex-col min-w-0 print:w-full print:m-0 print:p-0">
        {/* Banner Indicativo de Período de Testes / Demonstração (Sandbox Isolado) */}
        {isTrial && !isTrialExpired && (
          <div className="bg-gradient-to-r from-emerald-700 via-teal-700 to-emerald-800 text-white text-xs px-3 sm:px-4 py-2 flex flex-wrap items-center justify-between gap-2 shadow-xs shrink-0 print:hidden border-b border-emerald-900/50">
            <div className="flex items-center gap-2 min-w-0 flex-wrap">
              <span className="font-bold flex items-center gap-1 shrink-0 bg-black/25 px-2 py-0.5 rounded text-[11px] tracking-wide uppercase">
                ✨ {isDemoSession() ? "Modo Demonstração • Banco Vazio Isolado" : "Demonstração Ativa"}
              </span>
              <span className="truncate text-emerald-50">
                Olá, <strong>{user?.name}</strong>!
                {trialDaysRemaining !== null && trialDaysRemaining > 0 && (
                  <> Restam <strong>{trialDaysRemaining} dia{trialDaysRemaining > 1 ? 's' : ''}</strong>.</>
                )}
                {isDemoSession() && (
                  <span className="hidden md:inline text-emerald-100/90"> Seus testes ficam salvos apenas neste navegador sem acessar dados reais.</span>
                )}
              </span>
            </div>
            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 flex-wrap">
              {isDemoSession() && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      seedDemoSampleData();
                      toast.success("Dados fictícios de exemplo carregados apenas nesta demonstração!");
                    }}
                    className="bg-amber-400/95 hover:bg-amber-300 text-slate-950 px-2.5 py-1 rounded-md font-bold text-[11px] transition-colors flex items-center gap-1 shadow-xs cursor-pointer"
                    title="Preencher membros, caixa e agenda com exemplos fictícios neste navegador"
                  >
                    <Database className="w-3.5 h-3.5" />
                    Carregar Dados Fictícios
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      resetDemoSandboxData();
                      toast.info("Demonstração zerada! Todos os cadastros deste navegador foram limpos.");
                    }}
                    className="bg-white/15 hover:bg-white/25 text-white border border-white/25 px-2.5 py-1 rounded-md font-bold text-[11px] transition-colors flex items-center gap-1 cursor-pointer"
                    title="Apagar todos os dados de teste e voltar ao banco vazio"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Zerar Demonstração
                  </button>
                </>
              )}
              <a
                href={`https://wa.me/5518991099608?text=${encodeURIComponent(`Olá Carlito! Estou testando o Gestão Eclesiástica (${user?.name} - ${user?.church || 'Igreja'}) e gostaria de tirar dúvidas ou saber sobre a licença oficial.`)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="bg-white text-emerald-900 hover:bg-emerald-50 px-2.5 py-1 rounded-md font-bold text-[11px] transition-colors flex items-center gap-1 shadow-xs"
              >
                Falar com Carlito (18) 99109-9608
              </a>
            </div>
          </div>
        )}
        <header className="print:hidden h-16 flex items-center justify-between px-4 sm:px-6 border-b border-border/50 bg-card shrink-0 gap-2 sm:gap-3">
          {/* Left: Mobile Menu & Search */}
          <div className="flex items-center gap-2 flex-1 max-w-sm">
            <Button variant="ghost" size="icon" onClick={() => setMobileMenuOpen(true)} className="md:hidden shrink-0">
              <Menu className="h-5 w-5" />
            </Button>

            <div className="flex items-center gap-2 md:hidden shrink-0">
              <ChurchLogo className="h-7 w-7" />
              <span className="font-bold text-xs tracking-tight text-foreground truncate">Gestão</span>
            </div>

            <Button
              variant="ghost"
              size="icon"
              onClick={toggleCollapseSidebar}
              className="hidden md:flex shrink-0 h-9 w-9 text-muted-foreground hover:text-foreground rounded-lg"
              title={isSidebarCollapsed ? "Expandir barra lateral (Clique)" : "Encolher barra lateral (Clique)"}
            >
              {isSidebarCollapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
            </Button>
    
            <Button
              variant="outline"
              className="w-full max-w-[260px] justify-between text-muted-foreground bg-muted/40 hover:bg-muted/70 hidden md:flex h-9 px-3 border-border/60 rounded-xl"
              onClick={() => setIsSearchOpen(true)}
            >
              <div className="flex items-center gap-2 min-w-0">
                <Search className="h-4 w-4 text-muted-foreground shrink-0" />
                <span className="text-xs truncate">Buscar membros, caixa, bens...</span>
              </div>
              <kbd className="pointer-events-none inline-flex h-5 select-none items-center gap-1 rounded border bg-muted px-1.5 font-mono text-[10px] font-medium opacity-100 text-muted-foreground shrink-0">
                Ctrl+K
              </kbd>
            </Button>

            <Button variant="ghost" size="icon" onClick={() => setIsSearchOpen(true)} title="Buscar (Ctrl+K)" className="md:hidden shrink-0">
              <Search className="h-5 w-5 text-muted-foreground" />
            </Button>
          </div>

          {/* Right: Branch Selector & Quick Actions */}
          <div className="flex items-center gap-1 sm:gap-2 shrink-0 min-w-0">
            {!isNovoUsuario && <ChurchBranchSelector />}

            <AiCreditsBadge />

            <Button variant="ghost" size="icon" onClick={() => setIsHighContrast(!isHighContrast)} title="Alto Contraste" className="hidden sm:inline-flex">
              <Eye className={`h-5 w-5 ${isHighContrast ? 'text-primary' : 'text-muted-foreground'}`} />
            </Button>
            <GlobalShortcuts />
            <PWAInstallButton />
            <Button variant="ghost" size="icon" onClick={toggleFullscreen} title={isFullscreen ? "Sair da Tela Cheia" : "Tela Cheia"} className="hidden sm:inline-flex">
              {isFullscreen ? <Minimize className="h-5 w-5 text-muted-foreground" /> : <Maximize className="h-5 w-5 text-muted-foreground" />}
            </Button>
            
            <Popover open={isNotifOpen} onOpenChange={setIsNotifOpen}>
            <PopoverTrigger asChild>
              <Button variant="ghost" size="icon" className="relative" title="Notificações">
                <Bell className="h-5 w-5 text-muted-foreground" />
                {unreadCount > 0 && (
                  <span className="absolute top-1 right-1 flex h-4 w-4 items-center justify-center rounded-full bg-red-500 text-[9px] font-bold text-white">
                    {unreadCount}
                  </span>
                )}
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-80 p-0" align="end">
              <div className="flex items-center justify-between border-b px-4 py-3">
                <h4 className="font-semibold text-sm">Notificações</h4>
                {unreadCount > 0 && (
                  <Button variant="ghost" size="sm" className="h-auto p-0 text-xs text-muted-foreground hover:text-primary" onClick={markAllAsRead}>
                    Marcar todas como lidas
                  </Button>
                )}
              </div>
              <div className="max-h-[300px] overflow-y-auto">
                {notifications.length === 0 ? (
                  <div className="p-4 text-center text-sm text-muted-foreground">Nenhuma notificação</div>
                ) : (
                  <div className="flex flex-col">
                    {notifications.map((n) => (
                      <div 
                        key={n.id} 
                        className={`flex flex-col gap-1 border-b p-4 text-left transition-colors hover:bg-muted/50 cursor-pointer ${!n.read ? 'bg-primary/5' : ''}`}
                        onClick={() => markAsRead(n.id, n.link)}
                      >
                        <div className="flex justify-between items-start">
                            <span className={`text-sm font-medium ${!n.read ? 'text-primary' : 'text-foreground'}`}>{n.title}</span>
                            {!n.read && <span className="h-2 w-2 rounded-full bg-primary mt-1.5" />}
                        </div>
                        <span className="text-xs text-muted-foreground line-clamp-2">{n.message}</span>
                        {n.createdAt && (
                          <span className="text-[10px] text-muted-foreground mt-1">
                             {n.createdAt?.toDate ? n.createdAt.toDate().toLocaleString('pt-BR') : ''}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </PopoverContent>
          </Popover>
          </div>
        </header>
        <main className="flex-1 overflow-y-auto overflow-x-hidden bg-gradient-to-br from-slate-50 via-slate-50/80 to-slate-100/40 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950 relative w-full min-w-0">
          <div className="mx-auto max-w-7xl px-2.5 sm:px-6 py-4 sm:py-8 w-full min-w-0 max-w-full">
            <Breadcrumbs />
            <Outlet />
          </div>
        </main>
      </div>

      {/* Modal Bloqueante: Período de Testes Finalizado */}
      {isTrialExpired && (
        <div className="fixed inset-0 z-[100] bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-4">
          <div className="bg-card border border-border shadow-2xl rounded-2xl max-w-lg w-full p-6 sm:p-8 text-center space-y-5 animate-in fade-in-50 zoom-in-95">
            <div className="w-16 h-16 rounded-full bg-amber-500/10 text-amber-500 mx-auto flex items-center justify-center">
              <Clock className="w-8 h-8" />
            </div>

            <div className="space-y-2">
              <h3 className="text-xl sm:text-2xl font-black text-foreground tracking-tight">
                Período de Demonstração Finalizado
              </h3>
              <p className="text-sm text-muted-foreground leading-relaxed">
                Olá, <strong className="text-foreground">{user?.name}</strong>! O seu período de avaliação gratuita de {user?.trialDays || 15} dias do sistema <strong>Gestão Eclesiástica</strong> chegou ao fim.
              </p>
            </div>

            <div className="p-4 rounded-xl border border-border/80 bg-muted/30 text-left text-xs space-y-2.5">
              <div className="font-semibold text-foreground flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                Como ativar a licença oficial da sua congregação:
              </div>
              <p className="text-muted-foreground leading-relaxed">
                Para continuar utilizando todas as ferramentas de administração cristã, emissão de cartas com IA, tesouraria e escalas oficiais, fale diretamente com o desenvolvedor responsável:
              </p>
              <div className="pt-2 border-t border-border/50 text-foreground">
                <p className="font-bold text-sm">Carlito Carvalho Rodrigues</p>
                <p className="text-emerald-600 dark:text-emerald-400 font-semibold text-xs mt-0.5">
                  WhatsApp Oficial: (18) 99109-9608
                </p>
              </div>
            </div>

            <div className="flex flex-col gap-2.5 pt-2">
              <a
                href={`https://wa.me/5518991099608?text=${encodeURIComponent(`Olá Carlito! Concluí o período de testes do Gestão Eclesiástica (${user?.name} - ${user?.church || 'Igreja'}) e gostaria de contratar a licença definitiva para minha igreja.`)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full h-11 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl flex items-center justify-center gap-2 shadow-md hover:shadow-lg transition-all text-sm"
              >
                Conversar no WhatsApp com Carlito
              </a>
              <Button
                variant="outline"
                onClick={logout}
                className="w-full h-10 text-xs text-muted-foreground hover:text-foreground"
              >
                Sair do Sistema / Voltar à Tela Inicial
              </Button>
            </div>
          </div>
        </div>
      )}

      <OfflineIndicator />
      <GlobalSearchCommandPalette open={isSearchOpen} onOpenChange={setIsSearchOpen} />
      <AiCreditsModal />
    </div>
  )
}
