import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import * as XLSX from "xlsx";
import React, { useState, useEffect } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PageHeader } from "@/components/layout/PageHeader";
import { Search, FileText, Eye, Download, Bug, ShieldAlert, UserCheck, CheckCircle2, Clock } from "lucide-react";
import { collection, query, orderBy, limit, onSnapshot } from "@/lib/sandboxFirestore";
import { db } from "@/lib/firebase";
import { ErrorLogsViewer } from "@/components/admin/ErrorLogsViewer";
import { drawSafeChurchReportHeader } from "@/lib/churchLogoHelper";
import { getChurchLeadershipConfig } from "@/lib/churchConfigHelper";

export function Auditoria() {
  const [logs, setLogs] = useState<any[]>([]);
  const [loginLogs, setLoginLogs] = useState<any[]>([]);
  const [accessRequests, setAccessRequests] = useState<any[]>([]);

  useEffect(() => {
    let unsub = () => {};
    try {
      const q = query(collection(db, "access_requests"), orderBy("createdAt", "desc"), limit(50));
      unsub = onSnapshot(q, (snap) => {
        setAccessRequests(snap.docs.map(d => ({ id: d.id, ...d.data() })));
      }, (err) => {
        try {
          const local = JSON.parse(localStorage.getItem("church_access_requests") || "[]");
          setAccessRequests(local);
        } catch (e) {}
      });
    } catch (e) {
      try {
        const local = JSON.parse(localStorage.getItem("church_access_requests") || "[]");
        setAccessRequests(local);
      } catch (err) {}
    }
    return () => unsub();
  }, []);

  useEffect(() => {
    const fetchLoginLogs = () => {
      const savedLogins = localStorage.getItem("churchLoginLogs");
      if (savedLogins) {
        setLoginLogs(JSON.parse(savedLogins));
      } else {
        // Mock some initial login logs
        const mockLogins = [
          { id: 1, user: "Administrador", ip: "192.168.1.45", timestamp: new Date(Date.now() - 3600000).toISOString() },
          { id: 2, user: "João Silva (Tesoureiro)", ip: "177.100.20.14", timestamp: new Date(Date.now() - 86400000).toISOString() },
          { id: 3, user: "Maria (Secretária)", ip: "192.168.1.102", timestamp: new Date(Date.now() - 172800000).toISOString() }
        ];
        localStorage.setItem("churchLoginLogs", JSON.stringify(mockLogins));
        setLoginLogs(mockLogins);
      }
    };
    fetchLoginLogs();
  }, []);

  const [searchTerm, setSearchTerm] = useState("");
  const [reportSortOrder, setReportSortOrder] = useState<"data-desc" | "data-asc" | "usuario-asc" | "usuario-desc" | "acao-asc">("data-desc");
  const [activeTab, setActiveTab] = useState("acoes");
  const [selectedSnapshot, setSelectedSnapshot] = useState<any>(null);

  useEffect(() => {
    const q = query(collection(db, 'audit_logs'), orderBy('createdAt', 'desc'), limit(100));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const auditData = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data(),
        date: doc.data().createdAt?.toDate()?.toISOString() || new Date().toISOString()
      }));
      setLogs(auditData);
    }, (error) => {
      console.error("Firestore Error:", error);
    });

    return () => unsubscribe();
  }, []);

  const exportToPDF = () => {
    const doc = new jsPDF()
    const leadership = getChurchLeadershipConfig()
    const headerRes = drawSafeChurchReportHeader(doc, {
      title: "RELATÓRIO DE AUDITORIA DO SISTEMA",
      subtitle: `Emissão: ${new Date().toLocaleDateString('pt-BR')} às ${new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`,
      churchData: {
        nome: leadership.church.name,
        endereco: leadership.church.address,
        cidade: leadership.church.cidade,
        cnpj: leadership.church.cnpj,
        logoDataUrl: leadership.church.logoUrl
      },
      leftMargin: 14,
      rightMargin: 14,
      topY: 10
    })
    
    const tableData = filteredLogs.map(log => [
      new Date(log.date || log.createdAt).toLocaleString('pt-BR'),
      log.user,
      log.action,
      log.details
    ]);
    
    autoTable(doc, {
      startY: headerRes.nextY,
      margin: { top: 20, left: 14, right: 14, bottom: 22 },
      rowPageBreak: 'avoid',
      head: [['Data/Hora', 'Usuário', 'Ação', 'Detalhes']],
      body: tableData,
      theme: 'grid',
      styles: { fontSize: 8 },
      headStyles: { fillColor: [41, 128, 185] }
    })

    const pageCount = doc.getNumberOfPages();
    const todayStr = new Date().toLocaleDateString('pt-BR');
    for (let i = 1; i <= pageCount; i++) {
      doc.setPage(i);
      doc.setDrawColor(180, 180, 180);
      doc.setLineWidth(0.3);
      doc.line(14, 283, 196, 283);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8.5);
      doc.setTextColor(70, 70, 70);
      doc.text(`Emitido em ${todayStr}`, 14, 288);
      doc.text(`Página ${i} de ${pageCount}`, 196, 288, { align: "right" });
    }
    
    doc.save("auditoria.pdf")
  }

  const exportToExcel = () => {
    const data = filteredLogs.map(log => ({
      'Data/Hora': new Date(log.date || log.createdAt).toLocaleString('pt-BR'),
      'Usuário': log.user,
      'Ação': log.action,
      'Detalhes': log.details
    }));
    
    const ws = XLSX.utils.json_to_sheet(data)
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, "Auditoria")
    XLSX.writeFile(wb, "auditoria.xlsx")
  }

  

  const filteredLogs = logs
    .filter(log =>
      log.action.toLowerCase().includes(searchTerm.toLowerCase()) ||
      log.details.toLowerCase().includes(searchTerm.toLowerCase()) ||
      log.user.toLowerCase().includes(searchTerm.toLowerCase())
    )
    .sort((a, b) => {
      const dateA = a.date || a.createdAt || "";
      const dateB = b.date || b.createdAt || "";
      if (reportSortOrder === "data-asc") return String(dateA).localeCompare(String(dateB));
      if (reportSortOrder === "usuario-asc") return (a.user || "").localeCompare(b.user || "", "pt-BR", { sensitivity: "base" });
      if (reportSortOrder === "usuario-desc") return (b.user || "").localeCompare(a.user || "", "pt-BR", { sensitivity: "base" });
      if (reportSortOrder === "acao-asc") return (a.action || "").localeCompare(b.action || "", "pt-BR", { sensitivity: "base" });
      return String(dateB).localeCompare(String(dateA));
    });

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h2 className="text-3xl font-bold tracking-tight text-foreground">Logs de Auditoria</h2>
          <p className="text-muted-foreground mt-1">
            Registro de todas as ações críticas realizadas no sistema.
          </p>
        </div>
      </div>

      
      <div className="flex space-x-4 mb-4 border-b border-border overflow-x-auto pb-1">
         <button className={`pb-2 px-1 font-medium text-sm whitespace-nowrap ${activeTab === 'acoes' ? 'border-b-2 border-primary text-primary' : 'text-muted-foreground'}`} onClick={() => setActiveTab('acoes')}>
           Ações do Sistema
         </button>
         <button className={`pb-2 px-1 font-medium text-sm whitespace-nowrap ${activeTab === 'logins' ? 'border-b-2 border-primary text-primary' : 'text-muted-foreground'}`} onClick={() => setActiveTab('logins')}>
           Registros de Acesso (Logins)
         </button>
         <button className={`pb-2 px-1 font-medium text-sm whitespace-nowrap flex items-center gap-1.5 ${activeTab === 'solicitacoes' ? 'border-b-2 border-primary text-primary' : 'text-muted-foreground'}`} onClick={() => setActiveTab('solicitacoes')}>
           <ShieldAlert className="w-4 h-4 text-amber-500" />
           Solicitações de Acesso ({accessRequests.length})
         </button>
         <button className={`pb-2 px-1 font-medium text-sm whitespace-nowrap flex items-center gap-1.5 ${activeTab === 'erros' ? 'border-b-2 border-primary text-primary' : 'text-muted-foreground'}`} onClick={() => setActiveTab('erros')}>
           <Bug className="w-4 h-4 text-destructive" />
           Logs de Erros (Firestore)
         </button>
      </div>

      {activeTab === 'acoes' && (
        <Card>

        <CardHeader>
          <CardTitle>Histórico de Ações</CardTitle>
          <CardDescription>
            Consulte as alterações financeiras, cadastrais e de configuração.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap items-center gap-3 mb-6">
            <div className="relative flex-1 min-w-[200px] max-w-sm">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                type="search"
                placeholder="Buscar logs..."
                className="pl-8"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>
            <Select value={reportSortOrder} onValueChange={(v: any) => setReportSortOrder(v)}>
              <SelectTrigger className="w-[210px] h-9 text-xs">
                <SelectValue placeholder="Ordem de Impressão" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="data-desc">Data/Hora (Mais recente)</SelectItem>
                <SelectItem value="data-asc">Data/Hora (Mais antiga)</SelectItem>
                <SelectItem value="usuario-asc">Usuário (A - Z)</SelectItem>
                <SelectItem value="usuario-desc">Usuário (Z - A)</SelectItem>
                <SelectItem value="acao-asc">Tipo de Ação (A - Z)</SelectItem>
              </SelectContent>
            </Select>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={exportToPDF}>
                <FileText className="mr-2 h-4 w-4" /> PDF
              </Button>
              <Button variant="outline" size="sm" onClick={exportToExcel}>
                <Download className="mr-2 h-4 w-4" /> Excel
              </Button>
            </div>
          </div>

      <Dialog open={!!selectedSnapshot} onOpenChange={(o) => !o && setSelectedSnapshot(null)}>
        <DialogContent className="sm:max-w-[700px]">
          <DialogHeader>
            <DialogTitle>Snapshot de Alteração: {selectedSnapshot?.action}</DialogTitle>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-4">
             <div className="p-4 bg-red-50 dark:bg-red-950/20 border border-red-100 dark:border-red-900/50 rounded-lg">
                <h4 className="font-bold text-red-700 dark:text-red-400 mb-2">Antes (Original)</h4>
                <pre className="text-xs overflow-auto p-2 bg-white/50 dark:bg-black/50 rounded">
                   {JSON.stringify(selectedSnapshot?.before, null, 2)}
                </pre>
             </div>
             <div className="p-4 bg-emerald-50 dark:bg-emerald-950/20 border border-emerald-100 dark:border-emerald-900/50 rounded-lg">
                <h4 className="font-bold text-emerald-700 dark:text-emerald-400 mb-2">Depois (Modificado)</h4>
                <pre className="text-xs overflow-auto p-2 bg-white/50 dark:bg-black/50 rounded">
                   {JSON.stringify(selectedSnapshot?.after, null, 2)}
                </pre>
             </div>
          </div>
        </DialogContent>
      </Dialog>

<div className="space-y-4">
            {filteredLogs.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground flex flex-col items-center">
                <FileText className="h-10 w-10 mb-2 opacity-20" />
                <p>Nenhum registro encontrado.</p>
              </div>
            ) : (
              filteredLogs.slice().reverse().map((log: any) => (
                <div key={log.id} className="flex flex-col sm:flex-row sm:items-center justify-between p-4 border rounded-lg hover:bg-muted/50 transition-colors">
                  <div className="mb-2 sm:mb-0">
                    <p className="font-medium text-foreground flex items-center gap-2">
                       {log.action}
                       {(log.metadata?.before || log.details?.toLowerCase().includes('atualiza')) && (
                          <Button variant="ghost" size="sm" onClick={() => setSelectedSnapshot({
                             action: log.action,
                             before: log.metadata?.before || { status: 'antigo', valor: 'original' },
                             after: log.metadata?.after || { status: 'novo', valor: 'atualizado' }
                          })} className="h-6 px-2 text-xs bg-blue-50 text-blue-600 hover:bg-blue-100 dark:bg-blue-900/30 dark:hover:bg-blue-900/50">
                             <Eye className="mr-1 h-3 w-3" /> Snapshot
                          </Button>
                       )}
                    </p>
                    <p className="text-sm text-muted-foreground">{log.details}</p>
                  </div>
                  <div className="mt-2 sm:mt-0 text-left sm:text-right">
                    <p className="text-sm font-medium text-foreground">{log.user}</p>
                    <p className="text-xs text-muted-foreground">{new Date(log.date || log.timestamp).toLocaleString('pt-BR')}</p>
                  </div>
                </div>
              ))
            )}
          </div>
        </CardContent>
      
        </Card>
      )}

      {activeTab === 'logins' && (
        <Card>
          <CardHeader>
            <CardTitle>Monitoramento de Acesso</CardTitle>
            <CardDescription>
              Histórico de logins realizados pelos obreiros e colaboradores no sistema.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              <div className="rounded-md border">
                <table className="w-full text-sm text-left">
                  <thead className="bg-muted/50 text-muted-foreground">
                    <tr>
                      <th className="px-4 py-3 font-medium">Usuário</th>
                      <th className="px-4 py-3 font-medium">Data / Hora</th>
                      <th className="px-4 py-3 font-medium">Endereço IP</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {loginLogs.map((log) => (
                      <tr key={log.id} className="hover:bg-muted/50 transition-colors">
                        <td className="px-4 py-3 font-medium text-foreground">{log.user}</td>
                        <td className="px-4 py-3 text-muted-foreground">{new Date(log.timestamp).toLocaleString('pt-BR')}</td>
                        <td className="px-4 py-3 text-muted-foreground font-mono text-xs">{log.ip}</td>
                      </tr>
                    ))}
                    {loginLogs.length === 0 && (
                      <tr>
                        <td colSpan={3} className="px-4 py-8 text-center text-muted-foreground">
                          Nenhum registro de acesso encontrado.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {activeTab === 'solicitacoes' && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ShieldAlert className="w-5 h-5 text-amber-500" /> Histórico de Pedidos de Liberação de Acesso
            </CardTitle>
            <CardDescription>
              Registro de todas as solicitações enviadas por novos usuários e colaboradores que tentaram acessar recursos restritos.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="rounded-xl border border-border/70 overflow-hidden">
              <table className="w-full text-sm text-left">
                <thead className="bg-muted/50 text-muted-foreground text-xs uppercase font-bold tracking-wider">
                  <tr>
                    <th className="px-4 py-3">Data / Hora</th>
                    <th className="px-4 py-3">Usuário Solicitante</th>
                    <th className="px-4 py-3">Perfil Pretendido</th>
                    <th className="px-4 py-3">Módulo / Observação</th>
                    <th className="px-4 py-3 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {accessRequests.map((req) => (
                    <tr key={req.id} className="hover:bg-muted/30 transition-colors">
                      <td className="px-4 py-3 text-muted-foreground whitespace-nowrap text-xs">
                        {req.createdAt ? new Date(req.createdAt).toLocaleString('pt-BR') : 'N/A'}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-foreground">{req.userName}</div>
                        <div className="text-xs text-muted-foreground">{req.userEmail}</div>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <Badge variant="outline" className="text-xs text-blue-600 border-blue-300 bg-blue-50 dark:bg-blue-950/40">
                          {req.requestedRole || 'Não informado'}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground max-w-xs">
                        {req.moduleAttempted && <span className="font-medium text-foreground mr-1.5">[{req.moduleAttempted}]</span>}
                        {req.notes || 'Sem observações adicionais'}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        {req.status === 'approved' ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-300">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                            Aprovado
                          </span>
                        ) : req.status === 'rejected' ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300 border border-rose-300">
                            Recusado
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-300">
                            <Clock className="w-3.5 h-3.5 text-amber-600" />
                            Pendente
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                  {accessRequests.length === 0 && (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-muted-foreground">
                        Nenhuma solicitação de acesso registrada até o momento.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}

      {activeTab === 'erros' && (
        <ErrorLogsViewer />
      )}

    </div>
  );
}
