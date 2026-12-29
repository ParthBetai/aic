import type { IconName } from "@/components/ui/Icon";

/** One set, drawn on a 24 pixel grid with one line weight. */
const LINES: Record<IconName, string> = {
  back: "M14.5 6l-6 6 6 6",
  forward: "M9.5 6l6 6-6 6",
  share:
    "M8.3 10.8l7.4-3.6M8.3 13.2l7.4 3.6M6 14.4a2.4 2.4 0 1 0 0-4.8 2.4 2.4 0 0 0 0 4.8ZM18 8.4a2.4 2.4 0 1 0 0-4.8 2.4 2.4 0 0 0 0 4.8ZM18 20.4a2.4 2.4 0 1 0 0-4.8 2.4 2.4 0 0 0 0 4.8Z",
  print: "M12 14.5V4M8.5 7.5 12 4l3.5 3.5M7.5 11H7a2 2 0 0 0-2 2v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5a2 2 0 0 0-2-2h-.5",
  star: "M12 4.2l2.4 4.9 5.4.8-3.9 3.8.9 5.4-4.8-2.6-4.8 2.6.9-5.4-3.9-3.8 5.4-.8Z",
  plus: "M12 6v12M6 12h12",
  device: "M8.5 3.5h7A1.5 1.5 0 0 1 17 5v14a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 7 19V5a1.5 1.5 0 0 1 1.5-1.5ZM11 17.5h2",
  data: "M18.5 6.8c0 1.6-2.9 2.8-6.5 2.8S5.5 8.4 5.5 6.8 8.4 4 12 4s6.5 1.2 6.5 2.8ZM5.5 6.8v10.4C5.5 18.8 8.4 20 12 20s6.5-1.2 6.5-2.8V6.8M5.5 12c0 1.6 2.900 2.8 6.5 2.8s6.5-1.2 6.5-2.8",
  calendar:
    "M7 5.5h10a2.5 2.5 0 0 1 2.5 2.5v8.5A2.5 2.5 0 0 1 17 19H7a2.5 2.5 0 0 1-2.5-2.5V8A2.5 2.5 0 0 1 7 5.5ZM4.5 10h15M8.5 4v3M15.5 4v3",
  send: "M20 4 4 10.3l6 3.7M20 4l-5.5 16-4.5-6M20 4 10 14",
  alert: "M12 4.5 20.5 19h-17ZM12 10v4M12 16.5v.1",
  moon: "M19.5 14.2A8 8 0 0 1 9.8 4.5a8 8 0 1 0 9.7 9.7Z",
  sun: "M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM12 3.5V5M12 19v1.5M3.5 12H5M19 12h1.5M6 6l1 1M17 17l1 1M6 18l1-1M17 7l1-1",
  search: "M11 17.5a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13ZM15.8 15.8 20 20",
  mail: "M6.5 5.5h11A2.5 2.5 0 0 1 20 8v8a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 16V8a2.5 2.5 0 0 1 2.5-2.5ZM4.6 7.5 12 13l7.4-5.5",
  bell: "M6.5 17v-6a5.5 5.5 0 0 1 11 0v6M4.5 17h15M10 20h4",
  done: "M3 12.5l4 4 8.5-9M12 15.5l1 1 8.5-9",
  more: "M6 12h.01M12 12h.01M18 12h.01",
  edit: "M5 19l1-4L16 5l3 3L9 18Z",
  people: "M9 11.5a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM3.5 19c0-3 2.5-5 5.5-5s5.5 2 5.5 5M15.5 5.8a3 3 0 0 1 0 5.4M17 14.3c2.1.7 3.5 2.4 3.5 4.7",
};

/** Every icon once, out of sight. Written into the page, so that the scripts need not carry the drawings. */
export function IconSet() {
  return (
    <svg width="0" height="0" className="icon-set" aria-hidden="true">
      {Object.entries(LINES).map(([name, line]) => (
        <symbol key={name} id={`icon-${name}`} viewBox="0 0 24 24">
          <path d={line} />
        </symbol>
      ))}
    </svg>
  );
}
