import { useRef, type KeyboardEvent, type PointerEvent } from "react";
import { maxPanelWidth, PANEL_DEFAULT, PANEL_MIN, PANEL_STEP } from "../panelWidth";
import { usePanelWidth, useShellStore } from "../store";
import styles from "./PanelResizer.module.css";

type PanelResizerProps = {
  /** True while the edge is dragged, so the shell can drop its width animation. */
  onDragging: (dragging: boolean) => void;
};

/** The panel's left edge: drag it, press the arrow keys on it, or double-click it to reset. */
export function PanelResizer({ onDragging }: PanelResizerProps) {
  const { width } = usePanelWidth();
  const max = useShellStore((state) => maxPanelWidth(state.viewport));
  const setPanelWidth = useShellStore((state) => state.setPanelWidth);
  const drag = useRef<{ x: number; width: number } | null>(null);

  const start = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { x: event.clientX, width };
  };
  const move = (event: PointerEvent) => {
    if (!drag.current || event.clientX === drag.current.x) return;
    onDragging(true);
    setPanelWidth(drag.current.width + drag.current.x - event.clientX);
  };
  const end = () => {
    drag.current = null;
    onDragging(false);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    // The handle is the panel's left edge, so left makes the panel wider.
    const step = event.key === "ArrowLeft" ? PANEL_STEP : event.key === "ArrowRight" ? -PANEL_STEP : 0;
    if (!step) return;
    event.preventDefault();
    setPanelWidth(width + step);
  };

  return (
    <div
      className={styles.handle}
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize Quillbert"
      aria-valuenow={width}
      aria-valuemin={Math.min(PANEL_MIN, max)}
      aria-valuemax={max}
      aria-valuetext={`${width} pixels wide`}
      tabIndex={0}
      title="Drag to resize, double-click to reset"
      onPointerDown={start}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={end}
      onLostPointerCapture={end}
      onKeyDown={onKeyDown}
      onDoubleClick={() => setPanelWidth(PANEL_DEFAULT)}
    />
  );
}
