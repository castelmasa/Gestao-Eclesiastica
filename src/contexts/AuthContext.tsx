import React, { createContext, useContext, useState, useEffect } from 'react';
import { toast } from 'sonner';
import { auth, db } from '@/lib/firebase';
import { 
  GoogleAuthProvider, 
  signInWithPopup, 
  signOut, 
  onAuthStateChanged, 
  User as FirebaseUser,
  signInWithEmailAndPassword,
  signInAnonymously,
  updatePassword
} from 'firebase/auth';
import { doc, getDoc, collection, addDoc, getDocs, query, where, limit, onSnapshot } from 'firebase/firestore';
import { setDoc, updateDoc } from '@/lib/sandboxFirestore';
import { enterDemoSandbox, exitDemoSandbox, isDemoSession } from '@/lib/demoSandbox';

export interface UserPermissions {
  financeiro?: { view: boolean; add: boolean; edit: boolean; delete: boolean };
  secretaria?: { view: boolean; add: boolean; edit: boolean; delete: boolean };
  social?: { view: boolean; add: boolean; edit: boolean; delete: boolean };
  patrimonio?: { view: boolean; add: boolean; edit: boolean; delete: boolean };
  configuracoes?: { view: boolean; add: boolean; edit: boolean; delete: boolean };
  parametros?: { view: boolean; add: boolean; edit: boolean; delete: boolean };
  pastoral?: { view: boolean; add: boolean; edit: boolean; delete: boolean };
}

// Permissões mínimas para novos cadastros (acesso restrito para segurança da congregação)
export const NEW_USER_RESTRICTED_PERMISSIONS: UserPermissions = {
  financeiro: { view: false, add: false, edit: false, delete: false },
  secretaria: { view: false, add: false, edit: false, delete: false },
  social: { view: false, add: false, edit: false, delete: false },
  patrimonio: { view: false, add: false, edit: false, delete: false },
  parametros: { view: false, add: false, edit: false, delete: false },
  configuracoes: { view: false, add: false, edit: false, delete: false },
  pastoral: { view: false, add: false, edit: false, delete: false },
};

// Matriz oficial de Níveis de Acesso (Perfis) da Igreja
export const ROLE_PRESET_PERMISSIONS: Record<string, UserPermissions> = {
  'Administrador': {
    financeiro: { view: true, add: true, edit: true, delete: true },
    secretaria: { view: true, add: true, edit: true, delete: true },
    social: { view: true, add: true, edit: true, delete: true },
    patrimonio: { view: true, add: true, edit: true, delete: true },
    configuracoes: { view: true, add: true, edit: true, delete: true },
    parametros: { view: true, add: true, edit: true, delete: true },
    pastoral: { view: true, add: true, edit: true, delete: true },
  },
  'Pastor / Liderança': {
    pastoral: { view: true, add: true, edit: true, delete: true },
    secretaria: { view: true, add: true, edit: true, delete: false },
    social: { view: true, add: true, edit: true, delete: false },
    financeiro: { view: true, add: false, edit: false, delete: false },
    patrimonio: { view: true, add: false, edit: false, delete: false },
    parametros: { view: true, add: false, edit: false, delete: false },
    configuracoes: { view: false, add: false, edit: false, delete: false },
  },
  'Tesoureiro': {
    financeiro: { view: true, add: true, edit: true, delete: true },
    patrimonio: { view: true, add: true, edit: true, delete: false },
    secretaria: { view: true, add: false, edit: false, delete: false },
    social: { view: true, add: false, edit: false, delete: false },
    parametros: { view: true, add: false, edit: false, delete: false },
    configuracoes: { view: false, add: false, edit: false, delete: false },
    pastoral: { view: false, add: false, edit: false, delete: false },
  },
  'Secretária': {
    secretaria: { view: true, add: true, edit: true, delete: true },
    social: { view: true, add: true, edit: true, delete: false },
    patrimonio: { view: true, add: true, edit: true, delete: false },
    financeiro: { view: false, add: false, edit: false, delete: false },
    parametros: { view: true, add: false, edit: false, delete: false },
    configuracoes: { view: false, add: false, edit: false, delete: false },
    pastoral: { view: false, add: false, edit: false, delete: false },
  },
  'Assistência Social / Diaconia': {
    social: { view: true, add: true, edit: true, delete: true },
    secretaria: { view: true, add: false, edit: false, delete: false },
    patrimonio: { view: true, add: false, edit: false, delete: false },
    financeiro: { view: false, add: false, edit: false, delete: false },
    parametros: { view: false, add: false, edit: false, delete: false },
    configuracoes: { view: false, add: false, edit: false, delete: false },
    pastoral: { view: false, add: false, edit: false, delete: false },
  },
  'Membro': {
    financeiro: { view: false, add: false, edit: false, delete: false },
    secretaria: { view: false, add: false, edit: false, delete: false },
    social: { view: false, add: false, edit: false, delete: false },
    patrimonio: { view: false, add: false, edit: false, delete: false },
    parametros: { view: false, add: false, edit: false, delete: false },
    configuracoes: { view: false, add: false, edit: false, delete: false },
    pastoral: { view: false, add: false, edit: false, delete: false },
  },
  'Novo Usuário': NEW_USER_RESTRICTED_PERMISSIONS,
};

