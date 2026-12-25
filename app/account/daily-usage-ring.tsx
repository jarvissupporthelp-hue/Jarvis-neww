"use client";

import { useContext, useEffect, useId, useLayoutEffect, useReducer, useRef } from "react";
import { createPortal } from "react-dom";
import { InterfaceLanguage, useInterfaceCopy } from "@/app/components/interface-language";
import { usagePercentRemaining, type UsageWindow } from "@/lib/chat-preference-payloads";
import { nextRingMode, ringArcPercent, ringPopupPosition, type RingMode } from "@/lib/chat-usage-ring";
import styles from "./daily-usage-ring.module.css";

export function DailyUsageRing({ usage, placement }: { usage: UsageWindow; placement: "header" | "sidebar" }) {
  const t = useInterfaceCopy();
  const language = useContext(InterfaceLanguage);
  const [mode, dispatch] = useReducer(nextRingMode, "closed" as RingMode);
  const visible = mode !== "closed";
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const popup = useRef<HTMLDivElement>(null);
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
      if (event.target instanceof Node && !root.current?.contains(event.target) && !popup.current?.contains(event.target)) dispatch("dismiss");
    }
    document.addEventListener("keydown", keydown);
    document.addEventListener("pointerdown", outside);
    return () => {
      document.removeEventListener("keydown", keydown);
      document.removeEventListener("pointerdown", outside);
    };
  }, [visible]);

  useLayoutEffect(() => {
    if (placement !== "sidebar" || !visible) return;
    const button = trigger.current;
    const panel = popup.current;
    if (!button || !panel) return;
    function position() {
      if (!button || !panel) return;
      const anchor = button.getBoundingClientRect();
      const sidebar = button.closest("#chat-conversation-sidebar")?.getBoundingClientRect();
      if (anchor.bottom <= 0 || anchor.top >= window.innerHeight ||
          (sidebar && (anchor.bottom <= sidebar.top || anchor.top >= sidebar.bottom))) {
        dispatch("dismiss");
        return;
      }
      const naturalHeight = panel.scrollHeight + panel.offsetHeight - panel.clientHeight;
      const bounds = ringPopupPosition(anchor, { width: window.innerWidth, height: window.innerHeight }, naturalHeight);
      Object.assign(panel.style, {
        left: bounds.left + "px", top: bounds.top + "px", width: bounds.width + "px",
        maxHeight: bounds.maxHeight + "px", visibility: "visible",
      });
    }
    position();
    window.addEventListener("resize", position);
    window.addEventListener("scroll", position, true);
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(position);
    observer?.observe(button);
    observer?.observe(panel);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", position);
      window.removeEventListener("scroll", position, true);
    };
  }, [placement, visible]);

  const tooltip = <div ref={popup} id={detailsId} hidden={!visible} className={placement === "header" ? styles.headerDetails : styles.sidebarDetails}>
      <p className={styles.label}>{t("Daily limit")}</p>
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
    </div>;

  return <div ref={root} className={placement === "header" ? styles.header : styles.sidebar}
    onPointerEnter={event => { if (event.pointerType === "mouse") dispatch("enter"); }}
    onPointerLeave={event => { if (event.pointerType === "mouse") dispatch("leave"); }}>
    <div className={styles.row}>
      {placement === "sidebar" && <h3 className={styles.label}>{t("Daily limit")}</h3>}
      <button ref={trigger} type="button" className={styles.trigger}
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
    {placement === "sidebar" && visible ? createPortal(tooltip, document.body) : tooltip}
  </div>;
}
