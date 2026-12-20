"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { Icon } from "@/components/icons";
import type { NavItem } from "@/components/nav-items";
import type { Brand } from "@/lib/branding";

/**
 * The page frame: a side menu at the start edge (right in Arabic, left in
 * English) on wide screens. On a phone the menu folds behind a menu button
 * and slides in over the page. Only the entries the server allowed for the
 * user's role are passed in.
 */
const noSubscribe = () => () => {};

export function AppShell({
  groups,
  brand,
  footer,
  children,
}: {
  groups: { key: string; items: NavItem[] }[];
  /** The company's name and logo, shown at the top of the menu and on printouts. */
  brand: Brand;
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

  const matches = (href: string) => pathname === href || pathname.startsWith(`${href}/`);
  // The most specific entry wins: on /settings/setup only "Setup" is lit, not "Settings".
  const current = groups
    .flatMap((g) => g.items.map((i) => i.href))
    .filter(matches)
    .sort((a, b) => b.length - a.length)[0];
  const isActive = (href: string) => href === current;

  // The highlight behind the current page slides to the new entry when the
  // page changes. Until the scripts run, the entry itself carries the
  // highlight, so the menu is right from the first paint.
  const listRef = useRef<HTMLDivElement>(null);
  const markerRef = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const list = listRef.current;
    const marker = markerRef.current;
    if (!list || !marker) return;
    const place = (instant: boolean) => {
      const current = list.querySelector<HTMLElement>('a[aria-current="page"]');
      if (!current) {
        marker.style.opacity = "0";
        return;
      }
      if (instant) marker.style.transition = "none";
      marker.style.transform = `translateY(${current.offsetTop}px)`;
      marker.style.height = `${current.offsetHeight}px`;
      marker.style.opacity = "1";
      if (instant) {
        void marker.offsetHeight;
        marker.style.transition = "";
      }
    };
    place(list.dataset.marker !== "on");
    list.dataset.marker = "on";
    const resized = new ResizeObserver(() => place(true));
    resized.observe(list);
    return () => resized.disconnect();
  }, [pathname]);

  return (
    <div className="min-h-screen lg:flex print:block">
      <header className="sticky top-0 z-30 flex print:hidden items-center justify-between bg-brand px-4 py-3 text-white lg:hidden">
        <Link href="/" className="truncate font-semibold">
          {brand.name || t("app.shortName")}
        </Link>
        <button
          type="button"
          onClick={() => setOpen(true)}
          disabled={!ready}
          aria-label={t("nav.openMenu")}
          aria-expanded={open}
          data-testid="menu-open"
          className="grid size-11 place-items-center rounded-md transition-colors hover:bg-white/10 disabled:opacity-60"
        >
          <Icon name="menu" className="size-6" />
        </button>
      </header>

      {open && (
        <div
          className="fixed inset-0 z-40 bg-brand-900/50 lg:hidden print:hidden"
          onClick={() => setOpen(false)}
          aria-hidden="true"
        />
      )}

      <aside
        className={`print:hidden fixed inset-y-0 start-0 z-50 flex w-62 flex-col bg-brand text-white transition-transform duration-200 ease-out lg:sticky lg:top-0 lg:h-screen ${
          open ? "" : "max-lg:ltr:-translate-x-full max-lg:rtl:translate-x-full"
        }`}
      >
        <div className="flex items-center justify-between px-4 py-4">
          <Link
            href="/"
            data-testid="brand"
            className="flex min-w-0 items-center gap-2.5 rounded-md text-base font-semibold"
          >
            {brand.logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element -- served by our own protected route
              <img
                src={brand.logoUrl}
                alt=""
                data-testid="brand-logo"
                className="size-9 shrink-0 rounded-md bg-white object-contain p-1"
              />
            ) : (
              <span
                className="grid size-9 shrink-0 place-items-center rounded-md bg-white text-brand"
                aria-hidden
              >
                <Icon name="building" className="size-5" />
              </span>
            )}
            <span className="min-w-0">
              <span data-testid="brand-name" className="block truncate">
                {brand.name || t("app.shortName")}
              </span>
              {brand.name && (
                <span className="block truncate text-xs font-normal text-brand-200">
                  {t("app.shortName")}
                </span>
              )}
            </span>
          </Link>
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label={t("nav.closeMenu")}
            className="rounded p-1 transition-colors hover:bg-white/10 lg:hidden"
          >
            <Icon name="close" />
          </button>
        </div>

        <nav data-testid="main-nav" className="flex-1 overflow-y-auto px-3 pb-4">
          <div ref={listRef} className="group/menu relative">
            <span
              ref={markerRef}
              aria-hidden
              className="pointer-events-none absolute inset-x-0 top-0 rounded-md bg-white/12 opacity-0 transition-[transform,height,opacity] duration-300 ease-out before:absolute before:inset-y-1.5 before:start-0 before:w-[3px] before:rounded-full before:bg-brand-200"
            />
            {groups.map((group) => (
              <div
                key={group.key}
                className="mt-3 border-t border-white/10 pt-3 first:mt-0 first:border-t-0 first:pt-0"
              >
                <p className="px-3 pb-1.5 text-xs font-medium text-brand-200">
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
                          className={`relative flex items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors duration-150 [&_svg]:transition-opacity ${
                            active
                              ? "bg-white/12 font-semibold text-white before:absolute before:inset-y-1.5 before:start-0 before:w-[3px] before:rounded-full before:bg-brand-200 group-data-[marker=on]/menu:bg-transparent group-data-[marker=on]/menu:before:hidden"
                              : "text-brand-100 hover:bg-white/8 hover:text-white [&_svg]:opacity-75 hover:[&_svg]:opacity-100"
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
          </div>
        </nav>

        <div className="border-t border-white/10 px-4 py-4 text-sm">
          {footer}
          <p
            data-testid="platform-mark"
            className="mt-3 flex items-center gap-1.5 text-xs text-white/45"
          >
            <Icon name="building" className="size-3.5" />
            {t("app.name")}
          </p>
        </div>
      </aside>

      <main className="mx-auto w-full min-w-0 max-w-6xl flex-1 p-4 sm:p-6 lg:p-8 print:max-w-none print:p-0">
        {brand.name && (
          <div
            data-testid="print-brand"
            className="mb-4 hidden items-center gap-3 border-b border-gray-300 pb-3 print:flex"
          >
            {brand.logoUrl && (
              // eslint-disable-next-line @next/next/no-img-element -- served by our own protected route
              <img src={brand.logoUrl} alt="" className="h-10 w-auto max-w-40 object-contain" />
            )}
            <span className="text-base font-semibold text-gray-900">{brand.name}</span>
          </div>
        )}
        {children}
      </main>
    </div>
  );
}
