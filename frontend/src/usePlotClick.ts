import { useCallback, useEffect, useRef } from "react";

interface PlotlyDiv extends HTMLElement {
  on: (name: string, handler: (event: { points: { customdata?: unknown }[] }) => void) => void;
  removeAllListeners: (name: string) => void;
}

/**
 * Returns an `onInitialized` prop for <Plot> that reports the clicked point's
 * customdata. react-plotly.js loses its onClick prop when StrictMode remounts
 * the plot in development, so the listener is attached each time instead.
 */
export function usePlotClick(onClick: (customdata: string) => void) {
  const onClickRef = useRef(onClick);
  useEffect(() => {
    onClickRef.current = onClick;
  }, [onClick]);

  return useCallback((_figure: unknown, div: PlotlyDiv) => {
    div.removeAllListeners("plotly_click");
    div.on("plotly_click", (event) => {
      const value = event.points[0]?.customdata;
      if (typeof value === "string") onClickRef.current(value);
    });
  }, []);
}