export const DEFAULT_COMMON_PERMISSIONS: UserPermissions = {
  financeiro: { view: false, add: false, edit: false, delete: false },
  secretaria: { view: false, add: false, edit: false, delete: false },
  social: { view: false, add: false, edit: false, delete: false },
  patrimonio: { view: false, add: false, edit: false, delete: false },
  parametros: { view: false, add: false, edit: false, delete: false },
  configuracoes: { view: false, add: false, edit: false, delete: false },
  pastoral: { view: false, add: false, edit: false, delete: false },
};

export interface User {
  id: string;
  name: string;
  email: string;
  phone?: string;
  church?: string;
  role: string;
  isDeveloper?: boolean;
  status?: 'trial' | 'active' | 'expired' | 'blocked' | 'exempt';
  createdAt?: string;
  expirationDate?: string | null;
  trialDays?: number;
  accessCount?: number;
  permissions?: UserPermissions;
  branch?: string;
}

export interface UnauthorizedGoogleInfo {
  name: string;
  email: string;
}

export function isRestrictedNewUser(u: User | null | undefined): boolean {
  if (!u) return true;
  if (u.role === 'Demonstração / Testador') return false;
  const roleLower = (u.role || '').toLowerCase();
  const isAdmin = roleLower === 'administrador';
  const isDev = Boolean(u.isDeveloper || roleLower === 'desenvolvedor' || roleLower === 'developer');
  if (isAdmin || isDev) return false;
  return Boolean(
    roleLower.includes('novo') ||
    roleLower.includes('visitante') ||
    (u.status === 'trial' && (!u.permissions || Object.values(u.permissions).every((p: any) => !p?.view)))
  );
}

interface AuthContextType {
  user: User | null;
  isDeveloper: boolean;
  unauthorizedGoogle: UnauthorizedGoogleInfo | null;
  clearUnauthorizedGoogle: () => void;
  loginWithGoogle: () => Promise<{ success: boolean; unauthorized?: UnauthorizedGoogleInfo; error?: string }>;
  loginWithEmail: (email: string, password?: string) => Promise<{ success: boolean; error?: string; code?: string }>;
  loginAsTester: (testerData: { name: string; email: string; phone: string; church?: string }) => Promise<{ success: boolean; error?: string }>;
  changePassword: (newPassword: string) => Promise<{ success: boolean; error?: string }>;
  logout: () => Promise<void>;
  loading: boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(() => {
    try {
      if (isDemoSession()) {
        const saved = localStorage.getItem('church_session_user');
        if (saved) return JSON.parse(saved);
      }
    } catch (e) {}
    return null;
  });
  const [loading, setLoading] = useState(() => {
    try {
      if (isDemoSession() && localStorage.getItem('church_session_user')) {
        return false;
      }
    } catch (e) {}
    return true;
  });

  const [unauthorizedGoogle, setUnauthorizedGoogle] = useState<UnauthorizedGoogleInfo | null>(null);
  const clearUnauthorizedGoogle = () => setUnauthorizedGoogle(null);

  const SUPER_ADMINS = ['castelmasa@gmail.com', 'carlitocr047@gmail.com'];

  const withTimeout = <T,>(promise: Promise<T>, ms = 5000, label = 'operação'): Promise<T> => {
    return Promise.race([
      promise,
      new Promise<T>((_, reject) =>
        setTimeout(() => reject(new Error(`Timeout (${ms}ms) em ${label}`)), ms)
      ),
    ]);
  };

