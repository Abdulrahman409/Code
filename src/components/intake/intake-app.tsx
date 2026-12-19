"use client";

import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { phoneFields, type AssetTypeName, type FieldDef, type FileKind } from "@/lib/intake/fields";
import {
  deleteEntry,
  listEntries,
  loadContext,
  saveContext,
  saveEntry,
  type IntakeContext,
  type OutboxEntry,
  type OutboxFile,
} from "@/lib/intake/outbox";
import { sendWaiting } from "@/lib/intake/sender";
import { shrinkImage } from "@/lib/intake/shrink";
import { OutboxList } from "./outbox-list";
import { ASSET_TYPES, typeOptionKey } from "@/lib/register/constants";
import { citiesByRegion, cityName } from "@/lib/cities/list";

/** The agent's last city, kept on this phone for the next new property (item 13). */
const LAST_CITY = "intake.lastCity";
const rememberedCity = (): Record<string, string> => {
  const city = typeof window === "undefined" ? null : window.localStorage.getItem(LAST_CITY);
  return city ? { city } : {};
};

/**
 * The phone intake form (Phase 6, FR-04, NFR-06). Everything the agent saves
 * goes first into the outbox on the phone, then to the server whenever the
 * network allows: right away, when the phone comes back online, and every
 * 30 seconds while the page is open.
 */

const RETRY_MS = 30_000;
const input = "w-full rounded border border-gray-300 bg-white px-3 py-3 text-base";

type Picked = OutboxFile & { key: string };

/** The browser's own idea of whether it has a network. */
function subscribeOnline(callback: () => void) {
  window.addEventListener("online", callback);
  window.addEventListener("offline", callback);
  return () => {
    window.removeEventListener("online", callback);
    window.removeEventListener("offline", callback);
  };
}
function useOnline() {
  return useSyncExternalStore(
    subscribeOnline,
    () => navigator.onLine,
    () => true,
  );
}

function newId() {
  return crypto.randomUUID();
}

