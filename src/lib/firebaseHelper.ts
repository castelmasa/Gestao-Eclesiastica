import { toast } from "sonner";
import { logAction } from "./audit";

export async function executeDbOperation({
  operation,
  actionName,
  successMessage,
  userName,
  skipAuditLog = false,
}: {
  operation: () => Promise<any>;
  actionName: string;
  successMessage: string;
  userName: string;
  skipAuditLog?: boolean;
}) {
  try {
    const result = await operation();
    toast.success(successMessage);
    if (!skipAuditLog) {
      await logAction(actionName, successMessage, userName, 'success');
    }
    return { success: true, data: result };
  } catch (error: any) {
    let friendlyMessage = "Erro desconhecido.";
    const code = String(error?.code || "").toLowerCase();
    const msg = String(error?.message || "").toLowerCase();
    if (code === 'permission-denied') {
      friendlyMessage = "Você não tem permissão para realizar esta ação.";
    } else if (code === 'not-found') {
      friendlyMessage = "Registro não encontrado no banco de dados.";
    } else if (code === 'resource-exhausted' || msg.includes('quota')) {
      friendlyMessage = "Cota diária gratuita de gravações no Firestore atingida. A alteração NÃO foi salva.";
    } else if (code === 'unavailable' || msg.includes('network') || msg.includes('offline')) {
      friendlyMessage = "Sem conexão com o banco de dados. A alteração NÃO foi salva.";
    } else {
      friendlyMessage = error?.message || friendlyMessage;
    }
    
    toast.error(`Falha na operação: ${friendlyMessage}`);
    await logAction(actionName, `Falha: ${friendlyMessage}`, userName, 'failed', error?.message);
    
    return { success: false, error };
  }
}
