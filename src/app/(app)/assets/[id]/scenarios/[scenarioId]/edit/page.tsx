import { ScenarioFormPage } from "@/components/scenarios/scenario-form-page";

/** Edit a saved option. */
export default async function EditScenarioPage({
  params,
}: PageProps<"/assets/[id]/scenarios/[scenarioId]/edit">) {
  const { id, scenarioId } = await params;
  return <ScenarioFormPage assetId={id} scenarioId={scenarioId} />;
}