export function IntakeApp({ userId }: { userId: string }) {
  const t = useTranslations();
  const locale = useLocale();
  const [context, setContext] = useState<IntakeContext | null>(null);
  const [contextFromCache, setContextFromCache] = useState(false);
  const [entries, setEntries] = useState<OutboxEntry[]>([]);
  const online = useOnline();
  const [mode, setMode] = useState<"existing" | "new">("existing");
  const [assetId, setAssetId] = useState("");
  const [ownerId, setOwnerId] = useState("");
  const [newType, setNewType] = useState<AssetTypeName | "">("");
  const [values, setValues] = useState<Record<string, string>>({});
  const [files, setFiles] = useState<Picked[]>([]);
  const [notice, setNotice] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [locating, setLocating] = useState(false);
  const formTop = useRef<HTMLDivElement>(null);

  const refresh = useCallback(async () => setEntries(await listEntries(userId)), [userId]);
  const send = useCallback(async () => {
    await sendWaiting(userId, () => void refresh());
    await refresh();
  }, [userId, refresh]);

  // The asset list: from the server when possible, else the copy on the phone.
  useEffect(() => {
    let stop = false;
    (async () => {
      try {
        const res = await fetch("/api/intake/context", { cache: "no-store" });
        if (!res.ok) throw new Error(String(res.status));
        const fresh = (await res.json()) as IntakeContext;
        await saveContext(fresh);
        if (!stop) {
          setContext(fresh);
          setContextFromCache(false);
        }
      } catch {
        const saved = await loadContext(userId);
        if (!stop) {
          setContext(saved ?? null);
          setContextFromCache(true);
        }
      }
    })();
    return () => {
      stop = true;
    };
  }, [userId]);

  // Keep the form available offline, and send waiting entries whenever possible.
  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => undefined);
    }
    const goOnline = () => void send();
    window.addEventListener("online", goOnline);
    const timer = window.setInterval(() => {
      if (navigator.onLine) void send();
    }, RETRY_MS);
    // First look at the outbox once the page is up, then try to send.
    const first = window.setTimeout(() => {
      void refresh().then(() => (navigator.onLine ? send() : undefined));
    }, 0);
    return () => {
      window.removeEventListener("online", goOnline);
      window.clearInterval(timer);
      window.clearTimeout(first);
    };
  }, [send, refresh]);

  const asset = context?.assets.find((a) => a.id === assetId) ?? null;
  const type: AssetTypeName | null = mode === "existing" ? (asset?.type ?? null) : newType || null;
  const fields: FieldDef[] = useMemo(() => (type ? phoneFields(type) : []), [type]);
  const labelOf = useCallback(
    (field: string) => {
      const def = type ? phoneFields(type).find((f) => f.name === field) : undefined;
      if (def) return t(def.label);
      if (field === "latitude" || field === "longitude") return t(`assetForm.${field}`);
      if (field === "ownerId") return t("assetForm.owner");
      return field;
    },
    [t, type],
  );

  function reset() {
    setValues(mode === "new" ? rememberedCity() : {});
    setFiles([]);
    setAssetId("");
    setOwnerId("");
    setNewType("");
  }

  async function addFiles(kind: FileKind, list: FileList | null) {
    if (!list) return;
    const added: Picked[] = [];
    for (const file of Array.from(list)) {
      const small = await shrinkImage(file);
      added.push({ key: newId(), kind, name: small.name, type: small.type, blob: small.blob });
    }
    setFiles((f) => [...f, ...added]);
  }

  function locate() {
    if (!("geolocation" in navigator)) return;
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setValues((v) => ({
          ...v,
          latitude: pos.coords.latitude.toFixed(6),
          longitude: pos.coords.longitude.toFixed(6),
        }));
        setLocating(false);
      },
      () => {
        setNotice({ kind: "error", text: t("intake.locationFailed") });
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 20_000 },
    );
  }

  async function save() {
    setNotice(null);
    if (mode === "existing" && !asset) {
      setNotice({ kind: "error", text: t("intake.chooseAssetFirst") });
      return;
    }
    if (mode === "new" && (!ownerId || !newType || !values.code?.trim())) {
      setNotice({ kind: "error", text: t("intake.newNeeds") });
      return;
    }
    const filled = Object.fromEntries(Object.entries(values).filter(([, v]) => v.trim() !== ""));
    if (Object.keys(filled).length === 0 && files.length === 0) {
      setNotice({ kind: "error", text: t("intake.nothingEntered") });
      return;
    }
    if (mode === "new" && !filled.city) {
      setNotice({ kind: "error", text: t("intake.cityRequired") });
      return;
    }
    if (mode === "new") window.localStorage.setItem(LAST_CITY, filled.city);
    const entry: OutboxEntry = {
      id: newId(),
      userId,
      createdAt: new Date().toISOString(),
      assetId: mode === "existing" ? asset!.id : null,
      newAsset: mode === "new" ? { ownerId, type: newType as AssetTypeName } : null,
      label: mode === "existing" ? asset!.code : filled.code,
      values: filled,
      files: files.map(({ kind, name, type, blob }) => ({ kind, name, type, blob })),
      status: "waiting",
      attempts: 0,
    };
    await saveEntry(entry);
    reset();
    await refresh();
    setNotice({ kind: "ok", text: t(navigator.onLine ? "intake.saved" : "intake.savedOffline") });
    if (navigator.onLine) await send();
  }

  /** Takes an entry back into the form to fix it; it leaves the outbox until saved again. */
  async function fix(entry: OutboxEntry) {
    setMode(entry.newAsset ? "new" : "existing");
    setAssetId(entry.assetId ?? "");
    setOwnerId(entry.newAsset?.ownerId ?? "");
    setNewType(entry.newAsset?.type ?? "");
    setValues(entry.values);
    setFiles(entry.files.map((f) => ({ ...f, key: newId() })));
    await deleteEntry(entry.id);
    await refresh();
    setNotice(null);
    formTop.current?.scrollIntoView({ behavior: "smooth" });
  }

  async function remove(entry: OutboxEntry) {
    if (!window.confirm(t("intake.confirmDelete"))) return;
    await deleteEntry(entry.id);
    await refresh();
  }

  const waiting = entries.filter((e) => e.status === "waiting" || e.status === "sending").length;
  const fetchedAt = context
    ? new Intl.DateTimeFormat(locale === "ar" ? "ar-SA-u-ca-gregory-nu-latn" : "en-GB", {
        dateStyle: "short",
        timeStyle: "short",
        timeZone: "Asia/Riyadh",
      }).format(new Date(context.fetchedAt))
    : "";

  return (
    <div className="mx-auto flex max-w-xl flex-col gap-5" ref={formTop}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="page-title">{t("intake.title")}</h1>
        <span
          data-testid="network-status"
          data-online={online}
          className={`rounded-full px-3 py-1 text-sm ${online ? "bg-green-100 text-green-800" : "bg-amber-100 text-amber-900"}`}
        >
          {online ? t("intake.online") : t("intake.offline")}
        </span>
      </div>
      {waiting > 0 && (
        <p data-testid="waiting-count" className="rounded bg-amber-50 p-3 text-amber-900">
          {t("intake.waiting", { count: waiting })}
        </p>
      )}
      {context ? (
        <p className="text-xs text-gray-600" data-testid="context-age">
          {contextFromCache
            ? t("intake.listSaved", { time: fetchedAt })
            : t("intake.listFresh", { time: fetchedAt })}
        </p>
      ) : (
        <p className="rounded bg-amber-50 p-3 text-amber-900" data-testid="no-context">
          {t("intake.noList")}
        </p>
      )}

      <div className="flex gap-2" role="radiogroup">
        {(["existing", "new"] as const).map((m) => (
          <button
            key={m}
            type="button"
            role="radio"
            aria-checked={mode === m}
            data-testid={`mode-${m}`}
            disabled={m === "new" && (context?.owners.length ?? 0) === 0}
            onClick={() => {
              setMode(m);
              setValues(m === "new" ? rememberedCity() : {});
            }}
            className={`flex-1 rounded border px-3 py-3 ${mode === m ? "border-brand bg-brand text-white" : "border-gray-300 bg-white"} disabled:opacity-50`}
          >
            {t(`intake.mode.${m}`)}
          </button>
        ))}
      </div>

      {mode === "existing" ? (
        <label className="flex flex-col gap-1">
          <span>{t("intake.asset")}</span>
          <select
            data-testid="intake-asset"
            className={input}
            value={assetId}
            onChange={(e) => {
              setAssetId(e.target.value);
              setValues({});
            }}
          >
            <option value="">{t("intake.chooseAsset")}</option>
            {context?.assets.map((a) => (
              <option key={a.id} value={a.id}>
                {a.code} · {t(`assets.types.${a.type}`)}
                {a.values.district ? ` · ${a.values.district}` : ""}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <>
          <label className="flex flex-col gap-1">
            <span>
              {t("assetForm.owner")}
              <span className="ms-1 text-red-700">*</span>
            </span>
            <select
              data-testid="intake-owner"
              className={input}
              value={ownerId}
              onChange={(e) => setOwnerId(e.target.value)}
            >
              <option value="">{t("assetForm.chooseOwner")}</option>
              {context?.owners.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span>
              {t("assetForm.type")}
              <span className="ms-1 text-red-700">*</span>
            </span>
            <select
              data-testid="intake-type"
              className={input}
              value={newType}
              onChange={(e) => setNewType(e.target.value as AssetTypeName)}
            >
              <option value="">{t("assetForm.chooseType")}</option>
              {ASSET_TYPES.map((ty) => (
                <option key={ty} value={ty}>
                  {t(typeOptionKey(ty))}
                </option>
              ))}
            </select>
          </label>
        </>
      )}

      {type && (
        <div className="flex flex-col gap-4" data-testid="intake-fields">
          {mode === "existing" && <p className="text-sm text-gray-600">{t("intake.blankKeeps")}</p>}
          {fields.map((f) => (
            <Field
              key={f.name}
              def={f}
              label={t(f.label)}
              required={mode === "new" && (f.name === "code" || f.name === "city")}
              value={values[f.name] ?? ""}
              current={asset?.values[f.name] ?? ""}
              categories={
                context?.priorityCategories[values.city || asset?.values.city || ""] ?? []
              }
              onChange={(v) => setValues((old) => ({ ...old, [f.name]: v }))}
            />
          ))}
          <div className="flex flex-col gap-2 rounded border border-gray-200 bg-white p-3">
            <button
              type="button"
              onClick={locate}
              disabled={locating}
              data-testid="intake-locate"
              className="rounded border border-brand px-3 py-3 text-brand disabled:opacity-60"
            >
              {locating ? t("intake.locating") : t("intake.locate")}
            </button>
            {values.latitude && values.longitude && (
              <p dir="ltr" className="text-sm" data-testid="intake-coordinates">
                {values.latitude}, {values.longitude}
              </p>
            )}
          </div>

          <div className="flex flex-col gap-3">
            {(["DEED", "LEASE", "PHOTO"] as const).map((kind) => (
              <label
                key={kind}
                className="flex cursor-pointer items-center justify-center gap-2 rounded border border-dashed border-brand bg-white px-3 py-3 text-brand focus-within:ring-2"
              >
                <span>
                  {t("intake.add")} {t(`intake.files.${kind}`)}
                </span>
                <input
                  type="file"
                  data-testid={`intake-file-${kind}`}
                  accept="image/*,application/pdf"
                  capture={kind === "PHOTO" ? "environment" : undefined}
                  multiple
                  className="sr-only"
                  onChange={async (e) => {
                    await addFiles(kind, e.target.files);
                    e.target.value = "";
                  }}
                />
              </label>
            ))}
            {files.length > 0 && (
              <ul className="flex flex-col gap-1 text-sm" data-testid="intake-picked">
                {files.map((f) => (
                  <li key={f.key} className="flex items-center justify-between gap-2">
                    <span dir="auto">
                      {t(`intake.files.${f.kind}`)}: {f.name}
                    </span>
                    <button
                      type="button"
                      className="text-red-700 underline"
                      onClick={() => setFiles((all) => all.filter((x) => x.key !== f.key))}
                    >
                      {t("intake.remove")}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      {notice && (
        <p
          role={notice.kind === "error" ? "alert" : "status"}
          data-testid="intake-notice"
          className={`rounded p-3 ${notice.kind === "error" ? "bg-red-50 text-red-800" : "bg-green-50 text-green-800"}`}
        >
          {notice.text}
        </p>
      )}
      <button
        type="button"
        onClick={save}
        data-testid="intake-save"
        className="rounded bg-brand px-4 py-4 text-lg font-semibold text-white"
      >
        {t("intake.save")}
      </button>

      <OutboxList entries={entries} onFix={fix} onDelete={remove} fieldLabel={labelOf} />
      {waiting > 0 && online && (
        <button
          type="button"
          onClick={() => void send()}
          className="self-start link"
          data-testid="send-now"
        >
          {t("intake.sendNow")}
        </button>
      )}
    </div>
  );
}

function Field({
  def,
  label,
  required,
  value,
  current,
  categories,
  onChange,
}: {
  def: FieldDef;
  label: string;
  required: boolean;
  value: string;
  current: string;
  categories: number[];
  onChange: (v: string) => void;
}) {
  const t = useTranslations();
  const locale = useLocale();
  // The current value is isolated, so Arabic and Latin text do not mix up.
  const hint = current ? (
    <>
      {t("intake.current")}{" "}
      <bdi dir="auto">{def.kind === "city" ? cityName(current, locale) : current}</bdi>
    </>
  ) : undefined;
  const common = {
    name: def.name,
    "data-testid": `intake-field-${def.name}`,
    className: input,
    value,
  };
  let control;
  if (def.kind === "city") {
    control = (
      <select {...common} onChange={(e) => onChange(e.target.value)}>
        <option value="">{current ? t("intake.keep") : t("assetForm.chooseCity")}</option>
        {citiesByRegion(locale).map((g) => (
          <optgroup key={g.region} label={g.region}>
            {g.cities.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
    );
  } else if (def.kind === "yesNo" || def.kind === "condition" || def.kind === "priority") {
    const options =
      def.kind === "yesNo"
        ? [
            { value: "yes", label: t("assetForm.yes") },
            { value: "no", label: t("assetForm.no") },
          ]
        : def.kind === "condition"
          ? (["GOOD", "FAIR", "POOR"] as const).map((c) => ({
              value: c,
              label: t(`assetForm.technicalConditions.${c}`),
            }))
          : categories.map((c) => ({ value: String(c), label: String(c) }));
    control = (
      <select {...common} onChange={(e) => onChange(e.target.value)}>
        <option value="">{current ? t("intake.keep") : "—"}</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    );
  } else {
    const numeric = def.kind === "integer" || def.kind === "decimal";
    control = (
      <input
        {...common}
        type="text"
        inputMode={def.kind === "integer" ? "numeric" : def.kind === "decimal" ? "decimal" : "text"}
        dir={numeric || def.kind === "code" ? "ltr" : "auto"}
        onChange={(e) => onChange(e.target.value)}
      />
    );
  }
  return (
    <label className="flex flex-col gap-1">
      <span>
        {label}
        {required && <span className="ms-1 text-red-700">*</span>}
      </span>
      {control}
      {hint && <span className="text-xs text-gray-600">{hint}</span>}
    </label>
  );
}
