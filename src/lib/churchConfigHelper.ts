import { getRegisteredChurchLogo, isFallbackDefaultLogo } from "./churchLogoHelper";
import { isDemoSession, getDemoChurchName } from "./demoSandbox";

export interface LeadershipSignatures {
  pastor: {
    name: string;
    role: string;
    signatureUrl?: string;
    phone?: string;
    email?: string;
  };
  pastorPresidente: {
    name: string;
    role: string;
    signatureUrl?: string;
    codigoCredencial?: string;
  };
  pastorLocal: {
    name: string;
    role: string;
    signatureUrl?: string;
    codigoCredencial?: string;
  };
  carteirinha: {
    validadeMembro: string;
    validadeObreiro: string;
  };
  tesoureiro: {
    name: string;
    role: string;
    signatureUrl?: string;
    phone?: string;
    email?: string;
  };
  tesoureiro2: {
    name: string;
    role: string;
    signatureUrl?: string;
  };
  secretaria: {
    name: string;
    role: string;
    signatureUrl?: string;
    phone?: string;
    email?: string;
  };
  church: {
    name: string;
    cnpj: string;
    address: string;
    bairro: string;
    cidade: string;
    cep: string;
    logoUrl?: string;
  };
  conselhoFiscal: {
    cf1: { name: string; signatureUrl?: string; role: string };
    cf2: { name: string; signatureUrl?: string; role: string };
    cf3: { name: string; signatureUrl?: string; role: string };
  };
  usarConselhoFiscal: boolean;
}

const DEFAULT_CHURCH_CONFIG = {
  nome: "Igreja Evangélica Pentecostal O Brasil para Cristo",
  cnpj: "51.105.484/0001-74",
  endereco: "Rua Bartolomeu Bueno, Nº 629",
  bairro: "Santa Casa",
  cidade: "Valparaíso - SP",
  cep: "16880-000",
  pastorTitular: "",
  pastorSignatureUrl: "",
  secretario1: "",
  secretario1SignatureUrl: "",
  tesoureiro1: "",
  tesoureiro1SignatureUrl: "",
  tesoureiro2: "",
  tesoureiro2SignatureUrl: "",
  usarConselhoFiscal: true,
  conselhoFiscal1: "",
  conselhoFiscal1SignatureUrl: "",
  conselhoFiscal2: "",
  conselhoFiscal2SignatureUrl: "",
  conselhoFiscal3: "",
  conselhoFiscal3SignatureUrl: "",
};

const DEMO_EMPTY_CHURCH_CONFIG = {
  nome: "Igreja Modelo (Demonstração)",
  cnpj: "",
  endereco: "",
  bairro: "",
  cidade: "",
  cep: "",
  pastorTitular: "",
  pastorSignatureUrl: "",
  secretario1: "",
  secretario1SignatureUrl: "",
  tesoureiro1: "",
  tesoureiro1SignatureUrl: "",
  tesoureiro2: "",
  tesoureiro2SignatureUrl: "",
  usarConselhoFiscal: true,
  conselhoFiscal1: "",
  conselhoFiscal1SignatureUrl: "",
  conselhoFiscal2: "",
  conselhoFiscal2SignatureUrl: "",
  conselhoFiscal3: "",
  conselhoFiscal3SignatureUrl: "",
};

