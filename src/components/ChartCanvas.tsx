import { useEffect, useRef } from 'react';
import Chart, { type ChartConfiguration } from 'chart.js/auto';

interface ChartCanvasProps {
  config: ChartConfiguration;
  height?: number;
  dark?: boolean;
}

export function ChartCanvas({ config, height = 260, dark = false }: ChartCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const chartRef = useRef<Chart | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    if (chartRef.current) {
      chartRef.current.destroy();
    }

    const textColor = dark ? '#94a3b8' : '#475569';
    const gridColor = dark ? 'rgba(148, 163, 184, 0.12)' : 'rgba(15, 23, 42, 0.06)';

    const themedConfig: ChartConfiguration = {
      ...config,
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: {
          mode: 'index',
          intersect: false,
        },
        ...config.options,
        plugins: {
          legend: {
            labels: {
              color: textColor,
              font: { family: "'DM Sans', sans-serif", size: 12 },
              boxWidth: 10,
              usePointStyle: true,
            },
            ...config.options?.plugins?.legend,
          },
          tooltip: {
            backgroundColor: dark ? '#0f172a' : '#0b1736',
            titleColor: '#f8fafc',
            bodyColor: '#e2e8f0',
            borderColor: dark ? '#334155' : '#1e3a8a',
            borderWidth: 1,
            padding: 10,
            cornerRadius: 8,
            ...config.options?.plugins?.tooltip,
          },
        },
        scales:
          config.type === 'doughnut' || config.type === 'pie'
            ? undefined
            : {
                x: {
                  ticks: { color: textColor, font: { family: "'DM Sans', sans-serif", size: 11 } },
                  grid: { color: gridColor },
                  ...(config.options?.scales?.x ?? {}),
                },
                y: {
                  ticks: { color: textColor, font: { family: "'JetBrains Mono', monospace", size: 11 } },
                  grid: { color: gridColor },
                  ...(config.options?.scales?.y ?? {}),
                },
              },
      },
    };

    chartRef.current = new Chart(canvas, themedConfig);

    return () => {
      chartRef.current?.destroy();
      chartRef.current = null;
    };
  }, [config, dark]);

  return (
    <div style={{ height: `${height}px` }} className="relative w-full">
      <canvas ref={canvasRef} />
    </div>
  );
}
