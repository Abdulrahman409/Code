import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Icon, type IconName } from "@/components/icons";
import { LanguageSwitch } from "@/components/language-switch";
import { getCurrentUser } from "@/lib/authz/guard";
import { LoginForm } from "./login-form";

/**
 * Sign-in page (showpiece, 16 December 2026): the brand panel says what the
 * platform does in three lines, the form sits beside it. Everything is drawn
 * here or served from our own server; nothing loads from outside.
 */
export default async function LoginPage() {
  if (await getCurrentUser()) redirect("/");
  const t = await getTranslations();
  const points: [IconName, string][] = [
    ["pin", t("login.pointMap")],
    ["receipt", t("login.pointRent")],
    ["tag", t("login.pointFees")],
  ];

  return (
    <main className="grid min-h-screen lg:grid-cols-[1.1fr_1fr]" data-testid="page-login">
      <section className="login-brand relative flex flex-col overflow-hidden bg-brand-800 px-6 py-6 text-white lg:px-12 lg:py-10">
        <div className="relative z-10 flex items-center">
          <p className="flex items-center gap-2.5 text-base font-semibold">
            <span
              className="grid size-9 place-items-center rounded-lg bg-white/10 ring-1 ring-white/20"
              aria-hidden
            >
              <Icon name="building" className="size-5" />
            </span>
            {t("app.shortName")}
          </p>
        </div>

        <div className="relative z-10 my-auto hidden max-w-md py-12 lg:block">
          <h1 className="text-3xl leading-snug font-semibold">{t("app.name")}</h1>
          <p className="mt-3 text-lg text-white/80">{t("login.tagline")}</p>
          <ul className="mt-8 flex flex-col gap-4">
            {points.map(([icon, text]) => (
              <li key={icon} className="flex items-center gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-full bg-white/10 ring-1 ring-white/15">
                  <Icon name={icon} className="size-5" />
                </span>
                <span className="text-white/90">{text}</span>
              </li>
            ))}
          </ul>
        </div>

        <Skyline />
      </section>

      <section className="flex flex-col px-6 py-6 lg:px-12 lg:py-10">
        <div className="flex justify-end">
          <LanguageSwitch />
        </div>
        <div className="mx-auto my-auto w-full max-w-sm py-10">
          <h2 className="text-2xl font-semibold text-gray-900">{t("login.welcome")}</h2>
          <p className="mt-1 text-gray-600">{t("login.intro")}</p>
          <LoginForm />
        </div>
      </section>
    </main>
  );
}

/** A low, quiet city line along the bottom of the brand panel. Drawn here, not a photo. */
function Skyline() {
  const towers: [number, number, number][] = [
    // x, width, height
    [0, 46, 70],
    [50, 34, 110],
    [88, 52, 84],
    [144, 28, 150],
    [176, 44, 96],
    [224, 60, 128],
    [288, 30, 190],
    [322, 48, 104],
    [374, 36, 140],
    [414, 56, 88],
    [474, 32, 168],
    [510, 50, 116],
    [564, 40, 76],
    [608, 58, 136],
    [670, 30, 98],
    [704, 48, 152],
    [756, 44, 92],
  ];
  return (
    <svg
      viewBox="0 0 800 200"
      preserveAspectRatio="xMidYMax slice"
      aria-hidden
      className="pointer-events-none absolute inset-x-0 bottom-0 h-40 w-full text-white lg:h-56"
    >
      <g fill="currentColor" opacity="0.07">
        {towers.map(([x, w, h]) => (
          <rect key={x} x={x} y={200 - h} width={w} height={h} rx="2" />
        ))}
      </g>
      <g fill="currentColor" opacity="0.1">
        {towers
          .filter((_, i) => i % 2 === 1)
          .flatMap(([x, w, h]) =>
            Array.from({ length: Math.floor((h - 24) / 22) }, (_, r) => (
              <rect
                key={`${x}-${r}`}
                x={x + w / 2 - 4}
                y={200 - h + 14 + r * 22}
                width="8"
                height="8"
                rx="1"
              />
            )),
          )}
      </g>
    </svg>
  );
}
