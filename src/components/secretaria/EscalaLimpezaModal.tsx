import React, { useState, useEffect, useMemo } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Sparkles,
  Calendar,
  Clock,
  Plus,
  Trash2,
  Edit2,
  Printer,
  Download,
  Check,
  Save,
  Users,
  FileText,
  Brush,
  CheckCircle2,
  Home,
  AlertTriangle,
  Image as ImageIcon
} from "lucide-react";
import { toast } from "sonner";
import { db } from "@/lib/firebase";
import {
  collection,
  onSnapshot,
  setDoc,
  deleteDoc,
  doc,
  serverTimestamp
} from "@/lib/sandboxFirestore";
import { printDocument, downloadElementAsPdf, downloadElementAsImage } from "@/lib/printUtils";
import { getRegisteredChurchLogo } from "@/lib/churchLogoHelper";

export interface LimpezaEscalaItem {
  id: string;
  data: string; // YYYY-MM-DD
  dataAlternativa?: string; // YYYY-MM-DD or free text e.g. "14/11/2026"
  dataTextoPersonalizado?: string; // e.g. "Dia 07/11 ou Dia 14/11"
  horario: string; // HH:MM or empty string
  equipe: string; // Ex: Equipe 1 - Irmãs da Coluna
  coordenador: string;
  voluntarios: string; // Nomes separados por vírgula ou lista
  setores: string[]; // Nave, Banheiros, Cozinha, etc.
  observacoes?: string;
}

interface EscalaLimpezaModalProps {
  isOpen: boolean;
  onClose: () => void;
  members?: Array<{ id?: string; name: string; phone?: string; role?: string }>;
  churchData?: any;
  activeBranchName?: string;
  activeBranchId?: string;
}

const SETORES_PADRAO = [
  "Não especificado",
  "Nave Principal & Altar / Púlpito",
  "Banheiros Masculino & Feminino",
  "Galeria / Mezanino & Sala de Som",
  "Salas das Crianças / Berçário / EBD",
  "Cozinha / Cantina & Salão Social",
  "Calçada, Entrada & Pátio Externo"
];

const EQUIPES_SUGERIDAS = [
  "Equipe 1 - Círculo de Oração & Mulheres",
  "Equipe 2 - Jovens & Adolescentes",
  "Equipe 3 - Homens & Diaconato",
  "Equipe 4 - Casais & Famílias",
  "Equipe 5 - Voluntários Gerais",
  "Equipe Especial - Pré-Santa Ceia"
];

const VERSO_LIMPEZA = "«E tudo quanto fizerdes, fazei-o de todo o coração, como ao Senhor e não aos homens.» (Colossenses 3:23)";