  useEffect(() => {
    let isMounted = true;
    let docUnsubscribe: (() => void) | null = null;

    // Fail-safe para nunca travar a tela inicial caso o Firebase demore ou fique offline
    const loadingFailSafe = window.setTimeout(() => {
      if (isMounted) {
        setLoading(false);
      }
    }, 5000);

    const authUnsubscribe = onAuthStateChanged(auth, async (firebaseUser: FirebaseUser | null) => {
      if (!isMounted) return;
      if (docUnsubscribe) {
        docUnsubscribe();
        docUnsubscribe = null;
      }

      if (firebaseUser) {
        try {
          const sessionEmail = localStorage.getItem('church_authenticated_email') || '';
          const userEmail = (firebaseUser.email || sessionEmail || '').toLowerCase().trim();
          const isSuperAdmin = SUPER_ADMINS.includes(userEmail);
          const isManancialUser = userEmail === 'manancial7067@gmail.com';
          const now = new Date();

          // 1. Verificar documento por UID (com timeout para evitar travamento)
          let userDoc = await withTimeout(getDoc(doc(db, 'users', firebaseUser.uid)), 5000, 'users.getDoc');

          // 2. Se não existir pelo UID atual, procurar por email para vincular contas (ex: Google Login vs Email/Senha)
          if (!userDoc.exists() && userEmail) {
            try {
              const q = query(collection(db, 'users'), where('email', '==', userEmail));
              const qSnap = await withTimeout(getDocs(q), 5000, 'users.getDocs');
              if (!qSnap.empty) {
                const existingData = qSnap.docs[0].data();
                // Copia/migra os dados do usuário com mesmo email para o UID atual autenticado
                await withTimeout(
                  setDoc(doc(db, 'users', firebaseUser.uid), {
                    ...existingData,
                    email: userEmail,
                    name: existingData.name || firebaseUser.displayName || 'Usuário',
                    updatedAt: now.toISOString()
                  }, { merge: true }),
                  5000,
                  'users.migrateSetDoc'
                );
                userDoc = await withTimeout(getDoc(doc(db, 'users', firebaseUser.uid)), 5000, 'users.getDocAfterMigrate');
              } else {
                const sanitizedDocId = userEmail.replace(/[^a-zA-Z0-9]/g, "_");
                const fallbackDoc = await withTimeout(
                  getDoc(doc(db, 'users', `usr_${sanitizedDocId}`)),
                  5000,
                  'users.fallbackGetDoc'
                );
                if (fallbackDoc.exists()) {
                  const existingData = fallbackDoc.data();
                  await withTimeout(
                    setDoc(doc(db, 'users', firebaseUser.uid), {
                      ...existingData,
                      email: userEmail,
                      name: existingData.name || firebaseUser.displayName || 'Usuário',
                      updatedAt: now.toISOString()
                    }, { merge: true }),
                    5000,
                    'users.fallbackMigrateSetDoc'
                  );
                  userDoc = await withTimeout(getDoc(doc(db, 'users', firebaseUser.uid)), 5000, 'users.getDocAfterFallback');
                }
              }
            } catch (queryErr) {
              console.warn("Aviso ao buscar usuário prévio por e-mail:", queryErr);
            }
          }

          if (userDoc.exists()) {
            let data = userDoc.data() as User;
            let updates: any = {};
            let currentStatus = data.status || 'active';

            // Override super admins automaticamente
            if (isSuperAdmin && currentStatus !== 'exempt') {
              currentStatus = 'exempt';
              updates.status = 'exempt';
              updates.role = 'Administrador';
              updates.expirationDate = null;
            }

            // Resolução DEFINITIVA para o usuário manancial7067@gmail.com:
            // Garante acesso ativo permanente/vitalício conforme concedido pelo administrador
            if (isManancialUser) {
              currentStatus = 'active';
              updates.status = 'active';
              updates.expirationDate = null;
              if (!data.permissions) {
                updates.permissions = {
                  financeiro: { view: true, add: true, edit: true, delete: false },
                  secretaria: { view: true, add: true, edit: true, delete: false },
                  patrimonio: { view: true, add: false, edit: false, delete: false },
                  configuracoes: { view: false, add: false, edit: false, delete: false },
                  parametros: { view: false, add: false, edit: false, delete: false },
                };
              }
            } else if (currentStatus === 'active') {
              // Se o status foi marcado como ATIVO pelo administrador, mas a expirationDate era antiga/passada,
              // auto-recupera a vigência estendendo +30 dias a partir de hoje (ou trialDays)
              if (data.expirationDate && new Date(data.expirationDate) < now) {
                const extended = new Date();
                extended.setDate(extended.getDate() + (data.trialDays || 30));
                updates.expirationDate = extended.toISOString();
                data.expirationDate = extended.toISOString();
              }
            } else if (currentStatus === 'trial') {
              // Auto-recupera usuários criados para que não sejam bloqueados de imediato
              if (data.expirationDate && new Date(data.expirationDate) < now) {
                const extended = new Date();
                extended.setDate(extended.getDate() + (data.trialDays || 30));
                updates.expirationDate = extended.toISOString();
                data.expirationDate = extended.toISOString();
                currentStatus = 'active';
                updates.status = 'active';
              }
            }

            if (Object.keys(updates).length > 0) {
              try {
                await withTimeout(updateDoc(doc(db, 'users', firebaseUser.uid), updates), 4000, 'users.updateDoc');
              } catch (updateError) {
                console.warn("Não foi possível atualizar dados de acesso no Firestore:", updateError);
              }
            }

            if (currentStatus !== 'exempt' && currentStatus !== 'blocked' && currentStatus !== 'expired' && data.expirationDate) {
              const diffTime = new Date(data.expirationDate).getTime() - now.getTime();
              const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
              if (diffDays > 0 && diffDays <= 3) {
                toast.error(`Acesso Limitado em breve: Sua licença expira em ${diffDays} dia(s). Renove agora para evitar o bloqueio.`, { duration: 10000 });
              } else if (diffDays > 3 && diffDays <= 15) {
                toast.warning(`Aviso de Renovação: Sua licença expira em ${diffDays} dias.`, { duration: 8000 });
              }
            }

            const isDev = isSuperAdmin || (data.role || '').toLowerCase() === 'desenvolvedor' || (data.role || '').toLowerCase() === 'developer' || data.isDeveloper === true;
            const isNovo = (data.role || '').toLowerCase().includes('novo') || (data.role || '').toLowerCase().includes('visitante');

            const basePerms = isSuperAdmin ? ROLE_PRESET_PERMISSIONS['Administrador'] :
              isNovo ? ROLE_PRESET_PERMISSIONS['Novo Usuário'] :
              (data.role && ROLE_PRESET_PERMISSIONS[data.role]) ? ROLE_PRESET_PERMISSIONS[data.role] : DEFAULT_COMMON_PERMISSIONS;

            const existingPerms = updates.permissions || data.permissions;
            const effectivePerms: UserPermissions = {
              financeiro: { ...basePerms.financeiro, ...(existingPerms?.financeiro || {}) },
              secretaria: { ...basePerms.secretaria, ...(existingPerms?.secretaria || {}) },
              social: { ...basePerms.social, ...(existingPerms?.social || {}) },
              patrimonio: { ...basePerms.patrimonio, ...(existingPerms?.patrimonio || {}) },
              parametros: { ...basePerms.parametros, ...(existingPerms?.parametros || {}) },
              configuracoes: isSuperAdmin ? { view: true, add: true, edit: true, delete: true } : (isNovo ? { view: false, add: false, edit: false, delete: false } : { ...basePerms.configuracoes, ...(existingPerms?.configuracoes || {}) }),
              pastoral: isSuperAdmin ? { view: true, add: true, edit: true, delete: true } : (isNovo ? { view: false, add: false, edit: false, delete: false } : { ...basePerms.pastoral, ...(existingPerms?.pastoral || {}) }),
            };

            setUser({
              id: firebaseUser.uid,
              name: data.name || firebaseUser.displayName || 'Usuário',
              email: data.email || firebaseUser.email || '',
              role: updates.role || data.role || 'Novo Usuário',
              isDeveloper: isDev,
              status: currentStatus,
              createdAt: data.createdAt,
              expirationDate: updates.expirationDate !== undefined ? updates.expirationDate : data.expirationDate,
              trialDays: data.trialDays,
              accessCount: updates.accessCount,
              permissions: effectivePerms,
              branch: data.branch || 'all'
            });

            // Ouvinte em tempo real para refletir ativações de licença instantaneamente
            docUnsubscribe = onSnapshot(doc(db, 'users', firebaseUser.uid), (snapshot) => {
              if (snapshot.exists()) {
                const freshData = snapshot.data() as User;
                const freshEmail = (freshData.email || firebaseUser.email || '').toLowerCase().trim();
                const freshIsDev = SUPER_ADMINS.includes(freshEmail) || (freshData.role || '').toLowerCase() === 'desenvolvedor' || freshData.isDeveloper === true;
                const freshIsNovo = (freshData.role || '').toLowerCase().includes('novo') || (freshData.role || '').toLowerCase().includes('visitante');
                let freshStatus = freshData.status || 'active';
                if (freshEmail === 'manancial7067@gmail.com') freshStatus = 'active';

                const snapBase = freshIsDev ? ROLE_PRESET_PERMISSIONS['Administrador'] :
                  freshIsNovo ? ROLE_PRESET_PERMISSIONS['Novo Usuário'] :
                  (freshData.role && ROLE_PRESET_PERMISSIONS[freshData.role]) ? ROLE_PRESET_PERMISSIONS[freshData.role] : DEFAULT_COMMON_PERMISSIONS;

                const freshPerms: UserPermissions = {
                  financeiro: { ...snapBase.financeiro, ...(freshData.permissions?.financeiro || {}) },
                  secretaria: { ...snapBase.secretaria, ...(freshData.permissions?.secretaria || {}) },
                  social: { ...snapBase.social, ...(freshData.permissions?.social || {}) },
                  patrimonio: { ...snapBase.patrimonio, ...(freshData.permissions?.patrimonio || {}) },
                  parametros: { ...snapBase.parametros, ...(freshData.permissions?.parametros || {}) },
                  configuracoes: freshIsDev ? { view: true, add: true, edit: true, delete: true } : (freshIsNovo ? { view: false, add: false, edit: false, delete: false } : { ...snapBase.configuracoes, ...(freshData.permissions?.configuracoes || {}) }),
                  pastoral: freshIsDev ? { view: true, add: true, edit: true, delete: true } : (freshIsNovo ? { view: false, add: false, edit: false, delete: false } : { ...snapBase.pastoral, ...(freshData.permissions?.pastoral || {}) }),
                };

                setUser(prev => prev ? {
                  ...prev,
                  name: freshData.name || prev.name,
                  role: freshData.role || prev.role,
                  status: freshStatus,
                  permissions: freshPerms,
                  expirationDate: freshData.expirationDate,
                  trialDays: freshData.trialDays,
                  isDeveloper: freshIsDev
                } : null);
              }
            }, (snapError) => {
              console.warn("Erro no listener de usuário:", snapError);
            });

          } else if (isSuperAdmin || isManancialUser) {
            // Provisiona apenas Super Admins / usuário autorizado vitalício
            const newUserRole = isSuperAdmin ? 'Desenvolvedor' : 'Administrador';
            const newUser = {
              name: firebaseUser.displayName || (isSuperAdmin ? 'Desenvolvedor' : 'Administrador'),
              email: userEmail,
              role: newUserRole,
              isDeveloper: isSuperAdmin,
              status: 'active',
              createdAt: now.toISOString(),
              expirationDate: null,
              trialDays: 30,
              accessCount: 1,
              branch: 'all',
              permissions: ROLE_PRESET_PERMISSIONS['Administrador']
            };

            await withTimeout(setDoc(doc(db, 'users', firebaseUser.uid), newUser), 4000, 'users.provisionSuperAdmin');

            setUser({
              id: firebaseUser.uid,
              ...newUser
            } as User);
          } else {
            // Conta Google desconhecida / sem pré-cadastro na igreja:
            // Bloqueia entrada na produção e direciona para o Modo Demonstração (Sandbox Vazio)
            const blockedInfo: UnauthorizedGoogleInfo = {
              name: firebaseUser.displayName || userEmail.split('@')[0] || 'Visitante',
              email: userEmail
            };
            setUnauthorizedGoogle(blockedInfo);
            localStorage.removeItem('church_session_user');
            localStorage.removeItem('church_authenticated_email');
            setUser(null);
            try {
              await signOut(auth);
            } catch {}
          }
        } catch (error) {
          console.error("Erro ao buscar dados do usuário:", error);
          const fbEmail = (firebaseUser.email || '').toLowerCase().trim();
          const isDevFall = SUPER_ADMINS.includes(fbEmail);
          const isManancialFall = fbEmail === 'manancial7067@gmail.com';
          if (isDevFall || isManancialFall) {
            setUser({
              id: firebaseUser.uid,
              name: firebaseUser.displayName || 'Usuário',
              email: fbEmail,
              role: isDevFall ? 'Desenvolvedor' : 'Administrador',
              isDeveloper: isDevFall,
              status: 'active',
              permissions: ROLE_PRESET_PERMISSIONS['Administrador'],
              accessCount: 1
            } as User);
          } else {
            // Falha segura (fail-closed): não libera produção em caso de erro de consulta para conta não autorizada
            setUnauthorizedGoogle({
              name: firebaseUser.displayName || fbEmail.split('@')[0] || 'Visitante',
              email: fbEmail
            });
            localStorage.removeItem('church_session_user');
            localStorage.removeItem('church_authenticated_email');
            setUser(null);
            try {
              await signOut(auth);
            } catch {}
          }
        }
      } else {
        if (isDemoSession()) {
          const saved = localStorage.getItem('church_session_user');
          if (saved) {
            try {
              setUser(JSON.parse(saved));
            } catch (e) {
              setUser(null);
            }
          } else {
            setUser(null);
          }
        } else {
          localStorage.removeItem('church_session_user');
          localStorage.removeItem('church_authenticated_email');
          setUser(null);
        }
      }
      window.clearTimeout(loadingFailSafe);
      if (isMounted) {
        setLoading(false);
      }
    });

    return () => {
      isMounted = false;
      window.clearTimeout(loadingFailSafe);
      authUnsubscribe();
      if (docUnsubscribe) docUnsubscribe();
    };
  }, []);

