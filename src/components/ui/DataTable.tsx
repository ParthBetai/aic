import type { ReactNode } from "react";
import styles from "@/components/ui/ui.module.css";

export interface TableColumn<T> {
  key: string;
  header: string;
  numeric?: boolean;
  isRowHeader?: boolean;
  /** For dates: never broken over two lines. */
  nowrap?: boolean;
  render: (row: T) => ReactNode;
}

export interface DataTableProps<T> {
  id: string;
  caption: string;
  /** When the heading above already says it. A screen reader still reads it. */
  captionHidden?: boolean;
  columns: ReadonlyArray<TableColumn<T>>;
  rows: ReadonlyArray<T>;
  getRowKey: (row: T) => string;
  isRowAttention?: (row: T) => boolean;
  /** A button before each row, such as a star. */
  lead?: (row: T) => ReactNode;
}

export function DataTable<T>({
  id,
  caption,
  captionHidden = false,
  columns,
  rows,
  getRowKey,
  isRowAttention,
  lead,
}: DataTableProps<T>) {
  const captionId = `${id}-caption`;
  return (
    <div tabIndex={0} role="group" aria-labelledby={captionId} className={styles.tableWrapper}>
      <table className={styles.table}>
        <caption id={captionId} className={captionHidden ? "visually-hidden" : styles.tableCaption}>
          {caption}
        </caption>
        <thead>
          <tr>
            {lead ? <td className={styles.tableLead} /> : null}
            {columns.map((col) => (
              <th
                key={col.key}
                scope="col"
                className={[styles.tableTh, col.numeric ? styles.tableThNumeric : ""]
                  .filter(Boolean)
                  .join(" ")}
              >
                {col.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const attention = isRowAttention ? isRowAttention(row) : false;
            return (
              <tr key={getRowKey(row)} className={attention ? styles.tableRowAttention : undefined}>
                {lead ? <td className={styles.tableLead}>{lead(row)}</td> : null}
                {columns.map((col) =>
                  col.isRowHeader ? (
                    <th key={col.key} scope="row" className={styles.tableRowHeader}>
                      {col.render(row)}
                    </th>
                  ) : (
                    <td
                      key={col.key}
                      data-label={col.header}
                      className={[styles.tableTd, col.numeric ? styles.tableTdNumeric : "", col.nowrap ? styles.tableTdNowrap : ""]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      {col.render(row)}
                    </td>
                  )
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
