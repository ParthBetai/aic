"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export interface NavItem {
  href: string;
  label: string;
  /** What is there, in a line, for the walkthrough. */
  about?: string;
  /** Only in the menu of a phone. A wide screen has another way there. */
  phoneOnly?: boolean;
  /** Other addresses that belong to this part of the app. */
  also?: ReadonlyArray<string>;
}

/** The menu stays while pages change, so it follows the address by itself. */
export function NavLinks({ items, label, guide }: { items: ReadonlyArray<NavItem>; label: string; guide: string }) {
  const path = usePathname();
  const isHere = ({ href, also = [] }: NavItem) => [href, ...also].some((start) => path === start || path.startsWith(`${start}/`));
  return (
    <nav id="main-menu" aria-label={label} className="header-nav" data-guide={guide}>
      <ul className="nav-list">
        {items.map((item) => (
          <li key={item.href} className={item.phoneOnly ? "nav-phone" : undefined}>
            <Link
              href={item.href}
              data-about={item.about}
              aria-current={isHere(item) ? "page" : undefined}
              className={["nav-link", isHere(item) ? "nav-link-on" : ""].filter(Boolean).join(" ")}
            >
              {item.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
