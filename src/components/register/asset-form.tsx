"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { useActionState, useState } from "react";
import { createAssetAction, updateAssetAction } from "@/app/actions/register";
import { ASSET_TYPES, TECHNICAL_CONDITIONS, type AssetTypeName } from "@/lib/register/constants";
import {
  CityField,
  Fieldset,
  FormError,
  NumberField,
  SelectField,
  useReplyKey,
  TextField,
  valueOf,
  type FormState,
} from "@/components/form";

type Choice = { id: string; name: string };
type AssetType = AssetTypeName;

/**
 * One form for creating and editing an asset. The fields shown depend on the
 * asset type (FR-02): land shows deed, urban boundary and priority category
 * and has no unit fields; warehouses and buildings show their own fields.
 * Only the chosen type's fields are sent, and the server checks them again.
 */
export function AssetForm(props: {
  mode: "create" | "edit";
  initial: Record<string, string>;
  choices: {
    owners: Choice[];
    agents: Choice[];
    reviewers: Choice[];
    categories: Record<string, number[]>;
  };
  canAssign: boolean;
  cancelHref: string;
}) {
  const t = useTranslations("assetForm");
  const tAssets = useTranslations("assets");
  const action = props.mode === "create" ? createAssetAction : updateAssetAction;
  const [state, formAction, pending] = useActionState(action, null);
  const s = state as FormState;
  const [type, setType] = useState<AssetType | "">((props.initial.type as AssetType) ?? "");
  const [city, setCity] = useState(props.initial.city ?? "");
  const categories = props.choices.categories[city] ?? [];
  const v = (name: string) => valueOf(s, props.initial, name);
  const formKey = useReplyKey(s, (next) => {
    if (next?.values?.type !== undefined) setType(next.values.type as AssetType | "");
    if (next?.values?.city !== undefined) setCity(next.values.city);
  });
  const e = (name: string) => s?.fieldErrors?.[name];
  const yesNo = [
    { value: "yes", label: t("yes") },
    { value: "no", label: t("no") },
  ];

  return (
    <form
      key={formKey}
      action={formAction}
      data-testid="asset-form"
      className="flex flex-col gap-4"
    >
      <FormError state={s} />
      {props.mode === "edit" && <input type="hidden" name="assetId" value={props.initial.id} />}

      <Fieldset legend={t("type")}>
        {props.mode === "create" ? (
          <SelectField
            name="type"
            label={t("type")}
            required
            placeholder={t("chooseType")}
            value={type}
            onChange={(value) => setType(value as AssetType)}
            options={ASSET_TYPES.map((k) => ({
              value: k,
              label: k === "REST_HOUSE" ? tAssets("restHouseOption") : tAssets(`types.${k}`),
            }))}
            error={e("type")}
          />
        ) : (
          <div className="flex flex-col gap-1">
            <input type="hidden" name="type" value={type} />
            <span>{t("type")}</span>
            <span className="font-semibold">{type && tAssets(`types.${type}`)}</span>
            <span className="text-xs text-gray-600">{t("typeLocked")}</span>
          </div>
        )}
        {props.mode === "create" && (
          <SelectField
            name="ownerId"
            label={t("owner")}
            required
            placeholder={t("chooseOwner")}
            defaultValue={v("ownerId")}
            options={props.choices.owners.map((o) => ({ value: o.id, label: o.name }))}
            error={e("ownerId")}
          />
        )}
      </Fieldset>

      <Fieldset legend={t("code")} testId="fields-common">
        <TextField
          name="code"
          label={t("code")}
          required
          defaultValue={v("code")}
          error={e("code")}
          dir="ltr"
        />
        <TextField
          name="name"
          label={t("name")}
          hint={t("nameHint")}
          defaultValue={v("name")}
          error={e("name")}
        />
        <TextField
          name="deedNumber"
          label={t("deedNumber")}
          defaultValue={v("deedNumber")}
          error={e("deedNumber")}
          dir="ltr"
        />
        <CityField
          label={t("city")}
          placeholder={t("chooseCity")}
          required
          value={city}
          onChange={setCity}
          error={e("city")}
        />
        <TextField
          name="district"
          label={t("district")}
          defaultValue={v("district")}
          error={e("district")}
        />
        <NumberField
          name="areaSqm"
          label={t("areaSqm")}
          decimal
          defaultValue={v("areaSqm")}
          error={e("areaSqm")}
        />
        <NumberField
          name="purchasePrice"
          label={t("purchasePrice")}
          decimal
          defaultValue={v("purchasePrice")}
          error={e("purchasePrice")}
          hint={t("purchasePriceHint")}
        />
        <NumberField
          name="latitude"
          label={t("latitude")}
          decimal
          defaultValue={v("latitude")}
          error={e("latitude")}
          hint={t("coordinatesHint")}
        />
        <NumberField
          name="longitude"
          label={t("longitude")}
          decimal
          defaultValue={v("longitude")}
          error={e("longitude")}
        />
        <SelectField
          name="technicalCondition"
          label={t("technicalCondition")}
          placeholder={t("unknown")}
          options={TECHNICAL_CONDITIONS.map((c) => ({
            value: c,
            label: t(`technicalConditions.${c}`),
          }))}
          defaultValue={v("technicalCondition")}
          error={e("technicalCondition")}
        />
        <SelectField
          name="underDispute"
          label={t("underDispute")}
          placeholder={t("unknown")}
          options={yesNo}
          defaultValue={v("underDispute")}
          error={e("underDispute")}
        />
        <TextField
          name="disputeNote"
          label={t("disputeNote")}
          defaultValue={v("disputeNote")}
          error={e("disputeNote")}
        />
      </Fieldset>

      {type === "LAND" && (
        <Fieldset legend={tAssets("types.LAND")} testId="fields-land">
          <TextField name="use" label={t("land.use")} defaultValue={v("use")} error={e("use")} />
          <SelectField
            name="insideUrbanBoundary"
            label={t("land.insideUrbanBoundary")}
            placeholder={t("unknown")}
            options={yesNo}
            defaultValue={v("insideUrbanBoundary")}
            error={e("insideUrbanBoundary")}
          />
          {categories.length > 0 ? (
            <SelectField
              name="priorityCategory"
              label={t("land.priorityCategory")}
              placeholder={t("unknown")}
              options={categories.map((c) => ({ value: String(c), label: String(c) }))}
              defaultValue={v("priorityCategory")}
              error={e("priorityCategory")}
            />
          ) : (
            <div className="flex flex-col gap-1.5" data-testid="no-categories">
              <span className="text-sm font-medium text-gray-700">
                {t("land.priorityCategory")}
              </span>
              <span className="text-sm text-gray-600">
                {city ? t("land.noCityCategories") : t("land.chooseCityFirst")}
              </span>
            </div>
          )}
          <NumberField
            name="estimatedValue"
            label={t("land.estimatedValue")}
            decimal
            defaultValue={v("estimatedValue")}
            error={e("estimatedValue")}
          />
          <NumberField
            name="pricePerSqm"
            label={t("land.pricePerSqm")}
            decimal
            defaultValue={v("pricePerSqm")}
            error={e("pricePerSqm")}
          />
          <TextField
            name="fencing"
            label={t("land.fencing")}
            defaultValue={v("fencing")}
            error={e("fencing")}
          />
          <TextField
            name="encroachments"
            label={t("land.encroachments")}
            defaultValue={v("encroachments")}
            error={e("encroachments")}
          />
        </Fieldset>
      )}

      {type === "WAREHOUSE" && (
        <Fieldset legend={tAssets("types.WAREHOUSE")} testId="fields-warehouse">
          <NumberField
            name="numberOfUnits"
            label={t("warehouse.numberOfUnits")}
            defaultValue={v("numberOfUnits")}
            error={e("numberOfUnits")}
          />
          <NumberField
            name="leasableAreaSqm"
            label={t("warehouse.leasableAreaSqm")}
            decimal
            defaultValue={v("leasableAreaSqm")}
            error={e("leasableAreaSqm")}
          />
          <TextField
            name="services"
            label={t("warehouse.services")}
            defaultValue={v("services")}
            error={e("services")}
          />
          <NumberField
            name="marketValue"
            label={t("warehouse.marketValue")}
            decimal
            defaultValue={v("marketValue")}
            error={e("marketValue")}
          />
        </Fieldset>
      )}

      {type === "REST_HOUSE" && (
        <Fieldset legend={tAssets("types.REST_HOUSE")} testId="fields-rest-house">
          <NumberField
            name="marketValue"
            label={t("restHouse.marketValue")}
            decimal
            defaultValue={v("marketValue")}
            error={e("marketValue")}
          />
          <p className="text-sm text-gray-600 sm:col-span-2">{t("restHouse.wholeUnitNote")}</p>
        </Fieldset>
      )}

      {type === "BUILDING" && (
        <Fieldset legend={tAssets("types.BUILDING")} testId="fields-building">
          <NumberField
            name="floors"
            label={t("building.floors")}
            defaultValue={v("floors")}
            error={e("floors")}
          />
          <NumberField
            name="unitsCount"
            label={t("building.unitsCount")}
            defaultValue={v("unitsCount")}
            error={e("unitsCount")}
          />
          <NumberField
            name="yearBuilt"
            label={t("building.yearBuilt")}
            defaultValue={v("yearBuilt")}
            error={e("yearBuilt")}
          />
          <NumberField
            name="marketValue"
            label={t("building.marketValue")}
            decimal
            defaultValue={v("marketValue")}
            error={e("marketValue")}
          />
          <TextField
            name="hvacSystem"
            label={t("building.hvacSystem")}
            defaultValue={v("hvacSystem")}
            error={e("hvacSystem")}
          />
          <TextField
            name="lifts"
            label={t("building.lifts")}
            defaultValue={v("lifts")}
            error={e("lifts")}
          />
          <TextField
            name="fireSystems"
            label={t("building.fireSystems")}
            defaultValue={v("fireSystems")}
            error={e("fireSystems")}
          />
        </Fieldset>
      )}

      {props.mode === "create" && props.canAssign && (
        <Fieldset legend={t("agent")}>
          <SelectField
            name="agentId"
            label={t("agent")}
            placeholder={t("none")}
            options={props.choices.agents.map((a) => ({ value: a.id, label: a.name }))}
            defaultValue={v("agentId")}
          />
          <SelectField
            name="reviewerId"
            label={t("reviewer")}
            placeholder={t("none")}
            options={props.choices.reviewers.map((r) => ({ value: r.id, label: r.name }))}
            defaultValue={v("reviewerId")}
          />
        </Fieldset>
      )}

      <div className="flex items-center gap-4">
        <button
          type="submit"
          data-testid="asset-save"
          disabled={pending || !type}
          className="btn btn-primary"
        >
          {t("save")}
        </button>
        <Link href={props.cancelHref} className="link">
          {t("cancel")}
        </Link>
      </div>
    </form>
  );
}
