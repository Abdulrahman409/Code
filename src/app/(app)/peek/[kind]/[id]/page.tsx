import { notFound } from "next/navigation";
import { isPeekKind, PeekContent } from "@/components/peek/peek-content";

/**
 * A record summary as a page of its own: what a drawer address shows when it
 * is opened directly, refreshed or shared. A click in a list shows the same
 * summary in the side drawer instead (@drawer/(.)peek).
 */
export default async function PeekPage({ params }: PageProps<"/peek/[kind]/[id]">) {
  const { kind, id } = await params;
  if (!isPeekKind(kind)) notFound();
  return (
    <section data-testid="page-peek" className="card panel max-w-[520px]">
      <PeekContent kind={kind} id={id} />
    </section>
  );
}
