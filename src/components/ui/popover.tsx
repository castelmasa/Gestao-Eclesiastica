import * as React from "react"
import * as PopoverPrimitive from "@radix-ui/react-popover"
import { cn } from "@/lib/utils"
import {
  CLOSE_TRANSIENT_POPUPS_EVENT,
  unlockStaleModalLocks,
  wasTransientPopupClosedRecently,
} from "@/lib/domLockGuard"

const Popover = ({
  open: openProp,
  defaultOpen,
  onOpenChange,
  ...props
}: React.ComponentPropsWithoutRef<typeof PopoverPrimitive.Root>) => {
  const [uncontrolledOpen, setUncontrolledOpen] = React.useState(defaultOpen ?? false)
  const isControlled = openProp !== undefined
  const open = isControlled ? openProp : uncontrolledOpen

  const handleOpenChange = React.useCallback(
    (nextOpen: boolean) => {
      if (!isControlled) {
        setUncontrolledOpen(nextOpen)
      }
      onOpenChange?.(nextOpen)
    },
    [isControlled, onOpenChange]
  )

  React.useEffect(() => {
    if (!open) return
    const forceClose = () => {
      handleOpenChange(false)
    }
    window.addEventListener(CLOSE_TRANSIENT_POPUPS_EVENT, forceClose)
    document.addEventListener("fullscreenchange", forceClose)
    document.addEventListener("webkitfullscreenchange", forceClose)
    return () => {
      window.removeEventListener(CLOSE_TRANSIENT_POPUPS_EVENT, forceClose)
      document.removeEventListener("fullscreenchange", forceClose)
      document.removeEventListener("webkitfullscreenchange", forceClose)
    }
  }, [open, handleOpenChange])

  return (
    <PopoverPrimitive.Root
      open={open}
      onOpenChange={handleOpenChange}
      {...props}
    />
  )
}
const PopoverTrigger = PopoverPrimitive.Trigger
const PopoverContent = React.forwardRef<
  React.ElementRef<typeof PopoverPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof PopoverPrimitive.Content>
>(({ className, align = "center", sideOffset = 4, onCloseAutoFocus, ...props }, ref) => {
  React.useEffect(() => {
    return () => {
      unlockStaleModalLocks(false);
      requestAnimationFrame(() => unlockStaleModalLocks(false));
    };
  }, []);

  const handleCloseAutoFocus = React.useCallback(
    (event: Event) => {
      onCloseAutoFocus?.(event);
      if (!event.defaultPrevented && wasTransientPopupClosedRecently(300)) {
        event.preventDefault();
      }
    },
    [onCloseAutoFocus]
  );

  return (
  <PopoverPrimitive.Portal>
    <PopoverPrimitive.Content
      ref={ref}
      align={align}
      sideOffset={sideOffset}
      onCloseAutoFocus={handleCloseAutoFocus}
      className={cn(
        "z-50 w-72 rounded-md border border-slate-200 bg-white p-4 text-slate-950 shadow-md outline-none data-[state=closed]:pointer-events-none data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-50",
        className
      )}
      {...props}
    />
  </PopoverPrimitive.Portal>
  );
})
PopoverContent.displayName = PopoverPrimitive.Content.displayName

export { Popover, PopoverTrigger, PopoverContent }
