import React from 'react';

export interface ChartPoint {
  epoch: number;
  box_loss?: number;
  cls_loss?: number;
  map50?: number;
}

export const LineChart: React.FC<{ data: ChartPoint[] }> = ({ data }) => {
  const w = 640;
  const h = 210;
  const padL = 40;
  const padR = 16;
  const padT = 16;
  const padB = 28;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  if (!data.length) {
    return (
      <div
        className="h-[210px] rounded-[6px] border flex items-center justify-center font-mono text-[12px]"
        style={{
          borderColor: 'var(--rf-lab-line)',
          color: 'var(--rf-lab-muted)',
        }}
      >
        Waiting for first epoch telemetry…
      </div>
    );
  }

  const maxEpoch = Math.max(1, ...data.map((d) => d.epoch));
  const maxY = Math.max(
    1,
    ...data.flatMap((d) => [d.box_loss ?? 0, d.cls_loss ?? 0, d.map50 ?? 0]),
  );

  const toX = (epoch: number) =>
    padL + ((epoch - 1) / Math.max(1, maxEpoch - 1)) * plotW;
  const toY = (val: number) => padT + plotH - (val / maxY) * plotH;

  const buildPath = (key: 'map50' | 'box_loss' | 'cls_loss') => {
    const pts = data.filter((d) => typeof d[key] === 'number');
    return pts
      .map((d, idx) => `${idx === 0 ? 'M' : 'L'} ${toX(d.epoch).toFixed(1)} ${toY(d[key] || 0).toFixed(1)}`)
      .join(' ');
  };

  return (
    <div className="flex flex-col gap-2">
      <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-auto block">
        {/* Horizontal gridlines */}
        {[0, 0.25, 0.5, 0.75, 1].map((t) => {
          const y = padT + plotH * (1 - t);
          return (
            <g key={t}>
              <line
                x1={padL}
                y1={y}
                x2={w - padR}
                y2={y}
                stroke="var(--rf-lab-line)"
                strokeWidth={1}
                strokeDasharray="3 3"
              />
              <text
                x={padL - 6}
                y={y + 4}
                textAnchor="end"
                fontSize={10}
                fontFamily="var(--rf-font-mono)"
                fill="var(--rf-lab-muted)"
              >
                {(maxY * t).toFixed(2)}
              </text>
            </g>
          );
        })}

        {/* mAP50 series (sun yellow) */}
        <path d={buildPath('map50')} fill="none" stroke="var(--rf-sun)" strokeWidth={2.5} />
        {/* box_loss series (sea teal) */}
        <path d={buildPath('box_loss')} fill="none" stroke="var(--rf-sea)" strokeWidth={2} />
        {/* cls_loss series (orange) */}
        <path d={buildPath('cls_loss')} fill="none" stroke="var(--rf-orange)" strokeWidth={2} />

        {/* Data dots */}
        {data.map((d) => (
          <g key={d.epoch}>
            {typeof d.map50 === 'number' && (
              <circle cx={toX(d.epoch)} cy={toY(d.map50)} r={3} fill="var(--rf-sun)" />
            )}
            {typeof d.box_loss === 'number' && (
              <circle cx={toX(d.epoch)} cy={toY(d.box_loss)} r={2.5} fill="var(--rf-sea)" />
            )}
          </g>
        ))}

        {/* X axis ticks */}
        <text
          x={padL}
          y={h - 6}
          fontSize={10}
          fontFamily="var(--rf-font-mono)"
          fill="var(--rf-lab-muted)"
        >
          Epoch 1
        </text>
        <text
          x={w - padR}
          y={h - 6}
          textAnchor="end"
          fontSize={10}
          fontFamily="var(--rf-font-mono)"
          fill="var(--rf-lab-muted)"
        >
          Epoch {maxEpoch}
        </text>
      </svg>

      <div className="flex flex-wrap items-center gap-4 font-mono text-[11px] text-lab-muted">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-1 inline-block" style={{ backgroundColor: 'var(--rf-sun)' }} />
          mAP@50
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-1 inline-block" style={{ backgroundColor: 'var(--rf-sea)' }} />
          box_loss
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-1 inline-block" style={{ backgroundColor: 'var(--rf-orange)' }} />
          cls_loss
        </span>
      </div>
    </div>
  );
};
