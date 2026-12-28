import type { ReactNode } from "react";

export function ResponsiveTable({ label, columns, rows }: {
  label: string;
  columns: { label: string; fullWidthOnPhone?: boolean }[];
  rows: { id: string; cells: ReactNode[] }[];
}) {
  return <div className="responsive-table">
    <table aria-label={label} role="table">
      <thead role="rowgroup">
        <tr role="row">
          {columns.map((column) => <th key={column.label} scope="col" role="columnheader">{column.label}</th>)}
        </tr>
      </thead>
      <tbody role="rowgroup">
        {rows.map((row) => <tr key={row.id} role="row">
          {columns.map((column, index) => index === 0
            ? <th key={column.label} scope="row" role="rowheader">{row.cells[index]}</th>
            : <td key={column.label} role="cell" data-full-width={column.fullWidthOnPhone || undefined}>
              <span className="responsive-table-mobile-label" aria-hidden="true">{column.label}</span>
              <div className="min-w-0">{row.cells[index]}</div>
            </td>)}
        </tr>)}
      </tbody>
    </table>
  </div>;
}
