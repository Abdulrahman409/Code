import Link from "next/link";
import type { FilterOption, TrendFilters } from "@/lib/snapshots/queries";

/**
 * The trends filters as a plain form that reloads the page with the choices
 * in the address, so a filtered view can be bookmarked or sent. A filter
 * with fewer than two choices is left out (an owner sees no owner filter).
 */
export function TrendFilterBar(props: {
  filters: TrendFilters;
  options: {
    cities: FilterOption[];
    districts: FilterOption[];
    owners: FilterOption[];
    types: FilterOption[];
    agents: FilterOption[];
  };
  labels: Record<
    "filters" | "city" | "district" | "owner" | "type" | "agent" | "all" | "apply" | "clear",
    string
  >;
}) {
  const fields = [
    {
      name: "city",
      label: props.labels.city,
      options: props.options.cities,
      value: props.filters.city,
    },
    {
      name: "district",
      label: props.labels.district,
      options: props.options.districts,
      value: props.filters.district,
    },
    {
      name: "owner",
      label: props.labels.owner,
      options: props.options.owners,
      value: props.filters.ownerId,
    },
    {
      name: "type",
      label: props.labels.type,
      options: props.options.types,
      value: props.filters.type,
    },
    {
      name: "agent",
      label: props.labels.agent,
      options: props.options.agents,
      value: props.filters.agentId,
    },
  ].filter((f) => f.options.length > 1 || f.value);
  if (!fields.length) return null;
  const active = Object.values(props.filters).some(Boolean);

  return (
    <form
      method="get"
      action="/trends"
      className="card flex flex-wrap items-end gap-3 p-4"
      aria-label={props.labels.filters}
      data-testid="trends-filters"
    >
      {fields.map((f) => (
        <label
          key={f.name}
          className="flex min-w-40 flex-col gap-1 text-xs font-medium text-gray-600"
        >
          {f.label}
          <select
            name={f.name}
            defaultValue={f.value ?? ""}
            className="rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900"
            data-testid={`filter-${f.name}`}
          >
            <option value="">{props.labels.all}</option>
            {f.options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
      ))}
      <button type="submit" className="btn btn-primary" data-testid="filter-apply">
        {props.labels.apply}
      </button>
      {active && (
        <Link href="/trends" className="btn btn-secondary">
          {props.labels.clear}
        </Link>
      )}
    </form>
  );
}
