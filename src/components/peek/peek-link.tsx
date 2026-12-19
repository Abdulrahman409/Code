"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ComponentProps, MouseEvent } from "react";

export type PeekKind = "asset" | "lease" | "expense" | "request";

/**
 * A link to a record that opens its summary in the side drawer on a plain
 * click. Ctrl, Cmd, Shift or the middle button still open the full page
 * (its href), in a new tab or window as usual.
 */
export function PeekLink({
  kind,
  id,
  onClick,
  ...props
}: ComponentProps<typeof Link> & { kind: PeekKind; id: string }) {
  const router = useRouter();
  return (
    <Link
      {...props}
      data-peek={kind}
      onClick={(e: MouseEvent<HTMLAnchorElement>) => {
        onClick?.(e);
        if (e.defaultPrevented || e.button !== 0) return;
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        router.push(`/peek/${kind}/${id}`, { scroll: false });
      }}
    />
  );
}