export function getChurchLeadershipConfig(activeBranchId?: string, branchList: any[] = []): LeadershipSignatures {
  const isDemo = isDemoSession();
  const activeDefaults = isDemo
    ? { ...DEMO_EMPTY_CHURCH_CONFIG, nome: getDemoChurchName() }
    : DEFAULT_CHURCH_CONFIG;
  let savedConfig: any = {};
  try {
    const rawGlobal = localStorage.getItem("churchConfig");
    if (rawGlobal) savedConfig = JSON.parse(rawGlobal);
  } catch (e) {
    console.warn("Falha ao carregar churchConfig do localStorage:", e);
  }

  const isSpecificBranch = Boolean(activeBranchId && activeBranchId !== "all" && activeBranchId !== "sede");

  // Se houver filial específica selecionada, carregar sua respectiva configuração de parâmetros
  let branchSpecificConfig: any = {};
  if (isSpecificBranch) {
    try {
      const rawBranch = localStorage.getItem(`churchConfig_${activeBranchId}`);
      if (rawBranch) branchSpecificConfig = JSON.parse(rawBranch);
    } catch (e) {
      console.warn("Falha ao carregar branchConfig do localStorage:", e);
    }
  }

  // Merge seguro: valores não-vazios da filial têm prioridade; vazios ou fallback SVG herdam da Sede / Global
  const mergedConfig: any = { ...savedConfig };
  if (mergedConfig.logoDataUrl && isFallbackDefaultLogo(mergedConfig.logoDataUrl)) {
    mergedConfig.logoDataUrl = "";
  }
  for (const [k, v] of Object.entries(branchSpecificConfig)) {
    if (v === "" || v === null || v === undefined) continue;
    if (k === "logoDataUrl" && isFallbackDefaultLogo(String(v))) continue;
    mergedConfig[k] = v;
  }

  let branchObj: any = null;
  if (activeBranchId && activeBranchId !== "all" && branchList.length > 0) {
    branchObj = branchList.find(b => b.id === activeBranchId);
  }

  // Prioriza sempre os nomes salvos no módulo Parâmetros (churchConfig_${branchId} > churchConfig)
  const branchPastorFallback = isSpecificBranch ? branchObj?.pastor?.trim() : "";
  const pastorName =
    (isSpecificBranch
      ? (branchSpecificConfig.pastorTitular?.trim() ||
         branchSpecificConfig.pastorLocal?.trim() ||
         branchSpecificConfig.pastor?.trim() ||
         branchPastorFallback ||
         savedConfig.pastorTitular?.trim() ||
         savedConfig.pastorLocal?.trim() ||
         savedConfig.pastor?.trim() ||
         savedConfig.pastorPresidente?.trim())
      : (savedConfig.pastorTitular?.trim() ||
         savedConfig.pastorLocal?.trim() ||
         savedConfig.pastor?.trim() ||
         savedConfig.pastorPresidente?.trim() ||
         branchObj?.pastor?.trim())) ||
    activeDefaults.pastorTitular;

  const pastorSig =
    branchSpecificConfig.pastorSignatureUrl ||
    branchSpecificConfig.pastorSignature ||
    branchSpecificConfig.pastorLocalSignatureUrl ||
    savedConfig.pastorSignatureUrl ||
    savedConfig.pastorSignature ||
    savedConfig.pastorLocalSignatureUrl ||
    branchSpecificConfig.pastorPresidenteSignatureUrl ||
    savedConfig.pastorPresidenteSignatureUrl ||
    mergedConfig.pastorSignatureUrl ||
    mergedConfig.pastorLocalSignatureUrl ||
    mergedConfig.pastorPresidenteSignatureUrl ||
    "";

  const tesoureiroName =
    (isSpecificBranch
      ? (branchSpecificConfig.tesoureiro1?.trim() ||
         branchSpecificConfig.tesoureiro?.trim() ||
         savedConfig.tesoureiro1?.trim() ||
         savedConfig.tesoureiro?.trim())
      : (savedConfig.tesoureiro1?.trim() ||
         savedConfig.tesoureiro?.trim())) ||
    activeDefaults.tesoureiro1;

  const tesoureiroSig =
    branchSpecificConfig.tesoureiro1SignatureUrl ||
    branchSpecificConfig.tesoureiroSignatureUrl ||
    savedConfig.tesoureiro1SignatureUrl ||
    savedConfig.tesoureiroSignatureUrl ||
    mergedConfig.tesoureiro1SignatureUrl ||
    "";

  const tesoureiro2Name =
    (isSpecificBranch
      ? (branchSpecificConfig.tesoureiro2?.trim() || savedConfig.tesoureiro2?.trim())
      : savedConfig.tesoureiro2?.trim()) ||
    activeDefaults.tesoureiro2;

  const tesoureiro2Sig =
    branchSpecificConfig.tesoureiro2SignatureUrl ||
    savedConfig.tesoureiro2SignatureUrl ||
    mergedConfig.tesoureiro2SignatureUrl ||
    "";

  const secretariaName =
    mergedConfig.secretario1?.trim() ||
    mergedConfig.secretaria?.trim() ||
    mergedConfig.secretaryName?.trim() ||
    savedConfig.secretario1?.trim() ||
    mergedConfig.secretario2?.trim() ||
    savedConfig.secretario2?.trim() ||
    activeDefaults.secretario1;

  const secretariaSig =
    branchSpecificConfig.secretario1SignatureUrl ||
    branchSpecificConfig.secretarySignatureUrl ||
    savedConfig.secretario1SignatureUrl ||
    savedConfig.secretarySignatureUrl ||
    branchSpecificConfig.secretario2SignatureUrl ||
    savedConfig.secretario2SignatureUrl ||
    mergedConfig.secretario1SignatureUrl ||
    mergedConfig.secretarySignatureUrl ||
    mergedConfig.secretario2SignatureUrl ||
    "";

  const churchName =
    (isSpecificBranch ? (branchSpecificConfig.nome || branchObj?.name) : (savedConfig.nome || branchObj?.name)) ||
    mergedConfig.nome ||
    savedConfig.nome ||
    activeDefaults.nome;

  const churchAddress =
    (isSpecificBranch ? (branchSpecificConfig.endereco || branchObj?.address) : (savedConfig.endereco || branchObj?.address)) ||
    mergedConfig.endereco ||
    savedConfig.endereco ||
    activeDefaults.endereco;

  const churchCnpj =
    (isSpecificBranch ? (branchSpecificConfig.cnpj || branchObj?.cnpj) : (savedConfig.cnpj || branchObj?.cnpj)) ||
    mergedConfig.cnpj ||
    savedConfig.cnpj ||
    activeDefaults.cnpj;

  const pickRealLogo = (val: any) =>
    val && typeof val === "string" && !isFallbackDefaultLogo(val) ? val : "";

  const churchLogoUrl =
    pickRealLogo(branchSpecificConfig.logoDataUrl) ||
    pickRealLogo(savedConfig.logoDataUrl) ||
    pickRealLogo(mergedConfig.logoDataUrl) ||
    getRegisteredChurchLogo(activeBranchId);

  const usarConselhoFiscal = mergedConfig.usarConselhoFiscal !== false;

  const cf1Name =
    mergedConfig.conselhoFiscal1 ||
    savedConfig.conselhoFiscal1 ||
    activeDefaults.conselhoFiscal1;
  const cf1Sig =
    branchSpecificConfig.conselhoFiscal1SignatureUrl ||
    savedConfig.conselhoFiscal1SignatureUrl ||
    mergedConfig.conselhoFiscal1SignatureUrl ||
    "";

  const cf2Name =
    mergedConfig.conselhoFiscal2 ||
    savedConfig.conselhoFiscal2 ||
    activeDefaults.conselhoFiscal2;
  const cf2Sig =
    branchSpecificConfig.conselhoFiscal2SignatureUrl ||
    savedConfig.conselhoFiscal2SignatureUrl ||
    mergedConfig.conselhoFiscal2SignatureUrl ||
    "";

  const cf3Name =
    mergedConfig.conselhoFiscal3 ||
    savedConfig.conselhoFiscal3 ||
    activeDefaults.conselhoFiscal3;
  const cf3Sig =
    branchSpecificConfig.conselhoFiscal3SignatureUrl ||
    savedConfig.conselhoFiscal3SignatureUrl ||
    mergedConfig.conselhoFiscal3SignatureUrl ||
    "";

  return {
    pastor: {
      name: pastorName,
      role: "Pastor Presidente / Dirigente",
      signatureUrl: pastorSig,
      phone: branchObj?.phone || mergedConfig.pastorTelefone || savedConfig.pastorTelefone || "",
      email: mergedConfig.pastorEmail || savedConfig.pastorEmail || "",
    },
    pastorPresidente: {
      name: savedConfig.pastorPresidente || mergedConfig.pastorPresidente || "",
      role: "Pastor Presidente / Regional",
      signatureUrl: branchSpecificConfig.pastorPresidenteSignatureUrl || savedConfig.pastorPresidenteSignatureUrl || mergedConfig.pastorPresidenteSignatureUrl || "",
      codigoCredencial: branchSpecificConfig.pastorPresidenteCodigoCredencial || savedConfig.pastorPresidenteCodigoCredencial || mergedConfig.pastorPresidenteCodigoCredencial || "",
    },
    pastorLocal: {
      name: branchSpecificConfig.pastorLocal?.trim() || branchSpecificConfig.pastorTitular?.trim() || branchPastorFallback || savedConfig.pastorLocal?.trim() || pastorName,
      role: "Pastor Local / Dirigente",
      signatureUrl: branchSpecificConfig.pastorLocalSignatureUrl || savedConfig.pastorLocalSignatureUrl || mergedConfig.pastorLocalSignatureUrl || branchSpecificConfig.pastorSignatureUrl || pastorSig || "",
      codigoCredencial: branchSpecificConfig.pastorLocalCodigoCredencial || savedConfig.pastorLocalCodigoCredencial || mergedConfig.pastorLocalCodigoCredencial || "",
    },
    carteirinha: {
      validadeMembro: mergedConfig.validadeCarteirinhaMembro || savedConfig.validadeCarteirinhaMembro || "2 Anos",
      validadeObreiro: mergedConfig.validadeCarteirinhaObreiro || savedConfig.validadeCarteirinhaObreiro || "1 Ano",
    },
    tesoureiro: {
      name: tesoureiroName,
      role: "Tesoureiro(a) Responsável",
      signatureUrl: tesoureiroSig,
      phone: mergedConfig.tesoureiro1Telefone || savedConfig.tesoureiro1Telefone || "",
      email: mergedConfig.tesoureiro1Email || savedConfig.tesoureiro1Email || "",
    },
    tesoureiro2: {
      name: tesoureiro2Name,
      role: "2º Tesoureiro(a)",
      signatureUrl: tesoureiro2Sig,
    },
    secretaria: {
      name: secretariaName,
      role: "Secretário(a) Geral",
      signatureUrl: secretariaSig,
      phone: mergedConfig.secretario1Telefone || savedConfig.secretario1Telefone || "",
      email: mergedConfig.secretario1Email || savedConfig.secretario1Email || "",
    },
    church: {
      name: churchName,
      cnpj: churchCnpj,
      address: churchAddress,
      bairro: branchObj?.bairro || mergedConfig.bairro || activeDefaults.bairro,
      cidade: branchObj?.cidade || mergedConfig.cidade || activeDefaults.cidade,
      cep: mergedConfig.cep || savedConfig.cep || activeDefaults.cep,
      logoUrl: churchLogoUrl,
    },
    conselhoFiscal: {
      cf1: {
        name: cf1Name,
        signatureUrl: cf1Sig,
        role: "1º Conselheiro(a) Fiscal"
      },
      cf2: {
        name: cf2Name,
        signatureUrl: cf2Sig,
        role: "2º Conselheiro(a) Fiscal"
      },
      cf3: {
        name: cf3Name,
        signatureUrl: cf3Sig,
        role: "3º Conselheiro(a) Fiscal"
      }
    },
    usarConselhoFiscal,
  };
}

