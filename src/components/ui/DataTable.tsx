import type { ReactNode } from "react";
import styles from "@/components/ui/table.module.css";

export interface TableColumn<T> {
  key: string;
  header: string;
  numeric?: boolean;
  isRowHeader?: boolean;
  /** What the record is or how it is, in a word or two. On a narrow screen it stands right under the name. */
  state?: boolean;
  /** For dates: never broken over two lines. */
  nowrap?: boolean;
  /** Left out of the short record of a narrow screen. */
  wideOnly?: boolean;
  /** Its share of the page's 1240 pixels, so that the columns of all lists begin at the same edges. */
  width?: number;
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
}

export function DataTable<T>({
  id,
  caption,
  captionHidden = false,
  columns,
  rows,
  getRowKey,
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
                className={styles.th}
                style={col.width ? { width: `${(col.width / 12.4).toFixed(2)}%` } : undefined}
              >
                {col.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            return (
              <tr key={getRowKey(row)}>
                {columns.map((col) =>
                  col.isRowHeader ? (
                    <th key={col.key} scope="row" className={styles.rowHeader}>
                      {col.render(row)}
                    </th>
                  ) : (
                    <td
                      key={col.key}
                      data-label={col.header}
                      className={[
                        styles.td,
                        col.numeric ? styles.tdNumeric : "",
                        col.nowrap ? styles.tdNowrap : "",
                        col.state ? styles.state : "",
                        col.wideOnly ? styles.wideOnly : "",
                      ]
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
