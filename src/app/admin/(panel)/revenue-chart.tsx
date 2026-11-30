import { money } from '@/lib/format';

// Small dependency-free bar chart. Each bar has a tooltip (<title>), and
// the same numbers are available as a table for screen readers.
export function RevenueChart({ data }: { data: { day: string; revenue: number }[] }) {
  if (data.length === 0) return <p className="mt-4 text-sm text-stone-500">No data.</p>;
  const W = 720;
  const H = 200;
  const pad = { l: 56, r: 8, t: 10, b: 24 };
  const max = Math.max(...data.map((d) => d.revenue), 1);
  const niceMax = (() => {
    const mvr = max / 100;
    const mag = 10 ** Math.floor(Math.log10(mvr || 1));
    return Math.ceil(mvr / mag) * mag * 100;
  })();
  const bw = (W - pad.l - pad.r) / data.length;
  const y = (v: number) => pad.t + (H - pad.t - pad.b) * (1 - v / niceMax);
  const ticks = [0, 0.5, 1].map((f) => niceMax * f);
  const labelEvery = Math.ceil(data.length / 8);

  return (
    <div className="mt-4">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Revenue by day">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke="#e7e5e4" />
            <text x={pad.l - 6} y={y(t) + 4} textAnchor="end" fontSize="11" fill="#78716c">
              {(t / 100).toLocaleString('en-US', { maximumFractionDigits: 0 })}
            </text>
          </g>
        ))}
        {data.map((d, i) => {
          const h = H - pad.b - y(d.revenue);
          return (
            <g key={d.day}>
              <rect x={pad.l + i * bw + bw * 0.15} y={y(d.revenue)} width={Math.max(bw * 0.7, 1)} height={Math.max(h, d.revenue > 0 ? 1 : 0)} rx="2" fill="#0f766e">
                <title>
                  {d.day}: {money(d.revenue)}
                </title>
              </rect>
              {i % labelEvery === 0 && (
                <text x={pad.l + i * bw + bw / 2} y={H - 6} textAnchor="middle" fontSize="11" fill="#78716c">
                  {d.day.slice(5)}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      <table className="sr-only">
        <caption>Revenue by day</caption>
        <tbody>
          {data.map((d) => (
            <tr key={d.day}>
              <th scope="row">{d.day}</th>
              <td>{money(d.revenue)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
