// Started as lens's src/viewer/components/Resizer.tsx; ours now. `hiddenStyle` inlined.
import type { KeyboardEvent, PointerEvent as ReactPointerEvent } from 'react';

/** An arrow key moves the edge this far */
const KEY_STEP = 20;

interface ResizerProps {
  id: string;
  label: string;
  /** The id of the panel the drag resizes; the panel is on the handle's right, so moving the edge left widens it */
  panelId: string;
  hidden: boolean;
  /** The panel's width now, and its limits: for the separator's value and its keys */
  width: number;
  limits: { min: number; max: number };
  /** The width a double-click puts back */
  initial: number;
  /** The panel's width for the pointer's position */
  widthAt: (event: PointerEvent, panel: HTMLElement) => number;
  /** The drag ended: the final width */
  onResized: (width: number) => void;
  /** A key or a double-click asked for a width (← → by KEY_STEP, Home/End the limits, double-click `initial`) */
  onKeyResize: (width: number) => void;
}

/**
 * A drag handle on a panel's edge. The width is set on the panel as the pointer moves (no re-render per
 * move). It's a focusable separator too: the arrow keys, Home and End move it, a double-click resets it.
 */
export function Resizer({
  id,
  label,
  panelId,
  hidden,
  width,
  limits,
  initial,
  widthAt,
  onResized,
  onKeyResize,
}: ResizerProps) {
  const startDrag = (down: ReactPointerEvent<HTMLDivElement>) => {
    const panel = document.getElementById(panelId);
    if (!panel) return;
    down.preventDefault();
    const handle = down.currentTarget;
    handle.setPointerCapture(down.pointerId);
    handle.dataset.dragging = '';
    document.body.style.userSelect = 'none';
    const move = (event: PointerEvent) => {
      panel.style.width = widthAt(event, panel) + 'px';
    };
    const up = () => {
      delete handle.dataset.dragging;
      document.body.style.userSelect = '';
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', up);
      // a click without a drag set no width: there's nothing to keep
      const next = parseInt(panel.style.width, 10);
      if (next && next !== width) onResized(next);
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', up);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const to = { ArrowLeft: width + KEY_STEP, ArrowRight: width - KEY_STEP, Home: limits.max, End: limits.min }[
      event.key
    ];
    if (to === undefined) return;
    event.preventDefault();
    // the page's keys don't see it (keys.ts reads only what reaches the document unhandled)
    event.stopPropagation();
    onKeyResize(Math.min(limits.max, Math.max(limits.min, to)));
  };

  return (
    <div
      // the line is 1px; its 4px either side are a wider grip laid over the panels (-mx-1), not a gap between them
      className='relative z-(--z-sticky) -mx-1 w-[9px] flex-none cursor-col-resize bg-line bg-clip-content px-1 outline-none [transition:background-color_var(--motion)] hover:bg-accent focus-visible:bg-accent data-dragging:bg-accent'
      id={id}
      data-part='resizer'
      role='separator'
      tabIndex={0}
      aria-orientation='vertical'
      aria-label={label}
      aria-valuenow={width}
      aria-valuemin={limits.min}
      aria-valuemax={limits.max}
      style={hidden ? { display: 'none' } : undefined}
      onPointerDown={startDrag}
      onKeyDown={onKeyDown}
      onDoubleClick={() => onKeyResize(initial)}
    />
  );
}
