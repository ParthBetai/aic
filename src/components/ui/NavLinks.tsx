"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "@/components/ui/Icon";
import { useWaiting } from "@/lib/waiting";

export interface NavItem {
  href: string;
  label: string;
  /** What is there, in a line, for the walkthrough. */
  about?: string;
  /** Only in the menu of a phone. A wide screen has another way there. */
  phoneOnly?: boolean;
  /** Other addresses that belong to this part of the app. */
  also?: ReadonlyArray<string>;
  /** Something to do, and not a page of the menu. */
  icon?: IconName;
  /** Has the number of things that wait beside it. */
  isWaiting?: boolean;
}

/** The menu stays while pages change, so it follows the address by itself. */
export function NavLinks({ items, label, guide }: { items: ReadonlyArray<NavItem>; label: string; guide: string }) {
  const path = usePathname();
  const n = useWaiting();
  const isHere = ({ href, also = [], icon }: NavItem) => !icon && [href, ...also].some((start) => path === start || path.startsWith(`${start}/`));
  return (
    <nav id="main-menu" aria-label={label} className="header-nav" data-guide={guide}>
      <ul className="nav-list">
        {items.map((item) => (
          <li key={item.label} className={item.phoneOnly ? "nav-phone" : undefined}>
            <Link
              href={item.href}
              aria-current={isHere(item) ? "page" : undefined}
              className={item.icon ? "do" : isHere(item) ? "nav-link nav-link-on" : "nav-link"}
            >
              {item.icon ? <Icon name={item.icon} /> : null}
              <span data-about={item.about}>{item.label}</span>
              {item.isWaiting && n > 0 ? <span className="count">{n}</span> : null}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
