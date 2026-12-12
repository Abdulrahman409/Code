import { redirect } from "next/navigation";
import { NAV_ITEMS } from "@/components/nav-items";
import { requirePageUser } from "@/lib/authz/guard";
import { can } from "@/lib/authz/permissions";

/** Sends each user to the first page their role can open. */
export default async function Home() {
  const user = await requirePageUser();
  const first = NAV_ITEMS.find((item) => can(user.role, item.permission));
  redirect(first?.href ?? "/login");
}
