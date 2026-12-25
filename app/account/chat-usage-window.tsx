"use client";
import { useContext } from "react";
import { InterfaceLanguage, useInterfaceCopy } from "@/app/components/interface-language";
import { usagePercentRemaining, type UsageWindow } from "@/lib/chat-preference-payloads";

export function ChatUsageWindow({ label, window }: { label: string; window: UsageWindow }) {
  const t = useInterfaceCopy();
  const language = useContext(InterfaceLanguage);
  const number = new Intl.NumberFormat(language);
  const reset = new Intl.DateTimeFormat(language, {
    dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Yerevan",
  }).format(new Date(window.resetsAt));
  const percent = usagePercentRemaining(window);
  return <section className="min-w-0 space-y-1.5" aria-label={t(label)}>
    <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
      <h3 className="text-xs font-semibold text-[var(--text)]">{t(label)}</h3>
      <p className="text-xs font-semibold tabular-nums text-[var(--text)]">{number.format(percent)}% {t("remaining")}</p>
    </div>
    <div role="progressbar" aria-label={t(label)} aria-valuemin={0} aria-valuemax={100}
      aria-valuenow={percent} aria-valuetext={number.format(percent) + "% " + t("remaining")}
      className="h-2 overflow-hidden rounded-full bg-[var(--stroke)]">
      <div className="h-full rounded-full bg-[var(--violet)]" style={{ width: (window.remaining / window.limit * 100) + "%" }}/>
    </div>
    <p className="text-xs tabular-nums text-[var(--chat-secondary)]">{number.format(window.remaining)} / {number.format(window.limit)} {t("tokens")}</p>
    <p className="text-xs text-[var(--chat-secondary)]">{t("Resets")}: <time dateTime={window.resetsAt}>{reset}</time></p>
    <p className="text-xs text-[var(--chat-secondary)]">{t("Tokens used")}: <span className="font-medium tabular-nums text-[var(--text)]">{number.format(window.used)}</span></p>
    {window.pendingTokens > 0 && <p className="text-xs text-[var(--chat-secondary)]">{t("Reserved tokens")}: {number.format(window.pendingTokens)}</p>}
    <details className="text-xs text-[var(--chat-secondary)]">
      <summary className="cursor-pointer font-medium">{t("Token usage")}</summary>
      <dl className="mt-1 grid grid-cols-[minmax(0,1fr)_auto] gap-x-1 gap-y-1">
        <dt>{t("Input tokens")}</dt><dd className="tabular-nums">{number.format(window.inputTokens)}</dd>
        <dt>{t("Output tokens")}</dt><dd className="tabular-nums">{number.format(window.outputTokens)}</dd>
        {window.estimatedTokens > 0 && <><dt>{t("Estimated tokens")}</dt><dd className="tabular-nums">{number.format(window.estimatedTokens)}</dd></>}
        {window.unclassifiedTokens > 0 && <><dt>{t("Unclassified tokens")}</dt><dd className="tabular-nums">{number.format(window.unclassifiedTokens)}</dd></>}
      </dl>
    </details>
  </section>;
}
