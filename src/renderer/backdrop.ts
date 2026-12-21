// Closing a modal by a click on its backdrop: only a click that starts and ends on the backdrop. A text selection
// started in the dialog and released outside it also fires a click on the backdrop, which must not close it.
import { useRef, type MouseEvent } from "react";

export function useBackdropClose(onClose: () => void) {
  const pressed = useRef(false);
  return {
    onMouseDown: (e: MouseEvent) => {
      pressed.current = e.target === e.currentTarget;
    },
    onClick: (e: MouseEvent) => {
      if (pressed.current && e.target === e.currentTarget) onClose();
      pressed.current = false;
    },
  };
}