  const loginWithGoogle = async () => {
    try {
      if (isDemoSession()) {
        exitDemoSandbox();
      }
      setUnauthorizedGoogle(null);
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      const cred = await signInWithPopup(auth, provider);
      const fbUser = cred.user;
      const cleanEmail = (fbUser.email || '').toLowerCase().trim();
      const isSuper = SUPER_ADMINS.includes(cleanEmail);
      const isManancial = cleanEmail === 'manancial7067@gmail.com';

      if (!isSuper && !isManancial) {
        let isAuthorizedUser = false;
        try {
          const uidDoc = await getDoc(doc(db, 'users', fbUser.uid));
          if (uidDoc.exists()) {
            isAuthorizedUser = true;
          } else if (cleanEmail) {
            const qSnap = await getDocs(query(collection(db, 'users'), where('email', '==', cleanEmail), limit(1)));
            if (!qSnap.empty) {
              isAuthorizedUser = true;
            } else {
              const sanitizedDocId = cleanEmail.replace(/[^a-zA-Z0-9]/g, "_");
              const fallbackDoc = await getDoc(doc(db, 'users', `usr_${sanitizedDocId}`));
              if (fallbackDoc.exists()) {
                isAuthorizedUser = true;
              }
            }
          }
        } catch {
          isAuthorizedUser = false;
        }

        if (!isAuthorizedUser) {
          const blockedInfo: UnauthorizedGoogleInfo = {
            name: fbUser.displayName || cleanEmail.split('@')[0] || 'Visitante',
            email: cleanEmail
          };
          setUnauthorizedGoogle(blockedInfo);
          localStorage.removeItem('church_session_user');
          localStorage.removeItem('church_authenticated_email');
          setUser(null);
          try {
            await signOut(auth);
          } catch {}
          return { success: false, unauthorized: blockedInfo };
        }
      }

      return { success: true };
    } catch (error: any) {
      console.error('Error logging in with Google:', error);
      return { success: false, error: error?.message || "Erro ao autenticar com Google." };
    }
  };

