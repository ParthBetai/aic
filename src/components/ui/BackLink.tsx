import Link from "next/link";
import { Icon } from "@/components/ui/Icon";

/** Above the name of a page that belongs to a list: the way back to it. */
export function BackLink({ href, children }: { href: string; children: string }) {
  return (
    <div className="back-row">
      <Link href={href} className="back-link">
        <Icon name="back" />
        {children}
      </Link>
    </div>
  );
}
