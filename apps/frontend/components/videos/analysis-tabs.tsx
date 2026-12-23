"use client";

import {
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";

type AnalysisTabsProps = {
  summary: ReactNode;
  transcript?: ReactNode;
};

type TabKey = "summary" | "transcript";

const TABS: ReadonlyArray<{ key: TabKey; label: string }> = [
  { key: "summary", label: "Summary" },
  { key: "transcript", label: "Transcript" },
];

const TAB_CLASSES =
  "inline-flex min-h-touch-target items-center border-b-2 py-gutter-md text-label-lg transition-colors duration-state ease-state focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus";

const PANEL_CLASSES =
  "flex flex-col gap-gutter-lg p-gutter-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus";

export default function AnalysisTabs({
  summary,
  transcript,
}: AnalysisTabsProps) {
  const instanceId = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const baseId = `analysis-tabs-${instanceId}`;
  const summaryTabId = `${baseId}-summary-tab`;
  const transcriptTabId = `${baseId}-transcript-tab`;
  const summaryPanelId = `${baseId}-summary-panel`;
  const transcriptPanelId = `${baseId}-transcript-panel`;

  const [activeTab, setActiveTab] = useState<TabKey>("summary");
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const hasTranscript = transcript !== undefined && transcript !== null;

  const focusTab = (index: number) => {
    const nextTab = TABS[index];

    if (!nextTab) return;

    setActiveTab(nextTab.key);
    tabRefs.current[index]?.focus();
  };

  const handleTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    const currentIndex = TABS.findIndex((tab) => tab.key === activeTab);
    let nextIndex: number | null = null;

    switch (event.key) {
      case "ArrowRight":
        nextIndex = (currentIndex + 1) % TABS.length;
        break;
      case "ArrowLeft":
        nextIndex = (currentIndex - 1 + TABS.length) % TABS.length;
        break;
      case "Home":
        nextIndex = 0;
        break;
      case "End":
        nextIndex = TABS.length - 1;
        break;
      default:
        return;
    }

    event.preventDefault();
    focusTab(nextIndex);
  };

  if (!hasTranscript) {
    return (
      <section
        aria-label="Video analysis"
        className="rounded-card border border-border bg-surface-1 shadow-e1"
      >
        <div className="p-gutter-lg">{summary}</div>
      </section>
    );
  }

  return (
    <section
      aria-label="Video analysis"
      className="rounded-card border border-border bg-surface-1 shadow-e1"
    >
      <div
        role="tablist"
        aria-label="Analysis views"
        className="flex items-center gap-gutter-lg border-b border-divider bg-surface-1 px-gutter-lg"
      >
        {TABS.map((tab, index) => {
          const isActive = activeTab === tab.key;
          const tabId = tab.key === "summary" ? summaryTabId : transcriptTabId;
          const panelId =
            tab.key === "summary" ? summaryPanelId : transcriptPanelId;

          return (
            <button
              key={tab.key}
              ref={(node) => {
                tabRefs.current[index] = node;
              }}
              id={tabId}
              type="button"
              role="tab"
              aria-selected={isActive}
              aria-controls={panelId}
              tabIndex={isActive ? 0 : -1}
              onClick={(event) => {
                setActiveTab(tab.key);
                event.currentTarget.focus();
              }}
              onKeyDown={handleTabKeyDown}
              className={`${TAB_CLASSES} ${
                isActive
                  ? "border-accent text-accent"
                  : "border-transparent text-text-secondary hover:text-text"
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      <div
        id={summaryPanelId}
        role="tabpanel"
        aria-labelledby={summaryTabId}
        tabIndex={0}
        hidden={activeTab !== "summary"}
        className={PANEL_CLASSES}
      >
        {summary}
      </div>
      <div
        id={transcriptPanelId}
        role="tabpanel"
        aria-labelledby={transcriptTabId}
        tabIndex={0}
        hidden={activeTab !== "transcript"}
        className={PANEL_CLASSES}
      >
        {transcript}
      </div>
    </section>
  );
}
