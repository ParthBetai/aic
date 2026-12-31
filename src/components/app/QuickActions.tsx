import Link from "next/link";
import { Icon } from "@/components/ui/Icon";
import type { NavItem } from "@/components/ui/NavLinks";
import { STAFF } from "@/features/auth/guard";
import type { UserRole } from "@/features/auth/types";
import type { Dictionary } from "@/i18n/en";

type QuickItem = NavItem & Required<Pick<NavItem, "icon">>;

/** The few things to do from anywhere. A phone has them in its menu. */
export function quickItems(role: UserRole, { today, frame, sessions, guide: { items } }: Dictionary): QuickItem[] {
  const isStaff = STAFF.includes(role);
  const waiting: QuickItem = {
    icon: "bell",
    href: isStaff ? "/today" : "/home",
    label: today.decisions,
    about: items.waiting,
    phoneOnly: true,
    isWaiting: true,
  };
  if (role === "founder") return [waiting, { icon: "plus", href: "/help", label: frame.newRequest, about: items.help, phoneOnly: true }];
  if (role === "mentor")
    return [waiting, { icon: "calendar", href: "/my-time#add-heading", label: frame.newTime, about: items.newTime, phoneOnly: true }];
  return [
    waiting,
    { icon: "plus", href: "/sessions/new", label: sessions.schedule, about: items.newSession, phoneOnly: true },
    ...(role === "admin"
      ? [{ icon: "send" as const, href: "/people#invite-heading", label: frame.invite, about: items.invite, phoneOnly: true }]
      : []),
  ];
}

export interface QuickActionsProps {
  role: UserRole;
  dict: Dictionary;
  waiting: number;
  /** The address of this page, where one of the actions leads to it. That one is left out. */
  here?: string | undefined;
}

export function QuickActions({ role, dict, waiting, here }: QuickActionsProps) {
  return (
    <nav aria-label={dict.frame.sideBar} data-guide={dict.guide.sideBar} className="quick-nav">
      <ul className="quick">
        {quickItems(role, dict)
          .filter((item) => item.href !== here)
          .map((item) => (
            <li key={item.href} className={item.isWaiting ? "waiting" : undefined}>
              <Link href={item.href} className="do">
                <Icon name={item.icon} />
                <span data-about={item.about}>{item.label}</span>
                {item.isWaiting && waiting > 0 ? <span className="count">{waiting}</span> : null}
              </Link>
            </li>
          ))}
      </ul>
    </nav>
  );
}
