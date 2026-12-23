import type { ReactNode } from "react";
import styles from "@/components/ui/ui.module.css";

export interface TableColumn<T> {
  key: string;
  header: string;
  numeric?: boolean;
  isRowHeader?: boolean;
  render: (row: T) => ReactNode;
}

export interface DataTableProps<T> {
  id: string;
  caption: string;
  columns: ReadonlyArray<TableColumn<T>>;
  rows: ReadonlyArray<T>;
  getRowKey: (row: T) => string;
  isRowAttention?: (row: T) => boolean;
}

export function DataTable<T>({
  id,
  caption,
  columns,
  rows,
  getRowKey,
  isRowAttention,
}: DataTableProps<T>) {
  const captionId = `${id}-caption`;
  return (
    <div tabIndex={0} role="region" aria-labelledby={captionId} className={styles.tableWrapper}>
      <table className={styles.table}>
        <caption id={captionId} className={styles.tableCaption}>
          {caption}
        </caption>
        <thead className={styles.tableHead}>
          <tr>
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
                {columns.map((col) =>
                  col.isRowHeader ? (
                    <th key={col.key} scope="row" className={styles.tableRowHeader}>
                      {col.render(row)}
                    </th>
                  ) : (
                    <td
                      key={col.key}
                      data-label={col.header}
                      className={[styles.tableTd, col.numeric ? styles.tableTdNumeric : ""]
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
