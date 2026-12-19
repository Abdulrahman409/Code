import { ScenarioFormPage } from "@/components/scenarios/scenario-form-page";

/** A new option for a property, or the starting point (?kind=KEEP). */
export default async function NewScenarioPage({
  params,
  searchParams,
}: PageProps<"/assets/[id]/scenarios/new">) {
  const { id } = await params;
  const { kind } = await searchParams;
  return <ScenarioFormPage assetId={id} kind={typeof kind === "string" ? kind : undefined} />;
}
