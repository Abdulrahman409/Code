import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Drawer } from "@/components/peek/drawer";
import { isPeekKind, PeekContent } from "@/components/peek/peek-content";

/** A click on a record in a list: its summary in the side drawer, over the list. */
export default async function PeekDrawer({ params }: PageProps<"/peek/[kind]/[id]">) {
  const { kind, id } = await params;
  if (!isPeekKind(kind)) notFound();
  const t = await getTranslations("peek");
  return (
    <Drawer label={t(`kinds.${kind}`)} closeLabel={t("close")}>
      <PeekContent kind={kind} id={id} />
    </Drawer>
  );
}