export function getResolvedReportChurchConfig(activeBranchId?: string, branchList: any[] = []) {
  const leadership = getChurchLeadershipConfig(activeBranchId, branchList);
  let mergedRaw: any = {};
  try {
    const rawGlobal = localStorage.getItem("churchConfig");
    if (rawGlobal) mergedRaw = { ...JSON.parse(rawGlobal) };
    if (activeBranchId && activeBranchId !== "all" && activeBranchId !== "sede") {
      const rawBranch = localStorage.getItem(`churchConfig_${activeBranchId}`);
      if (rawBranch) {
        const parsedBranch = JSON.parse(rawBranch);
        for (const [k, v] of Object.entries(parsedBranch)) {
          if (v !== "" && v !== null && v !== undefined) mergedRaw[k] = v;
        }
      }
    }
  } catch (e) {
    console.warn("Falha ao ler configuração consolidada de Parâmetros:", e);
  }

  return {
    ...mergedRaw,
    nome: leadership.church.name,
    cnpj: leadership.church.cnpj,
    endereco: leadership.church.address,
    bairro: leadership.church.bairro,
    cidade: leadership.church.cidade,
    cep: leadership.church.cep,
    logoDataUrl: leadership.church.logoUrl || mergedRaw.logoDataUrl || "",
    pastorTitular: leadership.pastor.name,
    pastorSignatureUrl: leadership.pastor.signatureUrl || "",
    tesoureiro1: leadership.tesoureiro.name,
    tesoureiro1SignatureUrl: leadership.tesoureiro.signatureUrl || "",
    tesoureiro2: leadership.tesoureiro2.name,
    tesoureiro2SignatureUrl: leadership.tesoureiro2.signatureUrl || "",
    secretario1: leadership.secretaria.name,
    secretario1SignatureUrl: leadership.secretaria.signatureUrl || "",
    usarConselhoFiscal: leadership.usarConselhoFiscal,
    conselhoFiscal1: leadership.conselhoFiscal.cf1.name,
    conselhoFiscal1SignatureUrl: leadership.conselhoFiscal.cf1.signatureUrl || "",
    conselhoFiscal2: leadership.conselhoFiscal.cf2.name,
    conselhoFiscal2SignatureUrl: leadership.conselhoFiscal.cf2.signatureUrl || "",
    conselhoFiscal3: leadership.conselhoFiscal.cf3.name,
    conselhoFiscal3SignatureUrl: leadership.conselhoFiscal.cf3.signatureUrl || "",
  };
}
