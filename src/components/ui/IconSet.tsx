import type { IconName } from "@/components/ui/Icon";

/** One set, drawn on a 24 pixel grid with one line weight. */
const LINES: Record<IconName, string> = {
  back: "M19 12H5.5M11.5 6l-6 6 6 6",
  print: "M7.5 8.5V4h9v4.5M7.5 16.5H6a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-1.5M7.5 13.5h9V20h-9Z",
  plus: "M12 6v12M6 12h12",
  calendar:
    "M7 5.5h10a2.5 2.5 0 0 1 2.5 2.5v8.5A2.5 2.5 0 0 1 17 19H7a2.5 2.5 0 0 1-2.5-2.5V8A2.5 2.5 0 0 1 7 5.5ZM4.5 10h15M8.5 4v3M15.5 4v3",
  send: "M20 4 4 10.3l6 3.7M20 4l-5.5 16-4.5-6M20 4 10 14",
  help: "M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17ZM9.7 9.6a2.4 2.4 0 1 1 3.5 2.1c-.8.4-1.2.9-1.2 1.8M12 16.7v.1",
  moon: "M19.5 14.2A8 8 0 0 1 9.8 4.5a8 8 0 1 0 9.7 9.7Z",
  sun: "M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM12 3.5V5M12 19v1.5M3.5 12H5M19 12h1.5M6 6l1 1M17 17l1 1M6 18l1-1M17 7l1-1",
  search: "M11 17.5a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13ZM15.8 15.8 20 20",
  bell: "M6.5 17v-6a5.5 5.5 0 0 1 11 0v6M4.5 17h15M10 20h4",
  mic: "M12 4a3 3 0 0 0-3 3v4a3 3 0 0 0 6 0V7a3 3 0 0 0-3-3ZM6 11a6 6 0 0 0 12 0M12 17v3",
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
