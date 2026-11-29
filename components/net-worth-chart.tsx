import { chartCoordinates } from "@/lib/chart";
import { formatISODate } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import type { Snapshot } from "@/lib/networth";

export function NetWorthChart({ snapshots }: { snapshots: Snapshot[] }) {
  const chartRows = snapshots.slice(-180);
  const tableRows = [...snapshots].reverse().slice(0, 30);
  const coords = chartCoordinates(chartRows.map((row) => row.netWorthCents));
  const line = coords.map((point) => `${point.x},${point.y}`).join(" ");

  return (
    <section className="rounded-2xl border border-border bg-card p-4">
      <h2 className="text-lg font-semibold">Over time</h2>
      {snapshots.length === 0 ? (
        <p className="mt-2 text-base text-muted-foreground">
          A point is saved on each day you update a value.
        </p>
      ) : snapshots.length === 1 ? (
        <p className="mt-2 text-base text-muted-foreground">
          Saved {formatISODate(snapshots[0].takenOn)}. Update on another day to draw the line.
        </p>
      ) : (
        <svg
          viewBox="0 0 320 140"
          role="img"
          aria-label="Net worth over time"
          className="mt-3 h-40 w-full text-primary"
        >
          <polyline
            fill="none"
            stroke="currentColor"
            strokeWidth="3"
            strokeLinejoin="round"
            strokeLinecap="round"
            points={line}
          />
          {coords.map((point, index) => (
            <circle key={chartRows[index].takenOn} cx={point.x} cy={point.y} r="4" fill="currentColor" />
          ))}
        </svg>
      )}
      {tableRows.length > 0 ? (
        <table className="mt-3 w-full text-left text-sm">
          <caption className="sr-only">Net worth by day</caption>
          <thead className="text-muted-foreground">
            <tr>
              <th className="py-1 font-medium">Date</th>
              <th className="py-1 text-right font-medium">Net worth</th>
            </tr>
          </thead>
          <tbody>
            {tableRows.map((row) => (
              <tr key={row.takenOn} className="border-t border-border">
                <td className="py-2">{formatISODate(row.takenOn)}</td>
                <td className="py-2 text-right font-medium tabular-nums">
                  {formatMoney(row.netWorthCents)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
    </section>
  );
}
