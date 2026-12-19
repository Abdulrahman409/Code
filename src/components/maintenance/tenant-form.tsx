"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icons";
import { riyadhDateTime } from "@/lib/maintenance/format";
import { TILE_ICONS, type TenantCategory } from "@/lib/maintenance/tiles";

const input = "w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-base";
const MAX_PHOTOS = 3;

type Sent = { ticketNumber: string | null; receivedAt: string };

/**
 * The tenant's report form (design gaps D18): six category tiles, the
 * details, up to three photos with thumbnails, an optional name and the
 * phone. Posts to the public route; the server checks the link, the fields,
 * the photos and the limits. Nothing is kept in the browser. After sending,
 * the tenant sees the ticket number and can copy or share it.
 */
export function TenantRequestForm({ token, tiles }: { token: string; tiles: TenantCategory[] }) {
  const t = useTranslations("tenantLink");
  const te = useTranslations("form.errors");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<Sent | null>(null);
  const [failed, setFailed] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [thumbs, setThumbs] = useState<string[]>([]);
  const photoInput = useRef<HTMLInputElement>(null);

  // Free the thumbnails' memory when they change or the form goes away.
  useEffect(() => () => thumbs.forEach((u) => URL.revokeObjectURL(u)), [thumbs]);

  function choosePhotos(list: FileList | null) {
    const chosen = Array.from(list ?? []).slice(0, MAX_PHOTOS);
    setThumbs(chosen.map((f) => URL.createObjectURL(f)));
  }

  async function submit(data: FormData) {
    setBusy(true);
    setErrors({});
    setFailed(false);
    try {
      const res = await fetch(`/api/public/maintenance/${encodeURIComponent(token)}`, {
        method: "POST",
        body: data,
      });
      if (res.ok) {
        const body = (await res.json().catch(() => ({}))) as Partial<Sent>;
        setSent({
          ticketNumber: body.ticketNumber ?? null,
          receivedAt: body.receivedAt ?? new Date().toISOString(),
        });
        setThumbs([]);
        return;
      }
      const body = (await res.json().catch(() => ({}))) as { fieldErrors?: Record<string, string> };
      if (body.fieldErrors) setErrors(body.fieldErrors);
      else setFailed(true);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  const err = (name: string) =>
    errors[name] ? (
      <span role="alert" data-testid={`tenant-error-${name}`} className="text-sm text-red-700">
        {te(errors[name])}
      </span>
    ) : null;

  if (sent) return <Confirmation sent={sent} onAnother={() => setSent(null)} />;

  return (
    <form
      data-testid="tenant-form"
      className="card flex flex-col gap-5 p-5"
      onSubmit={(e) => {
        e.preventDefault();
        submit(new FormData(e.currentTarget));
      }}
    >
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-medium text-gray-700">
          {t("category")}
          <span className="ms-1 text-red-700">*</span>
        </legend>
        <div className="grid grid-cols-3 gap-2" data-testid="tenant-tiles">
          {tiles.map((c) => (
            <label
              key={c}
              data-testid="tenant-tile"
              data-category={c}
              className="flex min-h-20 cursor-pointer flex-col items-center justify-center gap-1.5 rounded-md border border-gray-300 bg-white p-2 text-center text-sm text-gray-800 transition-colors hover:border-brand-400 has-[:checked]:border-brand-700 has-[:checked]:bg-brand-50 has-[:checked]:font-medium has-[:checked]:text-brand-700 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand-400"
            >
              <input type="radio" name="category" value={c} className="sr-only" />
              <Icon name={TILE_ICONS[c]} className="size-6" />
              {t(`categories.${c}`)}
            </label>
          ))}
        </div>
        {err("category")}
      </fieldset>
      <label className="flex flex-col gap-1.5 text-sm">
        <span className="font-medium text-gray-700">
          {t("description")}
          <span className="ms-1 text-red-700">*</span>
        </span>
        <textarea
          name="description"
          rows={3}
          maxLength={1000}
          className={input}
          data-testid="tenant-description"
        />
        {err("description")}
      </label>
      <div className="flex flex-col gap-1.5 text-sm">
        <span className="font-medium text-gray-700">{t("photos")}</span>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => photoInput.current?.click()}
            data-testid="tenant-photos-button"
          >
            <Icon name="upload" className="size-4" />
            {t("addPhotos")}
          </button>
          {thumbs.map((src, i) => (
            // eslint-disable-next-line @next/next/no-img-element -- a local preview, never uploaded from here
            <img
              key={src}
              src={src}
              alt={t("photoAlt", { n: i + 1 })}
              className="size-14 rounded-md border border-gray-200 object-cover"
              data-testid="tenant-thumb"
            />
          ))}
        </div>
        <input
          ref={photoInput}
          name="photos"
          type="file"
          accept="image/png,image/jpeg,image/webp"
          multiple
          className="sr-only"
          tabIndex={-1}
          onChange={(e) => choosePhotos(e.currentTarget.files)}
          data-testid="tenant-photos"
        />
        <span className="text-xs text-gray-600">{t("photosHint")}</span>
        {err("photos")}
      </div>
      <label className="flex flex-col gap-1.5 text-sm">
        <span className="font-medium text-gray-700">
          {t("name")} <span className="font-normal text-gray-600">{t("optional")}</span>
        </span>
        <input
          name="name"
          type="text"
          maxLength={100}
          autoComplete="name"
          className={input}
          data-testid="tenant-name"
        />
        {err("name")}
      </label>
      <label className="flex flex-col gap-1.5 text-sm">
        <span className="font-medium text-gray-700">
          {t("phone")}
          <span className="ms-1 text-red-700">*</span>
        </span>
        <input
          name="phone"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          dir="ltr"
          className={input}
          data-testid="tenant-phone"
        />
        <span className="text-xs text-gray-600">{t("phoneHint")}</span>
        {err("phone")}
      </label>
      {/* Hidden from people; a script that fills every field is ignored. */}
      <div aria-hidden className="absolute -start-[9999px] h-0 w-0 overflow-hidden">
        <label>
          Website
          <input name="website" type="text" tabIndex={-1} autoComplete="off" />
        </label>
      </div>
      {err("_form")}
      {failed && (
        <p role="alert" data-testid="tenant-failed" className="text-sm text-red-700">
          {t("failed")}
        </p>
      )}
      <button
        type="submit"
        className="btn btn-primary h-12 w-full text-base"
        disabled={busy}
        data-testid="tenant-submit"
      >
        {busy ? t("sending") : t("send")}
      </button>
    </form>
  );
}

/** After sending: a check, the ticket number, the time, and copy or share. */
function Confirmation({ sent, onAnother }: { sent: Sent; onAnother: () => void }) {
  const t = useTranslations("tenantLink");
  const [copied, setCopied] = useState(false);
  const time = riyadhDateTime(new Date(sent.receivedAt));
  const ticket = sent.ticketNumber ? `#${sent.ticketNumber}` : null;

  async function share() {
    if (!ticket) return;
    const text = t("shareText", { ticket, time });
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ text });
        return;
      } catch {
        // Cancelled or refused: fall back to copying.
      }
    }
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div
      className="card flex flex-col items-center gap-3 p-6 text-center"
      data-testid="tenant-sent"
      role="status"
    >
      <span className="grid size-12 place-items-center rounded-full bg-brand-50 text-brand-700">
        <Icon name="check" className="size-7" />
      </span>
      <h2 className="text-lg font-semibold text-gray-900">{t("sentTitle")}</h2>
      {ticket && (
        <div className="flex flex-col items-center gap-1">
          <span className="text-xs text-gray-600">{t("ticket")}</span>
          <bdi
            dir="ltr"
            className="code text-2xl font-semibold tracking-wide text-gray-900"
            data-testid="tenant-ticket"
          >
            {ticket}
          </bdi>
          <span className="text-sm text-gray-600" data-testid="tenant-sent-at">
            {time}
          </span>
        </div>
      )}
      <p className="text-sm text-gray-600">{t("sentBody")}</p>
      <div className="mt-2 flex w-full flex-col gap-2">
        {ticket && (
          <button
            type="button"
            className="btn btn-primary h-12 w-full text-base"
            onClick={share}
            data-testid="tenant-share"
          >
            {copied ? t("copied") : t("share")}
          </button>
        )}
        <button
          type="button"
          className="btn btn-secondary w-full"
          data-testid="tenant-another"
          onClick={onAnother}
        >
          {t("another")}
        </button>
      </div>
    </div>
  );
}