export function EscalaLimpezaModal({
  isOpen,
  onClose,
  members = [],
  churchData,
  activeBranchName = "2ª Congregação",
  activeBranchId = "sede"
}: EscalaLimpezaModalProps) {
  const [activeTab, setActiveTab] = useState<'editor' | 'preview'>('editor');
  const [escalas, setEscalas] = useState<LimpezaEscalaItem[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [itemToDelete, setItemToDelete] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  // Anexo 3: Responsável pela Criação da Escala
  const [responsavelCriacaoEscala, setResponsavelCriacaoEscala] = useState<string>(() => {
    return churchData?.secretario || churchData?.responsavelEscala || "Responsável pela Secretaria / Zeladoria";
  });

  const [formData, setFormData] = useState<LimpezaEscalaItem>({
    id: "",
    data: new Date().toISOString().split("T")[0],
    dataAlternativa: "",
    dataTextoPersonalizado: "",
    horario: "",
    equipe: "Equipe 1 - Círculo de Oração & Mulheres",
    coordenador: "",
    voluntarios: "",
    setores: ["Não especificado"],
    observacoes: "Favor trazer luvas e produtos de limpeza autorizados."
  });

  // Cadastrar / Gerenciar / Editar Equipes (Anexo 3)
  const [customTeams, setCustomTeams] = useState<Array<{ id: string; name: string; leader?: string; members?: string }>>(() => {
    try {
      const saved = localStorage.getItem("church_limpeza_custom_teams");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {}
    return [];
  });
  const [isTeamModalOpen, setIsTeamModalOpen] = useState(false);
  const [editingTeamId, setEditingTeamId] = useState<string | null>(null);
  const [newTeamName, setNewTeamName] = useState("");
  const [newTeamLeader, setNewTeamLeader] = useState("");
  const [newTeamMembers, setNewTeamMembers] = useState("");

  const handleOpenNewTeamModal = () => {
    setEditingTeamId(null);
    setNewTeamName("");
    setNewTeamLeader("");
    setNewTeamMembers("");
    setIsTeamModalOpen(true);
  };

  const handleEditCustomTeam = (team: { id: string; name: string; leader?: string; members?: string }) => {
    setEditingTeamId(team.id);
    setNewTeamName(team.name);
    setNewTeamLeader(team.leader || "");
    setNewTeamMembers(team.members || "");
    setIsTeamModalOpen(true);
  };

  const handleSaveNewTeam = () => {
    if (!newTeamName.trim()) {
      toast.error("Por favor, digite o nome da equipe.");
      return;
    }

    if (editingTeamId) {
      // Atualizando equipe existente
      const updated = customTeams.map(t => {
        if (t.id === editingTeamId) {
          return {
            ...t,
            name: newTeamName.trim(),
            leader: newTeamLeader.trim(),
            members: newTeamMembers.trim()
          };
        }
        return t;
      });
      setCustomTeams(updated);
      localStorage.setItem("church_limpeza_custom_teams", JSON.stringify(updated));

      // Se a equipe editada estiver selecionada no formulário, atualiza os dados
      if (formData.equipe === customTeams.find(t => t.id === editingTeamId)?.name || formData.equipe === newTeamName.trim()) {
        setFormData(prev => ({
          ...prev,
          equipe: newTeamName.trim(),
          coordenador: newTeamLeader.trim() || prev.coordenador,
          voluntarios: newTeamMembers.trim() || prev.voluntarios
        }));
      }

      toast.success(`Equipe "${newTeamName.trim()}" atualizada com sucesso!`);
    } else {
      // Criando nova equipe
      const newTeam = {
        id: `team_${Date.now()}`,
        name: newTeamName.trim(),
        leader: newTeamLeader.trim(),
        members: newTeamMembers.trim()
      };
      const updated = [...customTeams, newTeam];
      setCustomTeams(updated);
      localStorage.setItem("church_limpeza_custom_teams", JSON.stringify(updated));
      
      setFormData(prev => ({
        ...prev,
        equipe: newTeam.name,
        coordenador: newTeam.leader || prev.coordenador,
        voluntarios: newTeam.members || prev.voluntarios
      }));
      toast.success(`Equipe "${newTeam.name}" cadastrada com sucesso!`);
    }

    setEditingTeamId(null);
    setNewTeamName("");
    setNewTeamLeader("");
    setNewTeamMembers("");
    setIsTeamModalOpen(false);
  };

  const handleDeleteCustomTeam = (teamId: string) => {
    const updated = customTeams.filter(t => t.id !== teamId);
    setCustomTeams(updated);
    localStorage.setItem("church_limpeza_custom_teams", JSON.stringify(updated));
    if (editingTeamId === teamId) {
      setEditingTeamId(null);
      setNewTeamName("");
    }
    toast.info("Equipe removida.");
  };

  const churchLogo = getRegisteredChurchLogo(activeBranchId) || churchData?.logoDataUrl || null;
  const churchName = churchData?.nome || `Igreja Evang. Pentecostal O Brasil para Cristo - ${activeBranchName}`;

  // Carrega escalas do Firestore
  useEffect(() => {
    const docRef = collection(db, "escalas_limpeza");
    const unsubscribe = onSnapshot(docRef, (snapshot) => {
      const items: LimpezaEscalaItem[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data();
        if (!data.branchId || data.branchId === activeBranchId) {
          items.push({ id: docSnap.id, ...data } as LimpezaEscalaItem);
        }
      });
      items.sort((a, b) => a.data.localeCompare(b.data) || (a.horario || "").localeCompare(b.horario || ""));
      setEscalas(items);
    }, (err) => {
      console.warn("Erro ao carregar escalas de limpeza:", err);
      try {
        const local = localStorage.getItem("escala_limpeza_local");
        if (local) setEscalas(JSON.parse(local));
      } catch {}
    });

    return () => unsubscribe();
  }, [activeBranchId]);

  // Toggle Setor
  const handleToggleSetor = (setor: string) => {
    setFormData(prev => ({
      ...prev,
      setores: prev.setores.includes(setor)
        ? prev.setores.filter(s => s !== setor)
        : [...prev.setores, setor]
    }));
  };

  // Salvar Item
  const handleSaveItem = async () => {
    if (!formData.data && !formData.dataTextoPersonalizado) {
      toast.error("Informe a data da escala de limpeza.");
      return;
    }
    if (!formData.equipe) {
      toast.error("Informe o nome da equipe responsável.");
      return;
    }

    setIsSaving(true);
    const toastId = toast.loading(editingId ? "Atualizando escala de limpeza..." : "Gravando escala de limpeza...");
    const itemId = editingId || `limp_${Date.now()}`;
    const payload: LimpezaEscalaItem = {
      ...formData,
      id: itemId
    };

    try {
      setEscalas(prev => {
        const idx = prev.findIndex(item => item.id === itemId);
        let updated: LimpezaEscalaItem[];
        if (idx >= 0) {
          updated = [...prev];
          updated[idx] = payload;
        } else {
          updated = [...prev, payload];
        }
        updated.sort((a, b) => a.data.localeCompare(b.data) || (a.horario || "").localeCompare(b.horario || ""));
        localStorage.setItem("escala_limpeza_local", JSON.stringify(updated));
        return updated;
      });

      await Promise.race([
        setDoc(doc(db, "escalas_limpeza", itemId), {
          ...payload,
          branchId: activeBranchId,
          updatedAt: serverTimestamp()
        }),
        new Promise((_, reject) => setTimeout(() => reject(new Error("firestore_save_timeout")), 3000))
      ]);

      toast.success(editingId ? "Escala atualizada com sucesso!" : "Escala de limpeza gravada!", { id: toastId });

      setEditingId(null);
      setFormData({
        id: "",
        data: formData.data,
        dataAlternativa: "",
        dataTextoPersonalizado: "",
        horario: "",
        equipe: "Equipe 2 - Jovens & Adolescentes",
        coordenador: "",
        voluntarios: "",
        setores: [...SETORES_PADRAO],
        observacoes: ""
      });
    } catch (err) {
      console.warn("Firestore save timeout/error (salvo localmente):", err);
      toast.success(editingId ? "Escala atualizada com sucesso!" : "Escala de limpeza gravada!", { id: toastId });
      setEditingId(null);
    } finally {
      setIsSaving(false);
    }
  };

  // Excluir Item (Anexo 3: Sem window.confirm nativo)
  const handleDeleteItem = (id: string) => {
    setItemToDelete(id);
  };

  const confirmDeleteItem = async () => {
    if (!itemToDelete) return;
    const targetId = itemToDelete;
    setIsDeleting(true);
    const toastId = toast.loading("Removendo escala de limpeza...");

    try {
      setEscalas(prev => {
        const filtered = prev.filter(item => item.id !== targetId);
        try {
          localStorage.setItem("escala_limpeza_local", JSON.stringify(filtered));
        } catch {}
        return filtered;
      });

      if (targetId && targetId.length > 4) {
        try {
          await Promise.race([
            deleteDoc(doc(db, "escalas_limpeza", targetId)),
            new Promise((_, reject) => setTimeout(() => reject(new Error("firestore_delete_timeout")), 2500))
          ]);
        } catch (e) {
          console.warn("Firestore delete background/timeout warning:", e);
        }
      }

      toast.success("Escala de limpeza removida com sucesso!", { id: toastId });
    } catch (err) {
      console.error(err);
      toast.success("Escala de limpeza removida.", { id: toastId });
    } finally {
      setIsDeleting(false);
      setItemToDelete(null);
    }
  };

  // Ordenação Estrita por Data Cronológica
  const getComparableDateKey = (item: LimpezaEscalaItem): string => {
    if (item.data && /^\d{4}-\d{2}-\d{2}$/.test(item.data.trim())) {
      return item.data.trim();
    }
    if (item.data && /^\d{2}\/\d{2}\/\d{4}$/.test(item.data.trim())) {
      const [d, m, y] = item.data.trim().split("/");
      return `${y}-${m}-${d}`;
    }
    const str = item.dataTextoPersonalizado || item.dataAlternativa || item.data || "";
    const match = str.match(/(\d{2})\/(\d{2})\/(\d{4})/);
    if (match) {
      const [, d, m, y] = match;
      return `${y}-${m}-${d}`;
    }
    return item.data || "9999-99-99";
  };

  const sortedEscalas = useMemo(() => {
    return [...escalas].sort((a, b) => {
      const keyA = getComparableDateKey(a);
      const keyB = getComparableDateKey(b);
      if (keyA !== keyB) return keyA.localeCompare(keyB);
      return (a.horario || "").localeCompare(b.horario || "");
    });
  }, [escalas]);

  // Editar Item
  const handleEditItem = (item: LimpezaEscalaItem) => {
    setEditingId(item.id);
    setFormData({ ...item });
    setActiveTab('editor');
  };

  // Parser auxiliar de data
  const parseDateString = (str: string): { day: string; month: string; year: string; dateObj: Date } | null => {
    if (!str) return null;
    const s = str.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
      const [year, month, day] = s.split("-");
      const dateObj = new Date(Number(year), Number(month) - 1, Number(day));
      return { day, month, year, dateObj };
    }
    if (/^\d{2}\/\d{2}\/\d{4}$/.test(s)) {
      const [day, month, year] = s.split("/");
      const dateObj = new Date(Number(year), Number(month) - 1, Number(day));
      return { day, month, year, dateObj };
    }
    return null;
  };

  // Formatação Data PT-BR sem quebra de linhas para datas alternativas
  const formatBrazilianDate = (itemOrDateStr: string | LimpezaEscalaItem): string => {
    if (typeof itemOrDateStr !== 'string') {
      const item = itemOrDateStr;
      if (item.dataTextoPersonalizado && item.dataTextoPersonalizado.trim()) {
        return item.dataTextoPersonalizado.trim();
      }
      
      const parsed = parseDateString(item.data);
      const parsedAlt = parseDateString(item.dataAlternativa || "");
      
      if (!parsed && !item.data) return "";
      
      const baseStr = parsed 
        ? `${parsed.day}/${parsed.month}/${parsed.year}`
        : item.data;

      if (parsedAlt) {
        const altFormatted = `${parsedAlt.day}/${parsedAlt.month}/${parsedAlt.year}`;
        return `${baseStr} ou ${altFormatted}`;
      } else if (item.dataAlternativa && item.dataAlternativa.trim()) {
        return `${baseStr} ou ${item.dataAlternativa.trim()}`;
      }
      
      return baseStr;
    }

    const parsed = parseDateString(itemOrDateStr);
    if (!parsed) return itemOrDateStr;
    return `${parsed.day}/${parsed.month}/${parsed.year}`;
  };

  const ensurePreviewMounted = async (): Promise<boolean> => {
    if (document.getElementById("escala-limpeza-print")) return true;
    setActiveTab("preview");
    for (let i = 0; i < 15; i++) {
      await new Promise((r) => setTimeout(r, 50));
      if (document.getElementById("escala-limpeza-print")) return true;
    }
    return Boolean(document.getElementById("escala-limpeza-print"));
  };

  // Impressão A4
  const handlePrint = async () => {
    if (document.getElementById("escala-limpeza-print")) {
      printDocument({
        elementId: "escala-limpeza-print",
        title: `Escala_Limpeza_Conservacao_${activeBranchName.replace(/\s+/g, '_')}`,
        orientation: "portrait"
      });
      return;
    }
    const ready = await ensurePreviewMounted();
    if (!ready) {
      toast.error("Não foi possível carregar a folha de impressão.");
      return;
    }
    printDocument({
      elementId: "escala-limpeza-print",
      title: `Escala_Limpeza_Conservacao_${activeBranchName.replace(/\s+/g, '_')}`,
      orientation: "portrait"
    });
  };

  // Download PDF
  const handleDownloadPdf = async () => {
    const toastId = toast.loading("Gerando PDF da Escala de Limpeza...");
    const ready = await ensurePreviewMounted();
    if (!ready) {
      toast.error("Folha de impressão não disponível.", { id: toastId });
      return;
    }
    const success = await downloadElementAsPdf(
      "escala-limpeza-print",
      `Escala_Limpeza_${activeBranchName.replace(/\s+/g, '_')}.pdf`
    );
    if (success) {
      toast.success("PDF baixado com sucesso!", { id: toastId });
    } else {
      toast.error("Erro ao gerar PDF. Use o botão Imprimir.", { id: toastId });
    }
  };

  // Download Imagem PNG (Anexo 1)
  const handleDownloadImage = async () => {
    const ready = await ensurePreviewMounted();
    if (!ready) {
      toast.error("Folha de visualização não disponível.");
      return;
    }
    await downloadElementAsImage(
      "escala-limpeza-print",
      `Escala_Limpeza_${activeBranchName.replace(/\s+/g, '_')}.png`
    );
  };

  return (
    <>
      <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-5xl max-h-[95vh] flex flex-col p-4 sm:p-6 overflow-hidden">
        <DialogHeader className="border-b pb-3 shrink-0">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <div className="p-2 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 rounded-lg">
                <Brush className="w-5 h-5" />
              </div>
              <div>
                <DialogTitle className="text-lg font-bold flex items-center gap-2">
                  Escala de Limpeza & Zeladoria do Templo
                  <Badge variant="secondary" className="text-[10px] bg-emerald-100 text-emerald-800 border-emerald-300">
                    Patrimônio & Conservação
                  </Badge>
                </DialogTitle>
                <DialogDescription className="text-xs">
                  Organize equipes, datas, voluntários e setores para a higienização da Casa do Senhor.
                </DialogDescription>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={handleDownloadImage}
                className="h-8 text-xs font-semibold text-purple-700 dark:text-purple-300 border-purple-500/40 hover:bg-purple-50"
              >
                <ImageIcon className="w-3.5 h-3.5 mr-1 text-purple-600" /> Salvar Imagem
              </Button>
              <Button variant="outline" size="sm" onClick={handleDownloadPdf} className="h-8 text-xs font-medium text-blue-700 dark:text-blue-400 border-blue-500/40">
                <Download className="w-3.5 h-3.5 mr-1" /> PDF A4
              </Button>
              <Button size="sm" onClick={handlePrint} className="h-8 text-xs font-semibold">
                <Printer className="w-3.5 h-3.5 mr-1" /> Imprimir Mural
              </Button>
            </div>
          </div>

          <div className="flex items-center gap-2 mt-3 pt-2 border-t">
            <Button
              variant={activeTab === 'editor' ? 'default' : 'outline'}
              size="sm"
              onClick={() => setActiveTab('editor')}
              className="h-7 text-xs font-medium"
            >
              <Plus className="w-3.5 h-3.5 mr-1" />
              {editingId ? "Editar Escala" : "Cadastrar Equipe"}
            </Button>
            <Button
              variant={activeTab === 'preview' ? 'default' : 'outline'}
              size="sm"
              onClick={() => setActiveTab('preview')}
              className="h-7 text-xs font-medium"
            >
              <FileText className="w-3.5 h-3.5 mr-1" />
              Folha do Mural A4 ({escalas.length} escalas)
            </Button>
          </div>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto pr-1 py-3">
          {activeTab === 'editor' ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Formulário (5 colunas) */}
              <div className="lg:col-span-5 space-y-3 bg-muted/30 p-4 rounded-xl border">
                <div className="flex items-center justify-between pb-1 border-b">
                  <h4 className="text-xs font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-primary" />
                    {editingId ? "Editar Escala de Limpeza" : "Nova Escala de Limpeza"}
                  </h4>
                  {editingId && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setEditingId(null);
                        setFormData({
                          id: "",
                          data: new Date().toISOString().split("T")[0],
                          horario: "08:00",
                          equipe: "Equipe 1 - Círculo de Oração & Mulheres",
                          coordenador: "",
                          voluntarios: "",
                          setores: [...SETORES_PADRAO],
                          observacoes: ""
                        });
                      }}
                      className="h-6 text-[10px] text-muted-foreground"
                    >
                      Cancelar
                    </Button>
                  )}
                </div>

                <div className="space-y-2">
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <Label className="text-xs font-semibold">Data Principal</Label>
                      <Input
                        type="date"
                        value={formData.data || ""}
                        onChange={(e) => setFormData(p => ({ ...p, data: e.target.value }))}
                        className="h-8 text-xs font-mono"
                      />
                    </div>
                    <div className="space-y-1">
                      <div className="flex items-center justify-between">
                        <Label className="text-xs font-semibold">Horário de Início</Label>
                        {formData.horario ? (
                          <button
                            type="button"
                            onClick={() => setFormData(p => ({ ...p, horario: "" }))}
                            className="text-[10px] text-red-600 hover:underline font-medium"
                          >
                            Limpar
                          </button>
                        ) : (
                          <span className="text-[10px] text-emerald-700 font-semibold">(Sem Horário)</span>
                        )}
                      </div>
                      <Input
                        type="time"
                        value={formData.horario || ""}
                        onChange={(e) => setFormData(p => ({ ...p, horario: e.target.value }))}
                        placeholder="Horário livre"
                        className="h-8 text-xs font-mono"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <Label className="text-xs font-semibold">Data Alternativa (Opcional)</Label>
                      <Input
                        type="date"
                        value={formData.dataAlternativa || ""}
                        onChange={(e) => setFormData(p => ({ ...p, dataAlternativa: e.target.value }))}
                        className="h-8 text-xs font-mono"
                        placeholder="Ex: Dia Y"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs font-semibold">Texto de Datas / Vários Dias</Label>
                      <Input
                        type="text"
                        value={formData.dataTextoPersonalizado || ""}
                        onChange={(e) => setFormData(p => ({ ...p, dataTextoPersonalizado: e.target.value }))}
                        placeholder="Ex: 07/11 ou 14/11"
                        className="h-8 text-xs"
                      />
                    </div>
                  </div>
                  <p className="text-[10px] text-muted-foreground">
                    Permite selecionar duas datas alternativas (ex: 07/11 ou 14/11) ou múltiplos dias para a mesma escala.
                  </p>
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-semibold">Equipe / Ministério Responsável</Label>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={handleOpenNewTeamModal}
                      className="h-6 text-[11px] font-bold text-primary hover:bg-primary/10 px-2"
                    >
                      <Plus className="w-3 h-3 mr-1" />
                      Gerenciar / Cadastrar Equipe
                    </Button>
                  </div>
                  <Select
                    value={formData.equipe}
                    onValueChange={(val) => {
                      setFormData(p => ({ ...p, equipe: val }));
                      const found = customTeams.find(t => t.name === val);
                      if (found) {
                        if (found.leader) setFormData(p => ({ ...p, coordenador: found.leader || p.coordenador }));
                        if (found.members) setFormData(p => ({ ...p, voluntarios: found.members || p.voluntarios }));
                      }
                    }}
                  >
                    <SelectTrigger className="h-8 text-xs bg-background">
                      <SelectValue placeholder="Selecione a equipe" />
                    </SelectTrigger>
                    <SelectContent>
                      <div className="px-2 py-1 text-[10px] font-bold text-muted-foreground uppercase">
                        Equipes Sugeridas
                      </div>
                      {EQUIPES_SUGERIDAS.map((eq) => (
                        <SelectItem key={eq} value={eq} className="text-xs">
                          {eq}
                        </SelectItem>
                      ))}
                      {customTeams.length > 0 && (
                        <>
                          <div className="px-2 py-1 mt-1 border-t text-[10px] font-bold text-primary uppercase">
                            Minhas Equipes Cadastradas
                          </div>
                          {customTeams.map((ct) => (
                            <SelectItem key={ct.id} value={ct.name} className="text-xs font-bold text-primary">
                              ★ {ct.name} {ct.leader ? `(Líder: ${ct.leader})` : ""}
                            </SelectItem>
                          ))}
                        </>
                      )}
                    </SelectContent>
                  </Select>
                  <Input
                    placeholder="Ou digite o nome da equipe personalizada..."
                    value={formData.equipe}
                    onChange={(e) => setFormData(p => ({ ...p, equipe: e.target.value }))}
                    className="h-7 text-xs mt-1"
                  />
                </div>

                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Líder / Coordenador(a) da Equipe</Label>
                  <Input
                    placeholder="Nome do(a) coordenador(a)"
                    value={formData.coordenador}
                    onChange={(e) => setFormData(p => ({ ...p, coordenador: e.target.value }))}
                    className="h-8 text-xs"
                  />
                </div>

                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Voluntários Escalados</Label>
                  <Input
                    placeholder="Ex: Maria, Joana, Carlos, Paulo, André..."
                    value={formData.voluntarios}
                    onChange={(e) => setFormData(p => ({ ...p, voluntarios: e.target.value }))}
                    className="h-8 text-xs"
                  />
                  <p className="text-[10px] text-muted-foreground">
                    Digite os nomes dos voluntários escalados para esta data.
                  </p>
                </div>

                {/* Seleção de Setores com Opção de Marcar / Desmarcar Todos e "Não especificado" padrão */}
                <div className="space-y-1.5 pt-2 border-t">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-semibold">
                      Setores Designados ({formData.setores.length} selecionados)
                    </Label>
                    <div className="flex items-center gap-1.5 text-[10px]">
                      <button
                        type="button"
                        onClick={() => setFormData(p => ({ ...p, setores: [...SETORES_PADRAO] }))}
                        className="font-bold text-emerald-700 dark:text-emerald-400 hover:underline"
                      >
                        Marcar Todos
                      </button>
                      <span className="text-muted-foreground">|</span>
                      <button
                        type="button"
                        onClick={() => setFormData(p => ({ ...p, setores: [] }))}
                        className="font-medium text-muted-foreground hover:underline hover:text-red-500"
                      >
                        Desmarcar Todos
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 gap-1.5 bg-background p-2.5 rounded-lg border max-h-36 overflow-y-auto">
                    {SETORES_PADRAO.map((setor) => (
                      <label key={setor} className="flex items-center gap-2 text-xs cursor-pointer hover:text-primary">
                        <Checkbox
                          checked={formData.setores.includes(setor)}
                          onCheckedChange={() => handleToggleSetor(setor)}
                        />
                        <span className={`text-[11px] ${setor === "Não especificado" ? "font-bold text-emerald-700 dark:text-emerald-400" : ""}`}>
                          {setor} {setor === "Não especificado" ? "(Padrão)" : ""}
                        </span>
                      </label>
                    ))}
                  </div>
                </div>

                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Observações / Recomendações</Label>
                  <Input
                    placeholder="Ex: Verificar reposição de papel e sabonete..."
                    value={formData.observacoes || ""}
                    onChange={(e) => setFormData(p => ({ ...p, observacoes: e.target.value }))}
                    className="h-7 text-xs"
                  />
                </div>

                {/* Anexo 3: Responsável pela Criação da Escala */}
                <div className="space-y-1 pt-2 border-t">
                  <Label className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    Responsável pela Criação da Escala (Assinatura do Relatório)
                  </Label>
                  <Input
                    placeholder="Nome do responsável pela criação da escala"
                    value={responsavelCriacaoEscala}
                    onChange={(e) => setResponsavelCriacaoEscala(e.target.value)}
                    className="h-7 text-xs font-medium"
                  />
                </div>

                <Button
                  onClick={handleSaveItem}
                  disabled={isSaving}
                  className="w-full h-8 text-xs font-bold mt-2"
                >
                  <Save className="w-3.5 h-3.5 mr-1" />
                  {editingId ? "Salvar Alterações da Escala" : "Gravar Escala de Limpeza"}
                </Button>
              </div>

              {/* Lista de Escalas Cadastradas (7 colunas) */}
              <div className="lg:col-span-7 space-y-3">
                <div className="flex items-center justify-between pb-1 border-b">
                  <Badge variant="outline" className="text-xs font-semibold">
                    Escalas de Limpeza ({escalas.length})
                  </Badge>
                  <span className="text-xs text-muted-foreground">
                    Ordenado por data e horário
                  </span>
                </div>

                {sortedEscalas.length === 0 ? (
                  <div className="text-center py-12 border rounded-xl bg-muted/20 text-muted-foreground">
                    <Brush className="w-8 h-8 mx-auto mb-2 opacity-40 text-emerald-500" />
                    <p className="text-xs font-medium">Nenhuma escala de limpeza cadastrada.</p>
                    <p className="text-[11px] mt-1">Preencha o formulário ao lado para cadastrar a primeira equipe.</p>
                  </div>
                ) : (
                  <div className="space-y-2 max-h-[500px] overflow-y-auto pr-1">
                    {sortedEscalas.map((item) => (
                      <Card key={item.id} className="p-3 hover:border-emerald-500/50 transition-all shadow-xs">
                        <div className="flex items-start justify-between gap-2">
                          <div className="space-y-1 flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-xs font-bold text-emerald-700 dark:text-emerald-400">
                                {formatBrazilianDate(item)} {item.horario && item.horario.trim() !== "" ? `• ${item.horario}` : ""}
                              </span>
                              <Badge variant="secondary" className="text-[10px] bg-emerald-50 text-emerald-800 border-emerald-200 font-bold">
                                {item.equipe}
                              </Badge>
                            </div>

                            <div className="text-xs text-slate-700 dark:text-slate-300 pt-0.5">
                              {item.coordenador && (
                                <div><span className="text-muted-foreground">Coordenador(a):</span> <strong>{item.coordenador}</strong></div>
                              )}
                              {item.voluntarios && (
                                <div className="text-[11px] text-muted-foreground mt-0.5">
                                  <span>Voluntários: {item.voluntarios}</span>
                                </div>
                              )}
                              <div className="flex flex-wrap gap-1 mt-1">
                                {item.setores.map((s) => (
                                  <span key={s} className="px-1.5 py-0.5 bg-slate-100 dark:bg-slate-800 rounded text-[9.5px] font-medium text-slate-600 dark:text-slate-400 border">
                                    {s}
                                  </span>
                                ))}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => handleEditItem(item)}
                              className="h-7 w-7 text-blue-600 hover:text-blue-800"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => handleDeleteItem(item.id)}
                              className="h-7 w-7 text-red-500 hover:text-red-700"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </Button>
                          </div>
                        </div>
                      </Card>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : (
            /* ============================================================== */
            /* FOLHA A4 PARA MURAL DA IGREJA                                  */
            /* ============================================================== */
            <div className="flex justify-center p-3 bg-slate-100 dark:bg-slate-900/60 rounded-xl overflow-x-auto">
              <div
                id="escala-limpeza-print"
                className="bg-white text-slate-950 p-8 rounded-sm shadow-xl border border-slate-300 print:m-0 print:p-6 print:shadow-none print:border-none flex flex-col justify-between"
                style={{
                  width: '210mm',
                  minHeight: '297mm',
                  boxSizing: 'border-box',
                  backgroundColor: '#ffffff'
                }}
              >
                <div>
                  {/* Cabeçalho */}
                  <div className="flex items-center justify-between border-b-2 border-slate-900 pb-3 mb-4">
                    <div className="flex items-center gap-3">
                      {churchLogo && (
                        <img src={churchLogo} alt="Logo" className="h-14 max-w-[55mm] object-contain" />
                      )}
                      <div>
                        <h2 className="text-base font-black uppercase tracking-wider text-slate-950">
                          IGREJA EVANGÉLICA PENTECOSTAL O BRASIL PARA CRISTO
                        </h2>
                        <h3 className="text-xs font-bold text-slate-700 uppercase">
                          {activeBranchName} • DEPARTAMENTO DE ZELADORIA & PATRIMÔNIO
                        </h3>
                        <p className="text-[10px] text-slate-500 mt-0.5">
                          ESCALA OFICIAL DE LIMPEZA E CONSERVAÇÃO DO TEMPLO
                        </p>
                      </div>
                    </div>
                    <div className="text-right">
                      <span className="text-xs font-black px-2.5 py-1 bg-emerald-900 text-white rounded">
                        MURAL OFICIAL
                      </span>
                      <p className="text-[9px] text-slate-500 mt-1">
                        Emitido em: {new Date().toLocaleDateString('pt-BR')}
                      </p>
                    </div>
                  </div>

                  {/* Tabela de Limpeza com Fontes Maiores, Legíveis e Datas Sem Quebrar */}
                  <div className="border-2 border-slate-900 rounded-sm overflow-hidden mb-6">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="bg-slate-900 text-white uppercase text-xs font-black tracking-wider">
                          <th className="py-3 px-3 border-r border-slate-700 w-[240px] min-w-[220px]">DATA / HORÁRIO</th>
                          <th className="py-3 px-3 border-r border-slate-700 w-[200px]">EQUIPE / MINISTÉRIO</th>
                          <th className="py-3 px-3 border-r border-slate-700">LÍDER & VOLUNTÁRIOS</th>
                          <th className="py-3 px-3">SETORES ATRIBUÍDOS</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-300">
                        {sortedEscalas.map((item, idx) => (
                          <tr key={item.id} className={idx % 2 === 0 ? "bg-white" : "bg-slate-50"}>
                            <td className="py-3 px-3 border-r border-slate-300 font-extrabold text-xs sm:text-sm text-slate-950 whitespace-nowrap">
                              <div className="whitespace-nowrap">{formatBrazilianDate(item)}</div>
                              {item.horario && item.horario.trim() !== "" && (
                                <span className="text-emerald-800 font-mono text-xs font-bold block mt-0.5">às {item.horario}</span>
                              )}
                            </td>
                            <td className="py-3 px-3 border-r border-slate-300 font-extrabold text-xs sm:text-sm text-slate-950">
                              {item.equipe}
                            </td>
                            <td className="py-3 px-3 border-r border-slate-300 text-xs text-slate-900 font-semibold">
                              {item.coordenador && (
                                <div className="font-extrabold text-slate-950 text-xs sm:text-sm">Coord: {item.coordenador}</div>
                              )}
                              <div className="text-xs text-slate-800 font-medium mt-0.5">
                                {item.voluntarios || "Equipe convocada"}
                              </div>
                            </td>
                            <td className="py-3 px-3 text-xs text-slate-900 font-medium">
                              <ul className="list-disc pl-4 space-y-0.5">
                                {item.setores.map(s => (
                                  <li key={s} className="font-semibold text-slate-900">{s}</li>
                                ))}
                              </ul>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Rodapé: Versículo, Observações/Recomendações e Assinatura Única */}
                <div className="pt-4 border-t-2 border-slate-900">
                  <div className="p-2.5 rounded bg-slate-50 border border-slate-300 text-center mb-4">
                    <p className="text-[11px] italic font-semibold text-slate-800">
                      {VERSO_LIMPEZA}
                    </p>
                  </div>

                  {/* Bloco de Observações / Recomendações no Relatório */}
                  {formData.observacoes && (
                    <div className="p-2.5 rounded bg-amber-50/80 border border-amber-300 text-left mb-5">
                      <p className="text-[10px] font-black text-amber-900 uppercase tracking-wide mb-0.5">
                        📌 OBSERVAÇÕES / RECOMENDAÇÕES DA ESCALA:
                      </p>
                      <p className="text-[10.5px] text-slate-800 leading-tight">
                        {formData.observacoes}
                      </p>
                    </div>
                  )}

                  {/* Assinatura Única: Responsável pela Criação da Escala */}
                  <div className="flex items-center justify-center text-center pt-3">
                    <div className="w-80 border-t-2 border-slate-900 pt-1.5">
                      <p className="text-[10px] font-black uppercase text-slate-900 tracking-wider">
                        RESPONSÁVEL PELA CRIAÇÃO DA ESCALA
                      </p>
                      <p className="text-xs font-bold text-slate-950 mt-0.5">
                        {responsavelCriacaoEscala}
                      </p>
                    </div>
                  </div>

                  <div className="text-[8px] text-slate-400 text-center mt-6">
                    Mural de Zeladoria • Igreja Evangélica Pentecostal O Brasil para Cristo
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        <DialogFooter className="border-t pt-2 shrink-0 flex items-center justify-between sm:justify-between">
          <span className="text-xs text-muted-foreground">
            Zelo e conservação da Casa de Deus.
          </span>
          <Button type="button" variant="outline" size="sm" onClick={onClose}>
            Fechar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>

    {/* MODAL DE CONFIRMAÇÃO DE EXCLUSÃO (Anexo 3) */}
    <Dialog open={!!itemToDelete} onOpenChange={(open) => { if (!open) { setIsDeleting(false); setItemToDelete(null); } }}>
      <DialogContent className="max-w-md p-6">
        <DialogHeader className="border-b pb-3">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-full bg-red-100 text-red-600">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <DialogTitle className="text-base font-bold text-slate-900 dark:text-slate-100">
                Confirmar Exclusão de Escala
              </DialogTitle>
              <DialogDescription className="text-xs">
                Tem certeza que deseja remover esta equipe da escala de limpeza?
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="py-2 text-xs text-slate-600 dark:text-slate-400">
          Esta escala de limpeza será removida imediatamente do banco de dados e do mural.
        </div>

        <DialogFooter className="border-t pt-3 flex items-center justify-end gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setItemToDelete(null)}
            disabled={isDeleting}
          >
            Cancelar
          </Button>
          <Button
            variant="destructive"
            size="sm"
            onClick={confirmDeleteItem}
            disabled={isDeleting}
            className="bg-red-600 hover:bg-red-700 text-white font-bold"
          >
            {isDeleting ? "Excluindo..." : "Sim, Excluir"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
    {/* MODAL DE CADASTRO / GERENCIAMENTO / EDIÇÃO DE EQUIPE (Anexo 3) */}
    <Dialog open={isTeamModalOpen} onOpenChange={setIsTeamModalOpen}>
      <DialogContent className="max-w-md p-6">
        <DialogHeader className="border-b pb-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="p-2 rounded-lg bg-emerald-500/10 text-emerald-600">
                <Users className="w-5 h-5" />
              </div>
              <div>
                <DialogTitle className="text-base font-bold text-slate-900 dark:text-slate-100">
                  {editingTeamId ? "Editar Equipe de Limpeza" : "Cadastrar Equipe de Limpeza"}
                </DialogTitle>
                <DialogDescription className="text-xs">
                  Crie, edite ou exclua equipes de voluntários para as escalas da igreja.
                </DialogDescription>
              </div>
            </div>
            {editingTeamId && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  setEditingTeamId(null);
                  setNewTeamName("");
                  setNewTeamLeader("");
                  setNewTeamMembers("");
                }}
                className="h-6 text-[10px] text-muted-foreground"
              >
                Cancelar Edição
              </Button>
            )}
          </div>
        </DialogHeader>

        <div className="space-y-3 py-2 text-xs">
          <div className="space-y-1">
            <Label className="text-xs font-semibold">Nome da Equipe *</Label>
            <Input
              placeholder="Ex: Equipe 6 - Berçário & Louvor"
              value={newTeamName}
              onChange={(e) => setNewTeamName(e.target.value)}
              className="h-8 text-xs font-bold"
            />
          </div>

          <div className="space-y-1">
            <Label className="text-xs font-semibold">Líder / Coordenador(a)</Label>
            <Input
              placeholder="Ex: Irmã Maria Francinete"
              value={newTeamLeader}
              onChange={(e) => setNewTeamLeader(e.target.value)}
              className="h-8 text-xs"
            />
          </div>

          <div className="space-y-1">
            <Label className="text-xs font-semibold">Voluntários Padrão</Label>
            <Input
              placeholder="Ex: Ana, Carla, Juliana, Patrícia..."
              value={newTeamMembers}
              onChange={(e) => setNewTeamMembers(e.target.value)}
              className="h-8 text-xs"
            />
          </div>

          {customTeams.length > 0 && (
            <div className="pt-2 border-t mt-2">
              <Label className="text-[11px] font-bold text-slate-700 dark:text-slate-300 block mb-1">
                Equipes Cadastradas ({customTeams.length}):
              </Label>
              <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                {customTeams.map((ct) => (
                  <div key={ct.id} className="flex items-center justify-between p-2 rounded bg-muted/40 border text-xs">
                    <div className="space-y-0.5">
                      <p className="font-bold text-slate-900 dark:text-slate-100">{ct.name}</p>
                      {ct.leader && <p className="text-[10px] text-muted-foreground">Líder: {ct.leader}</p>}
                      {ct.members && <p className="text-[10px] text-slate-500 truncate max-w-[200px]">Membros: {ct.members}</p>}
                    </div>
                    <div className="flex items-center gap-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => handleEditCustomTeam(ct)}
                        className="h-7 w-7 p-0 text-blue-600 hover:text-blue-800 hover:bg-blue-50"
                        title="Editar equipe"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => handleDeleteCustomTeam(ct.id)}
                        className="h-7 w-7 p-0 text-rose-600 hover:text-rose-700 hover:bg-rose-50"
                        title="Excluir equipe"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <DialogFooter className="border-t pt-3 flex items-center justify-end gap-2">
          <Button variant="outline" size="sm" onClick={() => setIsTeamModalOpen(false)}>
            Fechar
          </Button>
          <Button size="sm" onClick={handleSaveNewTeam} className="font-bold bg-emerald-600 hover:bg-emerald-700 text-white">
            <Save className="w-3.5 h-3.5 mr-1" />
            {editingTeamId ? "Salvar Alterações da Equipe" : "Cadastrar Equipe"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
    </>
  );
}
