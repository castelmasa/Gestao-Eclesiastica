import React, { useState, useEffect, useCallback } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Calculator, Copy, Check, ArrowDownRight, Coins } from "lucide-react";
import { toast } from "sonner";

interface FinancialCalculatorModalProps {
  isOpen: boolean;
  onClose: () => void;
  onApplyValue?: (val: number) => void;
  initialValue?: number;
}

function formatBrazilianDisplay(raw: string): string {
  if (!raw || raw === "NaN" || raw === "Infinity" || raw === "-Infinity") return "0";
  const isNegative = raw.startsWith("-");
  const clean = isNegative ? raw.slice(1) : raw;
  const [intPartRaw, decPart] = clean.split(".");
  const intDigits = intPartRaw || "0";
  const formattedInt = intDigits.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const prefix = isNegative ? "-" : "";
  if (decPart !== undefined) {
    return `${prefix}${formattedInt},${decPart}`;
  }
  return `${prefix}${formattedInt}`;
}

function formatCompactExpression(val: number): string {
  if (!Number.isFinite(val)) return "0";
  return val.toLocaleString("pt-BR", { maximumFractionDigits: 2 });
}

export function FinancialCalculatorModal({
  isOpen,
  onClose,
  onApplyValue,
  initialValue
}: FinancialCalculatorModalProps) {
  const [display, setDisplay] = useState("0");
  const [prevValue, setPrevValue] = useState<number | null>(null);
  const [operation, setOperation] = useState<string | null>(null);
  const [waitingForOperand, setWaitingForOperand] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (isOpen && initialValue && initialValue > 0) {
      setDisplay(String(initialValue));
      setPrevValue(null);
      setOperation(null);
      setWaitingForOperand(false);
    }
  }, [isOpen, initialValue]);

  const inputDigit = useCallback((digit: string) => {
    setWaitingForOperand((waiting) => {
      if (waiting) {
        setDisplay(digit);
        return false;
      }
      setDisplay((curr) => {
        if (curr === "0") return digit;
        if (curr.replace(/[-.]/g, "").length >= 14) return curr;
        return curr + digit;
      });
      return false;
    });
  }, []);

  const inputDecimal = useCallback(() => {
    if (waitingForOperand) {
      setDisplay("0.");
      setWaitingForOperand(false);
      return;
    }
    setDisplay((curr) => (curr.includes(".") ? curr : curr + "."));
  }, [waitingForOperand]);

  const clearAll = useCallback(() => {
    setDisplay("0");
    setPrevValue(null);
    setOperation(null);
    setWaitingForOperand(false);
  }, []);

  const clearEntry = useCallback(() => {
    setDisplay("0");
  }, []);

  const backspace = useCallback(() => {
    if (waitingForOperand) return;
    setDisplay((curr) => (curr.length > 1 ? curr.slice(0, -1) : "0"));
  }, [waitingForOperand]);

  const performOperation = useCallback((nextOperator: string) => {
    const inputValue = parseFloat(display);

    if (prevValue === null) {
      setPrevValue(inputValue);
    } else if (operation && !waitingForOperand) {
      const currentValue = prevValue || 0;
      let newValue = currentValue;

      switch (operation) {
        case "+":
          newValue = currentValue + inputValue;
          break;
        case "-":
          newValue = currentValue - inputValue;
          break;
        case "×":
          newValue = currentValue * inputValue;
          break;
        case "÷":
          newValue = inputValue !== 0 ? currentValue / inputValue : 0;
          break;
      }

      setPrevValue(newValue);
      const rounded = Math.round((newValue + Number.EPSILON) * 100) / 100;
      setDisplay(String(rounded));
    }

    setWaitingForOperand(true);
    setOperation(nextOperator);
  }, [display, prevValue, operation, waitingForOperand]);

  const calculateResult = useCallback(() => {
    if (!operation || prevValue === null) return;
    const inputValue = parseFloat(display);
    let newValue = prevValue;

    switch (operation) {
      case "+":
        newValue = prevValue + inputValue;
        break;
      case "-":
        newValue = prevValue - inputValue;
        break;
      case "×":
        newValue = prevValue * inputValue;
        break;
      case "÷":
        newValue = inputValue !== 0 ? prevValue / inputValue : 0;
        break;
    }

    const rounded = Math.round((newValue + Number.EPSILON) * 100) / 100;
    setDisplay(String(rounded));
    setPrevValue(null);
    setOperation(null);
    setWaitingForOperand(true);
  }, [display, prevValue, operation]);

  const applyPresetChurchCalc = (type: "dizimo" | "repasse5" | "metade") => {
    const val = parseFloat(display) || 0;
    let res = 0;
    let desc = "";

    switch (type) {
      case "dizimo":
        res = val * 0.10;
        desc = `Dízimo (10% de R$ ${val.toLocaleString("pt-BR", { minimumFractionDigits: 2 })})`;
        break;
      case "repasse5":
        res = val * 0.05;
        desc = `Repasse Convencional (5% de R$ ${val.toLocaleString("pt-BR", { minimumFractionDigits: 2 })})`;
        break;
      case "metade":
        res = val / 2;
        desc = `Divisão 50/50 de R$ ${val.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}`;
        break;
    }

    const rounded = Math.round((res + Number.EPSILON) * 100) / 100;
    setDisplay(String(rounded));
    setWaitingForOperand(true);
    toast.info(`${desc} = R$ ${rounded.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}`);
  };

  const copyToClipboard = () => {
    const formatted = (parseFloat(display) || 0).toLocaleString("pt-BR", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
    navigator.clipboard.writeText(formatted);
    setCopied(true);
    toast.success(`Valor R$ ${formatted} copiado para a área de transferência!`);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleApply = () => {
    const val = parseFloat(display);
    if (!isNaN(val) && onApplyValue) {
      onApplyValue(val);
      toast.success(`Valor R$ ${val.toLocaleString("pt-BR", { minimumFractionDigits: 2 })} aplicado com sucesso!`);
      onClose();
    }
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!isOpen) return;
      if (e.key >= "0" && e.key <= "9") {
        inputDigit(e.key);
      } else if (e.key === "." || e.key === ",") {
        inputDecimal();
      } else if (e.key === "+") {
        performOperation("+");
      } else if (e.key === "-") {
        performOperation("-");
      } else if (e.key === "*") {
        performOperation("×");
      } else if (e.key === "/") {
        e.preventDefault();
        performOperation("÷");
      } else if (e.key === "Enter" || e.key === "=") {
        e.preventDefault();
        calculateResult();
      } else if (e.key === "Backspace") {
        backspace();
      } else if (e.key === "Escape") {
        if (display !== "0" || prevValue !== null || operation !== null) {
          e.preventDefault();
          e.stopPropagation();
          clearAll();
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, display, prevValue, operation, inputDigit, inputDecimal, performOperation, calculateResult, backspace, clearAll]);

  const formattedDisplay = formatBrazilianDisplay(display);
  const displaySizeClass =
    formattedDisplay.length > 15
      ? "text-2xl sm:text-3xl"
      : formattedDisplay.length > 11
        ? "text-3xl sm:text-4xl"
        : "text-4xl sm:text-5xl";

  return (
    <Dialog open={isOpen} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="w-[95vw] sm:max-w-[500px] p-0 gap-0 rounded-2xl bg-slate-950 text-slate-100 border border-slate-800/90 shadow-2xl overflow-hidden">
        {/* Cabeçalho sóbrio e refinado sem gradiente saturado */}
        <DialogHeader className="!m-0 !mx-0 !mt-0 !bg-none bg-slate-900/95 px-6 py-4 pr-14 border-b border-slate-800/90 text-left space-y-1">
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-emerald-500/15 text-emerald-400 flex items-center justify-center border border-emerald-500/25 shrink-0">
              <Calculator className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <DialogTitle className="text-lg sm:text-xl font-bold text-white tracking-tight">
                Calculadora Eclesiástica
              </DialogTitle>
              <DialogDescription className="text-sm text-slate-400 mt-0.5">
                Tesouraria, Dízimos, Ofertas e Repasses
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="p-5 sm:p-6 space-y-5">
          {/* Visor de Alta Legibilidade */}
          <div className="bg-slate-900 rounded-2xl px-5 py-4 border border-slate-800 shadow-inner space-y-2">
            <div className="flex items-center justify-between min-h-[24px]">
              <span className="text-base sm:text-lg text-slate-400 font-mono tabular-nums font-medium">
                {prevValue !== null && operation
                  ? `${formatCompactExpression(prevValue)} ${operation}`
                  : "\u00A0"}
              </span>
              <span className="text-xs font-semibold text-emerald-400 tracking-wider uppercase flex items-center gap-1.5">
                <Coins className="w-3.5 h-3.5" /> BRL (R$)
              </span>
            </div>

            <div className="flex items-baseline justify-between gap-3 pt-1">
              <span className="text-xl sm:text-2xl font-semibold text-slate-500 select-none shrink-0">
                R$
              </span>
              <div
                className={`${displaySizeClass} font-bold font-mono tabular-nums tracking-tight text-white text-right flex-1 truncate leading-none py-0.5`}
                title={`R$ ${formattedDisplay}`}
              >
                {formattedDisplay}
              </div>
            </div>
          </div>

          {/* Atalhos Rápidos da Tesouraria */}
          <div className="space-y-2">
            <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider block">
              Cálculos Rápidos da Igreja
            </span>
            <div className="grid grid-cols-3 gap-2.5">
              <Button
                type="button"
                variant="outline"
                onClick={() => applyPresetChurchCalc("dizimo")}
                className="h-12 text-sm sm:text-base font-bold rounded-xl bg-slate-900 border-emerald-700/50 text-emerald-300 hover:bg-emerald-950/60 hover:text-emerald-200 hover:border-emerald-500/60 transition-colors"
                title="Calcula 10% do valor digitado"
              >
                10% Dízimo
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => applyPresetChurchCalc("repasse5")}
                className="h-12 text-sm sm:text-base font-bold rounded-xl bg-slate-900 border-amber-700/50 text-amber-300 hover:bg-amber-950/60 hover:text-amber-200 hover:border-amber-500/60 transition-colors"
                title="Calcula 5% de repasse convencional"
              >
                5% Convenção
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => applyPresetChurchCalc("metade")}
                className="h-12 text-sm sm:text-base font-bold rounded-xl bg-slate-900 border-sky-700/50 text-sky-300 hover:bg-sky-950/60 hover:text-sky-200 hover:border-sky-500/60 transition-colors"
                title="Divide o valor em 2 partes iguais"
              >
                50% Metade
              </Button>
            </div>
          </div>

          {/* Teclado Numérico Amplo */}
          <div className="grid grid-cols-4 gap-2.5 font-mono">
            <Button
              type="button"
              variant="ghost"
              onClick={clearAll}
              className="h-14 text-base sm:text-lg font-bold bg-rose-950/30 border border-rose-900/40 text-rose-400 hover:bg-rose-950/60 hover:text-rose-300 rounded-xl transition-all active:scale-[0.98]"
            >
              AC
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={clearEntry}
              className="h-14 text-base sm:text-lg font-bold bg-amber-950/30 border border-amber-900/40 text-amber-400 hover:bg-amber-950/60 hover:text-amber-300 rounded-xl transition-all active:scale-[0.98]"
            >
              C
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={backspace}
              aria-label="Apagar último dígito"
              className="h-14 text-xl sm:text-2xl font-bold bg-slate-900 border border-slate-800 text-slate-300 hover:bg-slate-800 hover:text-white rounded-xl transition-all active:scale-[0.98]"
            >
              ⌫
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => performOperation("÷")}
              className={`h-14 text-2xl sm:text-[28px] font-bold rounded-xl transition-all active:scale-[0.98] ${
                operation === "÷" && waitingForOperand
                  ? "bg-emerald-500/20 border-emerald-400 text-emerald-300"
                  : "bg-slate-900 border-slate-700/80 text-emerald-400 hover:bg-emerald-950/60 hover:text-emerald-300"
              }`}
            >
              ÷
            </Button>

            {/* Linha 7, 8, 9, × */}
            <Button
              type="button"
              variant="secondary"
              onClick={() => inputDigit("7")}
              className="h-14 sm:h-16 text-2xl sm:text-[28px] font-bold tabular-nums bg-slate-800/85 hover:bg-slate-700 border border-slate-700/50 text-white rounded-xl transition-all active:scale-[0.98]"
            >
              7
            </Button>
            <Button
              type="button"
              variant="secondary"
              onClick={() => inputDigit("8")}
              className="h-14 sm:h-16 text-2xl sm:text-[28px] font-bold tabular-nums bg-slate-800/85 hover:bg-slate-700 border border-slate-700/50 text-white rounded-xl transition-all active:scale-[0.98]"
            >
              8
            </Button>
            <Button
              type="button"
              variant="secondary"
              onClick={() => inputDigit("9")}
              className="h-14 sm:h-16 text-2xl sm:text-[28px] font-bold tabular-nums bg-slate-800/85 hover:bg-slate-700 border border-slate-700/50 text-white rounded-xl transition-all active:scale-[0.98]"
            >
              9
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => performOperation("×")}
              className={`h-14 sm:h-16 text-2xl sm:text-[28px] font-bold rounded-xl transition-all active:scale-[0.98] ${
                operation === "×" && waitingForOperand
                  ? "bg-emerald-500/20 border-emerald-400 text-emerald-300"
                  : "bg-slate-900 border-slate-700/80 text-emerald-400 hover:bg-emerald-950/60 hover:text-emerald-300"
              }`}
            >
              ×
            </Button>

            {/* Linha 4, 5, 6, - */}
            <Button
              type="button"
              variant="secondary"
              onClick={() => inputDigit("4")}
              className="h-14 sm:h-16 text-2xl sm:text-[28px] font-bold tabular-nums bg-slate-800/85 hover:bg-slate-700 border border-slate-700/50 text-white rounded-xl transition-all active:scale-[0.98]"
            >
              4
            </Button>
            <Button
              type="button"
              variant="secondary"
              onClick={() => inputDigit("5")}
              className="h-14 sm:h-16 text-2xl sm:text-[28px] font-bold tabular-nums bg-slate-800/85 hover:bg-slate-700 border border-slate-700/50 text-white rounded-xl transition-all active:scale-[0.98]"
            >
              5
            </Button>
            <Button
              type="button"
              variant="secondary"
              onClick={() => inputDigit("6")}
              className="h-14 sm:h-16 text-2xl sm:text-[28px] font-bold tabular-nums bg-slate-800/85 hover:bg-slate-700 border border-slate-700/50 text-white rounded-xl transition-all active:scale-[0.98]"
            >
              6
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => performOperation("-")}
              className={`h-14 sm:h-16 text-2xl sm:text-[28px] font-bold rounded-xl transition-all active:scale-[0.98] ${
                operation === "-" && waitingForOperand
                  ? "bg-emerald-500/20 border-emerald-400 text-emerald-300"
                  : "bg-slate-900 border-slate-700/80 text-emerald-400 hover:bg-emerald-950/60 hover:text-emerald-300"
              }`}
            >
              −
            </Button>

            {/* Linha 1, 2, 3, + */}
            <Button
              type="button"
              variant="secondary"
              onClick={() => inputDigit("1")}
              className="h-14 sm:h-16 text-2xl sm:text-[28px] font-bold tabular-nums bg-slate-800/85 hover:bg-slate-700 border border-slate-700/50 text-white rounded-xl transition-all active:scale-[0.98]"
            >
              1
            </Button>
            <Button
              type="button"
              variant="secondary"
              onClick={() => inputDigit("2")}
              className="h-14 sm:h-16 text-2xl sm:text-[28px] font-bold tabular-nums bg-slate-800/85 hover:bg-slate-700 border border-slate-700/50 text-white rounded-xl transition-all active:scale-[0.98]"
            >
              2
            </Button>
            <Button
              type="button"
              variant="secondary"
              onClick={() => inputDigit("3")}
              className="h-14 sm:h-16 text-2xl sm:text-[28px] font-bold tabular-nums bg-slate-800/85 hover:bg-slate-700 border border-slate-700/50 text-white rounded-xl transition-all active:scale-[0.98]"
            >
              3
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => performOperation("+")}
              className={`h-14 sm:h-16 text-2xl sm:text-[28px] font-bold rounded-xl transition-all active:scale-[0.98] ${
                operation === "+" && waitingForOperand
                  ? "bg-emerald-500/20 border-emerald-400 text-emerald-300"
                  : "bg-slate-900 border-slate-700/80 text-emerald-400 hover:bg-emerald-950/60 hover:text-emerald-300"
              }`}
            >
              +
            </Button>

            {/* Linha 0, ,, = */}
            <Button
              type="button"
              variant="secondary"
              onClick={() => inputDigit("0")}
              className="col-span-2 h-14 sm:h-16 text-2xl sm:text-[28px] font-bold tabular-nums bg-slate-800/85 hover:bg-slate-700 border border-slate-700/50 text-white rounded-xl transition-all active:scale-[0.98]"
            >
              0
            </Button>
            <Button
              type="button"
              variant="secondary"
              onClick={inputDecimal}
              className="h-14 sm:h-16 text-2xl sm:text-[28px] font-bold bg-slate-800/85 hover:bg-slate-700 border border-slate-700/50 text-white rounded-xl transition-all active:scale-[0.98]"
            >
              ,
            </Button>
            <Button
              type="button"
              onClick={calculateResult}
              className="h-14 sm:h-16 text-2xl sm:text-[28px] font-extrabold bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl shadow-lg shadow-emerald-950/50 transition-all active:scale-[0.98]"
            >
              =
            </Button>
          </div>

          {/* Rodapé de Ações */}
          <div className="pt-4 flex items-center justify-between gap-3 border-t border-slate-800/90">
            <Button
              type="button"
              variant="outline"
              onClick={copyToClipboard}
              className="h-12 px-5 text-sm sm:text-base font-semibold rounded-xl bg-slate-900 border-slate-700 hover:bg-slate-800 text-slate-200"
            >
              {copied ? (
                <>
                  <Check className="w-4 h-4 mr-2 text-emerald-400" />
                  Copiado!
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4 mr-2" />
                  Copiar Valor
                </>
              )}
            </Button>

            {onApplyValue && (
              <Button
                type="button"
                onClick={handleApply}
                className="h-12 px-5 text-sm sm:text-base font-bold rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white shadow-sm flex items-center gap-2"
              >
                <ArrowDownRight className="w-4 h-4" />
                Inserir no Formulário
              </Button>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
