import { autoUpdate, flip, FloatingFocusManager, FloatingPortal, offset, safePolygon, shift, useClick, useDismiss, useFloating, useFocus, useHover, useInteractions, useRole } from '@floating-ui/react';
import { useState, type ReactNode } from 'react';
import { Info } from 'lucide-react';
import './infoPopover.css';

interface InfoPopoverProps {
  label: string;
  panelLabel?: string;
  showLabel?: boolean;
  tooltip?: boolean;
  children: ReactNode;
}

export function InfoPopover({ label, panelLabel, showLabel, tooltip, children }: InfoPopoverProps) {
  const [pinned, setPinned] = useState(false);
  const [open, setOpen] = useState(false);
  const { refs, floatingStyles, context } = useFloating({
    open, onOpenChange(next, _event, reason) {
      setOpen(next);
      setPinned(next && reason === 'click');
    }, placement: showLabel ? 'top-end' : 'top-start', strategy: 'fixed',
    middleware: [offset(4), flip({ padding: 8 }), shift({ padding: 8 })],
    whileElementsMounted: autoUpdate,
  });
  const hover = useHover(context, { mouseOnly: true, delay: { open: 250, close: 100 }, handleClose: safePolygon() });
  const focus = useFocus(context);
  const click = useClick(context);
  const dismiss = useDismiss(context);
  const role = useRole(context, { role: tooltip ? 'tooltip' : 'dialog' });
  const { getReferenceProps, getFloatingProps } = useInteractions([hover, focus, click, dismiss, role]);
  return <>
    <button ref={refs.setReference} type="button" className="info-toggle" data-pinned={pinned} aria-label={label} {...getReferenceProps()}>
      <Info className="info-symbol" aria-hidden="true" />
      {showLabel && <span>{label}</span>}
    </button>
    {open && <FloatingPortal>
      <FloatingFocusManager context={context} disabled={tooltip} modal={false} initialFocus={-1}>
        <div ref={refs.setFloating} style={floatingStyles} className={showLabel ? 'info-popover privacy-popover' : 'info-popover'} {...getFloatingProps({ 'aria-label': tooltip ? undefined : panelLabel ?? label })}>
          {children}
        </div>
      </FloatingFocusManager>
    </FloatingPortal>}
  </>;
}
