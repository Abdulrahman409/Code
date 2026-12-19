import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { cityName, isCity } from "@/lib/cities/list";

type Params = Record<string, string | string[] | undefined>;

/** The city asked for in the address, if it is on the list (item 13). */
export function cityParam(params: Params): string | null {
  const v = params.city;
  return typeof v === "string" && isCity(v) ? v : null;
}

/**
 * A city filter as a plain GET form, so the filtered page can be bookmarked.
 * Only cities the user's records are in are offered, and the form is left
 * out when there is only one, unless a city is already chosen.
 */
export async function CityFilter(props: { action: string; cities: string[]; city: string | null }) {
  const t = await getTranslations("register");
  const locale = await getLocale();
  const cities = [...new Set(props.cities)].sort((a, b) =>
    cityName(a, locale).localeCompare(cityName(b, locale), locale),
  );
  if (cities.length < 2 && !props.city) return null;
  return (
    <form
      method="get"
      action={props.action}
      className="card flex flex-wrap items-end gap-3 p-4 print:hidden"
      data-testid="city-filter"
    >
      <label className="flex min-w-40 flex-col gap-1 text-xs font-medium text-gray-600">
        {t("city")}
        <select
          name="city"
          defaultValue={props.city ?? ""}
          data-testid="filter-city"
          className="rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900"
        >
          <option value="">{t("allCities")}</option>
          {cities.map((c) => (
            <option key={c} value={c}>
              {cityName(c, locale)}
            </option>
          ))}
        </select>
      </label>
      <button type="submit" className="btn btn-primary" data-testid="filter-apply">
        {t("filter")}
      </button>
      {props.city && (
        <Link href={props.action} className="btn btn-secondary">
          {t("clearFilter")}
        </Link>
      )}
    </form>
  );
}
