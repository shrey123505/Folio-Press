export type ChartType = 'bar' | 'line' | 'pie';

export interface ChartDataPoint {
  label: string;
  value: number;
}

export interface ChartSpec {
  type: ChartType;
  title: string;
  accentColor: string;
  data: ChartDataPoint[];
}

const PIE_PALETTE = [
  '#2563EB',
  '#0F766E',
  '#7E22CE',
  '#B45309',
  '#9F1239',
  '#15803D',
  '#4338CA',
  '#475569',
];

function escapeXml(str: string): string {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function defaultChartSpec(type: ChartType = 'bar'): ChartSpec {
  return {
    type,
    title: 'Quarterly Revenue ($k)',
    accentColor: '#2563EB',
    data: [
      { label: 'Q1', value: 42 },
      { label: 'Q2', value: 58 },
      { label: 'Q3', value: 74 },
      { label: 'Q4', value: 91 },
    ],
  };
}

/**
 * Generates a crisp standalone SVG string suitable for editor live preview,
 * standalone HTML, print-to-PDF, and rasterization into PDF/DOCX.
 */
export function renderChartSvg(spec: ChartSpec, darkMode = false): string {
  const width = 560;
  const height = 270;
  const bg = darkMode ? '#161920' : '#FFFFFF';
  const textPrimary = darkMode ? '#F1F5F9' : '#111827';
  const textMuted = darkMode ? '#94A3B8' : '#64748B';
  const gridColor = darkMode ? '#2A303C' : '#E2E6EC';
  const accent = spec.accentColor || '#2563EB';
  const points = (spec.data || []).filter((d) => Number.isFinite(d.value));

  if (points.length === 0) {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">
      <rect width="100%" height="100%" rx="8" fill="${bg}" />
      <text x="${width / 2}" y="${height / 2}" text-anchor="middle" fill="${textMuted}" font-family="Plus Jakarta Sans, sans-serif" font-size="13">No chart data</text>
    </svg>`;
  }

  const titleXml = spec.title
    ? `<text x="20" y="28" fill="${textPrimary}" font-family="Plus Jakarta Sans, sans-serif" font-size="14" font-weight="700">${escapeXml(spec.title)}</text>`
    : '';

  if (spec.type === 'pie') {
    const total = points.reduce((sum, p) => sum + Math.max(0, p.value), 0) || 1;
    const cx = 165;
    const cy = 152;
    const r = 84;
    let startAngle = -Math.PI / 2;
    const slices: string[] = [];
    const legend: string[] = [];

    points.forEach((p, idx) => {
      const val = Math.max(0, p.value);
      const ratio = val / total;
      const angle = ratio * Math.PI * 2;
      const endAngle = startAngle + angle;
      const color = idx === 0 ? accent : PIE_PALETTE[idx % PIE_PALETTE.length];

      if (ratio >= 0.9999) {
        slices.push(`<circle cx="${cx}" cy="${cy}" r="${r}" fill="${color}" />`);
      } else if (val > 0) {
        const x1 = cx + r * Math.cos(startAngle);
        const y1 = cy + r * Math.sin(startAngle);
        const x2 = cx + r * Math.cos(endAngle);
        const y2 = cy + r * Math.sin(endAngle);
        const largeArc = angle > Math.PI ? 1 : 0;
        slices.push(
          `<path d="M ${cx} ${cy} L ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 ${largeArc} 1 ${x2.toFixed(2)} ${y2.toFixed(2)} Z" fill="${color}" stroke="${bg}" stroke-width="2" />`
        );
      }
      startAngle = endAngle;

      const ly = 72 + idx * 24;
      if (ly < height - 12) {
        const pct = Math.round(ratio * 100);
        legend.push(
          `<rect x="295" y="${ly - 10}" width="11" height="11" rx="2.5" fill="${color}" />
           <text x="314" y="${ly}" fill="${textPrimary}" font-family="Plus Jakarta Sans, sans-serif" font-size="12" font-weight="500">${escapeXml(p.label)}</text>
           <text x="536" y="${ly}" text-anchor="end" fill="${textMuted}" font-family="Plus Jakarta Sans, sans-serif" font-size="12">${val} (${pct}%)</text>`
        );
      }
    });

    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">
      <rect width="100%" height="100%" rx="8" fill="${bg}" />
      ${titleXml}
      ${slices.join('')}
      ${legend.join('')}
    </svg>`;
  }

  // Bar & Line chart shared axes
  const padLeft = 52;
  const padRight = 24;
  const padTop = 52;
  const padBottom = 42;
  const chartW = width - padLeft - padRight;
  const chartH = height - padTop - padBottom;
  const maxVal = Math.max(...points.map((p) => p.value), 1);
  const niceMax = Math.ceil((maxVal * 1.12) / 5) * 5 || maxVal;

  const gridLines: string[] = [];
  for (let step = 0; step <= 4; step += 1) {
    const ratio = step / 4;
    const y = padTop + chartH - ratio * chartH;
    const valLabel = Math.round(ratio * niceMax);
    gridLines.push(
      `<line x1="${padLeft}" y1="${y.toFixed(1)}" x2="${width - padRight}" y2="${y.toFixed(1)}" stroke="${gridColor}" stroke-width="1" />
       <text x="${padLeft - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" fill="${textMuted}" font-family="Plus Jakarta Sans, sans-serif" font-size="11">${valLabel}</text>`
    );
  }

  let seriesXml = '';
  const labelsXml: string[] = [];

  if (spec.type === 'bar') {
    const slotW = chartW / points.length;
    const barW = Math.min(48, Math.max(14, slotW * 0.56));
    const bars: string[] = [];
    points.forEach((p, idx) => {
      const h = Math.max(2, (Math.max(0, p.value) / niceMax) * chartH);
      const x = padLeft + idx * slotW + (slotW - barW) / 2;
      const y = padTop + chartH - h;
      bars.push(
        `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${h.toFixed(1)}" rx="4" fill="${accent}" />
         <text x="${(x + barW / 2).toFixed(1)}" y="${(y - 6).toFixed(1)}" text-anchor="middle" fill="${textPrimary}" font-family="Plus Jakarta Sans, sans-serif" font-size="11" font-weight="600">${p.value}</text>`
      );
      labelsXml.push(
        `<text x="${(x + barW / 2).toFixed(1)}" y="${height - 16}" text-anchor="middle" fill="${textMuted}" font-family="Plus Jakarta Sans, sans-serif" font-size="11">${escapeXml(p.label.slice(0, 12))}</text>`
      );
    });
    seriesXml = bars.join('');
  } else {
    // Line chart
    const stepX = points.length > 1 ? chartW / (points.length - 1) : 0;
    const coords = points.map((p, idx) => {
      const x = points.length === 1 ? padLeft + chartW / 2 : padLeft + idx * stepX;
      const y = padTop + chartH - (Math.max(0, p.value) / niceMax) * chartH;
      return { x, y, p };
    });

    const polyPoints = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
    const areaPath =
      coords.length > 1
        ? `M ${coords[0].x.toFixed(1)} ${(padTop + chartH).toFixed(1)} L ${coords
            .map((c) => `${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
            .join(' L ')} L ${coords[coords.length - 1].x.toFixed(1)} ${(padTop + chartH).toFixed(1)} Z`
        : '';

    const dots = coords
      .map(
        (c) =>
          `<circle cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="4.5" fill="${bg}" stroke="${accent}" stroke-width="2.5" />
           <text x="${c.x.toFixed(1)}" y="${(c.y - 10).toFixed(1)}" text-anchor="middle" fill="${textPrimary}" font-family="Plus Jakarta Sans, sans-serif" font-size="11" font-weight="600">${c.p.value}</text>`
      )
      .join('');

    coords.forEach((c) => {
      labelsXml.push(
        `<text x="${c.x.toFixed(1)}" y="${height - 16}" text-anchor="middle" fill="${textMuted}" font-family="Plus Jakarta Sans, sans-serif" font-size="11">${escapeXml(c.p.label.slice(0, 12))}</text>`
      );
    });

    seriesXml = `${
      areaPath ? `<path d="${areaPath}" fill="${accent}" fill-opacity="0.12" />` : ''
    }<polyline fill="none" stroke="${accent}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" points="${polyPoints}" />${dots}`;
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">
    <rect width="100%" height="100%" rx="8" fill="${bg}" />
    ${titleXml}
    ${gridLines.join('')}
    ${seriesXml}
    ${labelsXml.join('')}
  </svg>`;
}