  const loginWithEmail = async (email: string, password?: string) => {
    try {
      if (isDemoSession()) {
        exitDemoSandbox();
      }
      const cleanEmail = (email || '').trim().toLowerCase();
      const cleanPassword = (password || '').trim();
      if (!cleanEmail) return { success: false, error: "Por favor, informe seu e-mail." };
      if (!cleanPassword) return { success: false, error: "Por favor, informe sua senha." };

      const finishLogin = (userDocData: any, docId: string) => {
        const isSuper = SUPER_ADMINS.includes(cleanEmail);
        const resolvedRole = userDocData.role || (isSuper ? 'Desenvolvedor' : 'Novo Usuário');
        const isDev = isSuper || (resolvedRole || '').toLowerCase() === 'desenvolvedor';
        const isNovo = (resolvedRole || '').toLowerCase().includes('novo') || (resolvedRole || '').toLowerCase().includes('visitante');

        const basePerms = isSuper ? ROLE_PRESET_PERMISSIONS['Administrador'] :
          isNovo ? ROLE_PRESET_PERMISSIONS['Novo Usuário'] :
          (resolvedRole && ROLE_PRESET_PERMISSIONS[resolvedRole]) ? ROLE_PRESET_PERMISSIONS[resolvedRole] : DEFAULT_COMMON_PERMISSIONS;

        const effectivePerms: UserPermissions = {
          financeiro: { ...basePerms.financeiro, ...(userDocData.permissions?.financeiro || {}) },
          secretaria: { ...basePerms.secretaria, ...(userDocData.permissions?.secretaria || {}) },
          social: { ...basePerms.social, ...(userDocData.permissions?.social || {}) },
          patrimonio: { ...basePerms.patrimonio, ...(userDocData.permissions?.patrimonio || {}) },
          parametros: { ...basePerms.parametros, ...(userDocData.permissions?.parametros || {}) },
          configuracoes: isSuper ? { view: true, add: true, edit: true, delete: true } : (isNovo ? { view: false, add: false, edit: false, delete: false } : { ...basePerms.configuracoes, ...(userDocData.permissions?.configuracoes || {}) }),
          pastoral: isSuper ? { view: true, add: true, edit: true, delete: true } : (isNovo ? { view: false, add: false, edit: false, delete: false } : { ...basePerms.pastoral, ...(userDocData.permissions?.pastoral || {}) }),
        };

        const activeUser: User = {
          id: docId,
          name: userDocData.name || cleanEmail.split('@')[0],
          email: cleanEmail,
          role: resolvedRole,
          isDeveloper: isDev,
          status: userDocData.status || 'active',
          permissions: effectivePerms,
          branch: userDocData.branch || 'all',
          accessCount: (userDocData.accessCount || 0) + 1,
          createdAt: userDocData.createdAt || new Date().toISOString(),
          expirationDate: userDocData.expirationDate ?? null
        };

        setUser(activeUser);
        localStorage.setItem('church_session_user', JSON.stringify(activeUser));
        localStorage.setItem('church_authenticated_email', cleanEmail);
        return { success: true };
      };

      // Autentica primeiro no Firebase Auth para garantir sessão autenticada (request.auth != null)
      const cred = await signInWithEmailAndPassword(auth, cleanEmail, cleanPassword);
      localStorage.setItem('church_authenticated_email', cleanEmail);

      // Localiza o perfil do usuário já autenticado no Firestore
      let foundDoc: any = null;
      let userData: any = null;

      try {
        const uidDoc = await getDoc(doc(db, 'users', cred.user.uid));
        if (uidDoc.exists()) {
          foundDoc = uidDoc;
          userData = uidDoc.data();
        } else {
          const q = query(collection(db, 'users'), where('email', '==', cleanEmail), limit(1));
          const qSnap = await getDocs(q);
          if (!qSnap.empty) {
            foundDoc = qSnap.docs[0];
            userData = foundDoc.data();
          } else {
            const sanitizedDocId = cleanEmail.replace(/[^a-zA-Z0-9]/g, "_");
            const fallbackDoc = await getDoc(doc(db, 'users', `usr_${sanitizedDocId}`));
            if (fallbackDoc.exists()) {
              foundDoc = fallbackDoc;
              userData = fallbackDoc.data();
            }
          }
        }
      } catch (e) {
        console.warn("Aviso ao carregar perfil no Firestore após login:", e);
      }

      if (foundDoc && userData) {
        if (userData.status === 'blocked') {
          try { await signOut(auth); } catch {}
          localStorage.removeItem('church_session_user');
          localStorage.removeItem('church_authenticated_email');
          setUser(null);
          return { success: false, error: "Seu acesso foi bloqueado pelo administrador." };
        }
        return finishLogin(userData, cred.user.uid);
      }

      return { success: true };
    } catch (fbError: any) {
      console.error('Error logging in with email:', fbError);
      if (fbError?.code === 'auth/invalid-credential' || fbError?.code === 'auth/wrong-password') {
        return { success: false, error: "E-mail ou senha incorretos." };
      }
      if (fbError?.code === 'auth/user-not-found') {
        return { success: false, error: "Nenhum usuário encontrado com este e-mail." };
      }
      if (fbError?.code === 'auth/too-many-requests') {
        return { success: false, error: "Muitas tentativas de login. Aguarde alguns instantes e tente novamente." };
      }
      return {
        success: false,
        error: fbError?.message || "Usuário não autenticado ou sem cadastro ativo nesta igreja."
      };
    }
  };

