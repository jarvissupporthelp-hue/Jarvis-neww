"use client";

import { useContext, useEffect, useId, useReducer, useRef } from "react";
import { InterfaceLanguage, useInterfaceCopy } from "@/app/components/interface-language";
import { usagePercentRemaining, type UsageWindow } from "@/lib/chat-preference-payloads";
import { nextRingMode, ringArcPercent, type RingMode } from "@/lib/chat-usage-ring";
import styles from "./daily-usage-ring.module.css";

export function DailyUsageRing({ usage, placement }: { usage: UsageWindow; placement: "header" | "sidebar" }) {
  const t = useInterfaceCopy();
  const language = useContext(InterfaceLanguage);
  const [mode, dispatch] = useReducer(nextRingMode, "closed" as RingMode);
  const visible = mode !== "closed";
  const root = useRef<HTMLDivElement>(null);
  const detailsId = useId();
  const number = new Intl.NumberFormat(language);
  const percent = usagePercentRemaining(usage);
  const arc = ringArcPercent(usage.remaining, usage.limit);
  const reset = new Intl.DateTimeFormat(language, {
    dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Yerevan",
  }).format(new Date(usage.resetsAt));
  const remainingText = number.format(usage.remaining) + " / " + number.format(usage.limit) + " " + t("tokens");
  const percentText = number.format(percent) + "% " + t("remaining");

  useEffect(() => {
    if (!visible) return;
    function keydown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        dispatch("dismiss");
      }
    }
    function outside(event: PointerEvent) {
      if (event.target instanceof Node && !root.current?.contains(event.target)) dispatch("dismiss");
    }
    document.addEventListener("keydown", keydown);
    document.addEventListener("pointerdown", outside);
    return () => {
      document.removeEventListener("keydown", keydown);
      document.removeEventListener("pointerdown", outside);
    };
  }, [visible]);

  return <div ref={root} className={placement === "header" ? styles.header : styles.sidebar}
    onPointerEnter={event => { if (event.pointerType === "mouse") dispatch("enter"); }}
    onPointerLeave={event => { if (event.pointerType === "mouse") dispatch("leave"); }}>
    <div className={styles.row}>
      {placement === "sidebar" && <h3 className={styles.label}>{t("Daily limit")}</h3>}
      <button type="button" className={styles.trigger}
        aria-label={t("Daily limit") + ": " + percentText + ", " + remainingText}
        aria-expanded={visible} aria-controls={detailsId}
        onFocus={event => { if (event.currentTarget.matches(":focus-visible")) dispatch("focus"); }}
        onBlur={() => dispatch("blur")}
        onClick={() => dispatch("toggle")}>
        <svg className={styles.ring} viewBox="0 0 48 48" aria-hidden="true" focusable="false">
          <circle className={styles.track} cx="24" cy="24" r="19" fill="none" strokeWidth="5"/>
          {arc > 0 && <circle className={styles.arc} cx="24" cy="24" r="19" fill="none" strokeWidth="5"
            pathLength="100" strokeDasharray={arc + " 100"} strokeLinecap={arc < 1 ? "butt" : "round"} transform="rotate(-90 24 24)"/>}
          <path className={styles.glyph} d="M25 15L17.5 25H23L22.5 33L30.5 23H25Z"/>
        </svg>
      </button>
    </div>
    <div id={detailsId} hidden={!visible} className={placement === "header" ? styles.headerDetails : styles.sidebarDetails}>
      {placement === "header" && <p className={styles.label}>{t("Daily limit")}</p>}
      <p className={styles.percentage}>{percentText}</p>
      <p className={styles.counters}>{remainingText}</p>
      <p className={styles.reset}>{t("Resets")}: <time dateTime={usage.resetsAt}>{reset}</time></p>
      <dl className={styles.breakdown}>
        <dt>{t("Tokens used")}</dt><dd>{number.format(usage.used)}</dd>
        <dt>{t("Input tokens")}</dt><dd>{number.format(usage.inputTokens)}</dd>
        <dt>{t("Output tokens")}</dt><dd>{number.format(usage.outputTokens)}</dd>
        {usage.pendingTokens > 0 && <><dt>{t("Reserved tokens")}</dt><dd>{number.format(usage.pendingTokens)}</dd></>}
        {usage.estimatedTokens > 0 && <><dt>{t("Estimated tokens")}</dt><dd>{number.format(usage.estimatedTokens)}</dd></>}
        {usage.unclassifiedTokens > 0 && <><dt>{t("Unclassified tokens")}</dt><dd>{number.format(usage.unclassifiedTokens)}</dd></>}
      </dl>
    </div>
  </div>;
}
