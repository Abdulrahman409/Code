"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { Icon } from "@/components/icons";
import type { NavItem } from "@/components/nav-items";

/**
 * The page frame: a side menu at the start edge (right in Arabic, left in
 * English) on wide screens. On a phone the menu folds behind a menu button
 * and slides in over the page. Only the entries the server allowed for the
 * user's role are passed in.
 */
const noSubscribe = () => () => {};

export function AppShell({
  groups,
  footer,
  children,
}: {
  groups: { key: string; items: NavItem[] }[];
  footer: ReactNode;
  children: ReactNode;
}) {
  const t = useTranslations();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  // The menu button stays disabled until the page's scripts are running, so a
  // tap on a slow phone is never lost.
  const ready = useSyncExternalStore(
    noSubscribe,
    () => true,
    () => false,
  );

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const isActive = (href: string) => pathname === href || pathname.startsWith(`${href}/`);

  return (
    <div className="min-h-screen lg:flex print:block">
      <header className="sticky top-0 z-30 flex print:hidden items-center justify-between bg-brand px-4 py-3 text-white lg:hidden">
        <Link href="/" className="font-semibold">
          {t("app.shortName")}
        </Link>
        <button
          type="button"
          onClick={() => setOpen(true)}
          disabled={!ready}
          aria-label={t("nav.openMenu")}
          aria-expanded={open}
          data-testid="menu-open"
          className="rounded p-1 hover:bg-white/10 disabled:opacity-60"
        >
          <Icon name="menu" className="size-6" />
        </button>
      </header>

      {open && (
        <div
          className="fixed inset-0 z-40 bg-black/40 lg:hidden print:hidden"
          onClick={() => setOpen(false)}
          aria-hidden="true"
        />
      )}

      <aside
        className={`print:hidden fixed inset-y-0 start-0 z-50 flex w-64 flex-col bg-brand text-white transition-transform lg:sticky lg:top-0 lg:h-screen ${
          open ? "" : "max-lg:ltr:-translate-x-full max-lg:rtl:translate-x-full"
        }`}
      >
        <div className="flex items-center justify-between px-5 py-4">
          <Link href="/" className="text-lg font-semibold">
            {t("app.shortName")}
          </Link>
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label={t("nav.closeMenu")}
            className="rounded p-1 hover:bg-white/10 lg:hidden"
          >
            <Icon name="close" />
          </button>
        </div>

        <nav data-testid="main-nav" className="flex-1 overflow-y-auto px-3 pb-4">
          {groups.map((group) => (
            <div key={group.key} className="mt-4 first:mt-0">
              <p className="px-3 pb-1 text-xs font-semibold text-white/60">
                {t(`nav.groups.${group.key}`)}
              </p>
              <ul className="flex flex-col gap-0.5">
                {group.items.map((item) => {
                  const active = isActive(item.href);
                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        data-testid={`nav-${item.key}`}
                        aria-current={active ? "page" : undefined}
                        onClick={() => setOpen(false)}
                        className={`flex items-center gap-3 rounded-md px-3 py-2 text-sm ${
                          active
                            ? "bg-white font-semibold text-brand"
                            : "text-white/90 hover:bg-white/10"
                        }`}
                      >
                        <Icon name={item.icon} />
                        {t(`nav.${item.key}`)}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>

        <div className="border-t border-white/15 px-5 py-4 text-sm">{footer}</div>
      </aside>

      <main className="mx-auto w-full max-w-6xl flex-1 p-4 sm:p-6 lg:p-8 print:max-w-none print:p-0">
        {children}
      </main>
    </div>
  );
}
