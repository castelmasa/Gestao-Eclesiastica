import React, { useEffect, useState } from "react";
import { Calendar, ChevronLeft, ChevronRight, X } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const MONTHS_SHORT = [
  "Jan", "Fev", "Mar", "Abr",
  "Mai", "Jun", "Jul", "Ago",
  "Set", "Out", "Nov", "Dez"
];

const MONTHS_FULL = [
  "Janeiro", "Fevereiro", "Março", "Abril",
  "Maio", "Junho", "Julho", "Agosto",
  "Setembro", "Outubro", "Novembro", "Dezembro"
];

export interface MonthYearPickerProps {
  value: string;
  onChange: (value: string) => void;
  allowClear?: boolean;
  placeholder?: string;
  clearLabel?: string;
  className?: string;
  triggerClassName?: string;
  id?: string;
  title?: string;
  disabled?: boolean;
}

export function MonthYearPicker({
  value,
  onChange,
  allowClear = false,
  placeholder = "Selecionar mês...",
  clearLabel = "Todos os meses",
  className,
  triggerClassName,
  id,
  title,
  disabled = false,
}: MonthYearPickerProps) {
  const [open, setOpen] = useState(false);

  const parsedParts = value && /^\d{4}-\d{2}/.test(value)
    ? value.slice(0, 7).split("-").map(Number)
    : null;

  const selectedYear = parsedParts && !isNaN(parsedParts[0]) ? parsedParts[0] : null;
  const selectedMonth = parsedParts && !isNaN(parsedParts[1]) ? parsedParts[1] : null;

  const [displayYear, setDisplayYear] = useState<number>(
    () => selectedYear || new Date().getFullYear()
  );

  useEffect(() => {
    if (selectedYear) {
      setDisplayYear(selectedYear);
    }
  }, [selectedYear]);

  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;

  const formattedLabel =
    selectedYear && selectedMonth && MONTHS_FULL[selectedMonth - 1]
      ? `${MONTHS_FULL[selectedMonth - 1]} de ${selectedYear}`
      : allowClear
      ? clearLabel
      : placeholder;

  const handleSelectMonth = (monthIndex: number) => {
    const mm = String(monthIndex + 1).padStart(2, "0");
    onChange(`${displayYear}-${mm}`);
    setOpen(false);
  };

  const handleCurrentMonth = () => {
    const mm = String(currentMonth).padStart(2, "0");
    setDisplayYear(currentYear);
    onChange(`${currentYear}-${mm}`);
    setOpen(false);
  };

  const handleClear = (e?: React.MouseEvent) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    onChange("");
    setOpen(false);
  };

  return (
    <div className={cn("relative inline-flex items-center", className)}>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            id={id}
            type="button"
            variant="outline"
            disabled={disabled}
            title={title || "Selecionar mês e ano"}
            className={cn(
              "h-9 w-full justify-between gap-2 bg-background px-3 text-xs font-medium text-foreground hover:bg-muted/50",
              !value && "text-muted-foreground",
              triggerClassName
            )}
          >
            <span className="flex items-center gap-2 truncate">
              <Calendar className="h-3.5 w-3.5 shrink-0 text-primary" />
              <span className="truncate">{formattedLabel}</span>
            </span>
            {allowClear && value ? (
              <span
                role="button"
                tabIndex={-1}
                aria-label="Limpar filtro de mês"
                onClick={handleClear}
                className="ml-1 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="h-3 w-3" />
              </span>
            ) : null}
          </Button>
        </PopoverTrigger>
        <PopoverContent
          align="start"
          className="w-64 p-3 shadow-lg border-border bg-popover z-[100]"
        >
          {/* Seletor de Ano */}
          <div className="flex items-center justify-between pb-2.5 mb-2.5 border-b border-border/70">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              onClick={() => setDisplayYear((y) => y - 1)}
              aria-label="Ano anterior"
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <span className="text-sm font-bold text-foreground tracking-wide">
              {displayYear}
            </span>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              onClick={() => setDisplayYear((y) => y + 1)}
              aria-label="Próximo ano"
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>

          {/* Grade de 12 Meses */}
          <div className="grid grid-cols-3 gap-1.5">
            {MONTHS_SHORT.map((label, idx) => {
              const monthNum = idx + 1;
              const isSelected = selectedYear === displayYear && selectedMonth === monthNum;
              const isThisMonth = currentYear === displayYear && currentMonth === monthNum;

              return (
                <Button
                  key={label}
                  type="button"
                  variant={isSelected ? "default" : "ghost"}
                  size="sm"
                  onClick={() => handleSelectMonth(idx)}
                  className={cn(
                    "h-8 text-xs font-medium",
                    isSelected && "font-bold shadow-xs",
                    !isSelected && isThisMonth && "border border-primary/40 text-primary font-semibold"
                  )}
                >
                  {label}
                </Button>
              );
            })}
          </div>

          {/* Ações Rápidas */}
          <div className="flex items-center justify-between gap-2 pt-2.5 mt-2.5 border-t border-border/70">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={handleCurrentMonth}
              className="h-7 flex-1 text-[11px] font-semibold"
            >
              Mês Atual
            </Button>
            {allowClear && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => handleClear()}
                className="h-7 flex-1 text-[11px] font-medium"
              >
                {clearLabel}
              </Button>
            )}
          </div>
        </PopoverContent>
      </Popover>
    </div>
  );
}