  const changePassword = async (newPassword: string) => {
    try {
      if (auth.currentUser) {
        await updatePassword(auth.currentUser, newPassword);
        return { success: true };
      }
      return { success: false, error: "Usuário não autenticado." };
    } catch (error: any) {
      console.error('Error changing password:', error);
      return { success: false, error: error.message };
    }
  };

  const loginAsTester = async (testerData: { name: string; email: string; phone: string; church?: string }) => {
    try {
      const cleanEmail = (testerData.email || '').trim().toLowerCase();
      const cleanName = (testerData.name || '').trim();
      const cleanPhone = (testerData.phone || '').trim();
      const cleanChurch = (testerData.church || '').trim();

      if (!cleanName) return { success: false, error: "Por favor, informe seu nome completo." };
      if (!cleanEmail || !cleanEmail.includes('@')) return { success: false, error: "Por favor, informe um e-mail válido." };
      if (!cleanPhone || cleanPhone.length < 8) return { success: false, error: "Por favor, informe seu celular / WhatsApp com DDD." };

      let trialDays = 15;
      try {
        const savedDefault = localStorage.getItem('system_default_trial_days');
        if (savedDefault) trialDays = parseInt(savedDefault, 10) || 15;
      } catch {}

      // Verifica controle de prazo local (modo sandbox isolado sem consultas não autenticadas ao Firestore)
      let existingCreatedAt: string | null = null;
      let existingExpDate: string | null = null;

      try {
        const prevLocal = localStorage.getItem(`church_tester_exp_${cleanEmail}`);
        if (prevLocal) {
          const parsed = JSON.parse(prevLocal);
          existingCreatedAt = parsed.createdAt;
          existingExpDate = parsed.expirationDate;
        }
      } catch {}

      const now = new Date();
      const createdAtStr = existingCreatedAt || now.toISOString();
      let expirationDateStr = existingExpDate;

      if (!expirationDateStr) {
        const trialEnd = new Date(new Date(createdAtStr).getTime() + trialDays * 24 * 60 * 60 * 1000);
        expirationDateStr = trialEnd.toISOString();
      }

      const isExpired = new Date(expirationDateStr) < now;
      const initialStatus: 'trial' | 'expired' = isExpired ? 'expired' : 'trial';

      const leadPayload = {
        name: cleanName,
        email: cleanEmail,
        phone: cleanPhone,
        church: cleanChurch,
        createdAt: createdAtStr,
        expirationDate: expirationDateStr,
        trialDays,
        status: initialStatus,
        lastAccessedAt: now.toISOString(),
        userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : 'Desconhecido'
      };

      // Salva no localStorage para persistência local
      try {
        const historyRaw = localStorage.getItem('church_leads_history');
        const history = historyRaw ? JSON.parse(historyRaw) : [];
        history.unshift(leadPayload);
        localStorage.setItem('church_leads_history', JSON.stringify(history.slice(0, 50)));
        localStorage.setItem('church_tester_registered', JSON.stringify(leadPayload));
        localStorage.setItem(`church_tester_exp_${cleanEmail}`, JSON.stringify({
          createdAt: createdAtStr,
          expirationDate: expirationDateStr,
          trialDays
        }));
      } catch {}

      // Cria a sessão de demonstração com controle de prazo de validade
      const testerUser: User = {
        id: `tester_${cleanEmail.replace(/[^a-zA-Z0-9]/g, '_')}`,
        name: cleanName,
        email: cleanEmail,
        phone: cleanPhone,
        church: cleanChurch,
        role: 'Demonstração / Testador',
        isDeveloper: false,
        status: initialStatus,
        trialDays,
        permissions: ROLE_PRESET_PERMISSIONS['Administrador'],
        branch: 'all',
        createdAt: createdAtStr,
        expirationDate: expirationDateStr
      };

      // Salva sessão do testador e ativa o Sandbox Vazio Isolado no Navegador
      localStorage.setItem('church_session_user', JSON.stringify(testerUser));
      localStorage.setItem('church_authenticated_email', cleanEmail);
      enterDemoSandbox(testerUser);
      setUser(testerUser);

      return { success: true };
    } catch (e: any) {
      console.error('Erro ao registrar testador:', e);
      return { success: false, error: e.message || "Erro ao liberar acesso de teste." };
    }
  };

  const logout = async () => {
    try {
      localStorage.removeItem('church_session_user');
      localStorage.removeItem('church_authenticated_email');
      setUnauthorizedGoogle(null);
      exitDemoSandbox();
      await signOut(auth);
    } catch (error) {
      console.error('Error signing out:', error);
    }
    setUser(null);
  };
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
      </div>
    );
  }

  const isDeveloperUser = Boolean(
    user?.isDeveloper ||
    user?.role?.toLowerCase() === 'desenvolvedor' ||
    user?.role?.toLowerCase() === 'developer' ||
    (user?.email && SUPER_ADMINS.includes(user.email))
  );

  return (
    <AuthContext.Provider value={{ user, isDeveloper: isDeveloperUser, unauthorizedGoogle, clearUnauthorizedGoogle, loginWithGoogle, loginWithEmail, loginAsTester, changePassword, logout, loading }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
