"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export interface NavItem {
  href: string;
  label: string;
  /** Other addresses that belong to this part of the app. */
  also?: ReadonlyArray<string>;
}

/** The menu stays while pages change, so it follows the address by itself. */
export function NavLinks({ items, label }: { items: ReadonlyArray<NavItem>; label: string }) {
  const path = usePathname();
  const isHere = ({ href, also = [] }: NavItem) => [href, ...also].some((start) => path === start || path.startsWith(`${start}/`));
  return (
    <nav aria-label={label} className="header-nav">
      <ul className="nav-list">
        {items.map((item) => (
          <li key={item.href}>
            <Link
              href={item.href}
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
