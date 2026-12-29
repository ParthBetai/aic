import type { ReactNode } from "react";
import styles from "@/components/ui/table.module.css";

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
}

export function DataTable<T>({
  id,
  caption,
  captionHidden = false,
  columns,
  rows,
  getRowKey,
  isRowAttention,
}: DataTableProps<T>) {
  const captionId = `${id}-caption`;
  return (
    <div tabIndex={0} role="group" aria-labelledby={captionId} className={styles.wrapper}>
      <table className={styles.table}>
        <caption id={captionId} className={captionHidden ? "visually-hidden" : styles.caption}>
          {caption}
        </caption>
        <thead>
          <tr>
            {columns.map((col) => (
              <th
                key={col.key}
                scope="col"
                className={[styles.th, col.numeric ? styles.thNumeric : ""]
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
              <tr key={getRowKey(row)} className={attention ? styles.attention : undefined}>
                {columns.map((col) =>
                  col.isRowHeader ? (
                    <th key={col.key} scope="row" className={styles.rowHeader}>
                      {col.render(row)}
                    </th>
                  ) : (
                    <td
                      key={col.key}
                      data-label={col.header}
                      className={[styles.td, col.numeric ? styles.tdNumeric : "", col.nowrap ? styles.tdNowrap : ""]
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
