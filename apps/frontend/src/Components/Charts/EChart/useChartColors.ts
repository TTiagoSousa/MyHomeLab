import { useEffect, useState } from 'react';

export interface ChartColors {
  accent: string;
  text: string;
  textSoft: string;
  textFaint: string;
  line: string;
  lineStrong: string;
  panel: string;
}

const read = (name: string, fallback: string) =>
  getComputedStyle(document.body).getPropertyValue(name).trim() || fallback;

const readChartColors = (): ChartColors => ({
  accent: read('--accent', '#6B93FF'),
  text: read('--text-main', '#E7E8EB'),
  textSoft: read('--text-soft', '#A3A7B0'),
  textFaint: read('--text-faint', '#6E737D'),
  line: read('--hud-line', '#2A2B32'),
  lineStrong: read('--hud-line-strong', '#383A42'),
  panel: read('--modal-background', '#1C1D22'),
});

export function useChartColors(): ChartColors {
  const [colors, setColors] = useState<ChartColors>(readChartColors);

  useEffect(() => {
    setColors(readChartColors());
    const observer = new MutationObserver(() => setColors(readChartColors()));
    observer.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, []);

  return colors;
}
