import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { ChoiceTrack } from "../../shell/reactControls.js";
import { TAB_PICKER_CHOICES, TAB_PICKER_ID } from "../../settings/uiParameters.js";
import type { WindowSearchEntry, WindowTabDefinition } from "../core/types.js";

interface NewTabPickerProps<TabId extends string> {
  availableTabs: readonly TabId[];
  tabDefinitions: readonly WindowTabDefinition<TabId>[];
  searchEntries?: readonly WindowSearchEntry<TabId>[];
  getLabel: (tabId: TabId) => string;
  onOpenTab: (tabId: TabId) => void;
  onSelectSearchEntry: (entry: WindowSearchEntry<TabId>) => void;
  allTabsOpenText?: string;
  onTabPickerChange?: (mode: "tab" | "dropdown") => void;
}

/** The picker is ordinary window content: natural-width buttons wrap like words. */
export function NewTabPicker<TabId extends string>({
  availableTabs, tabDefinitions, searchEntries = [], getLabel, onOpenTab, onSelectSearchEntry,
  allTabsOpenText, onTabPickerChange,
}: NewTabPickerProps<TabId>) {
  const searchTile = useRef<HTMLButtonElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const [searchExpanded, setSearchExpanded] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const results = useMemo(() => {
    const words = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
    if (words.length === 0) return [];
    const visibleTabs = new Map(tabDefinitions.filter(tab => tab.available !== false).map(tab => [tab.id, tab.label]));
    const entries: WindowSearchEntry<TabId>[] = [
      ...tabDefinitions.filter(tab => tab.available !== false).map(tab => ({
        id: `tab:${tab.id}`, tabId: tab.id, title: tab.label,
      })),
      ...searchEntries.filter(entry => visibleTabs.has(entry.tabId)),
    ];
    return entries.map(entry => {
      const breadcrumb = [visibleTabs.get(entry.tabId), entry.section].filter(Boolean).join(" ");
      const title = entry.title.toLocaleLowerCase();
      const metadata = `${breadcrumb} ${entry.text ?? ""} ${(entry.keywords ?? []).join(" ")}`.toLocaleLowerCase();
      if (!words.every(word => `${title} ${metadata}`.includes(word))) return null;
      const score = title === words.join(" ") ? 0
        : title.startsWith(words[0]) ? 1
        : words.every(word => title.includes(word)) ? 2
        : words.every(word => breadcrumb.toLocaleLowerCase().includes(word)) ? 3
        : 4;
      return { entry, breadcrumb, score };
    }).filter((result): result is { entry: WindowSearchEntry<TabId>; breadcrumb: string; score: number } => result !== null)
      .sort((a, b) => a.score - b.score || a.entry.title.localeCompare(b.entry.title))
      .slice(0, 40);
  }, [query, searchEntries, tabDefinitions]);
  const selectedIndex = Math.min(activeIndex, Math.max(0, results.length - 1));

  useEffect(() => {
    if (searchExpanded) searchInput.current?.focus();
  }, [searchExpanded]);

  useEffect(() => {
    if (!searchExpanded || results.length === 0) return;
    document.getElementById(`foss-earth-search-result-${selectedIndex}`)?.scrollIntoView?.({ block: "nearest" });
  }, [selectedIndex, results.length, searchExpanded]);

  const collapseSearch = (): void => {
    setQuery("");
    setSearchExpanded(false);
    requestAnimationFrame(() => searchTile.current?.focus());
  };

  const handleSearchKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === "Escape") {
      event.preventDefault();
      collapseSearch();
    } else if (event.key === "ArrowDown" && results.length > 0) {
      event.preventDefault();
      setActiveIndex(index => (index + 1) % results.length);
    } else if (event.key === "ArrowUp" && results.length > 0) {
      event.preventDefault();
      setActiveIndex(index => (index - 1 + results.length) % results.length);
    } else if (event.key === "Enter" && results[selectedIndex]) {
      event.preventDefault();
      onSelectSearchEntry(results[selectedIndex].entry);
    }
  };

  return (
    <div className="foss-earth-new-tab" data-tab-picker="tab">
      <div className="foss-earth-new-tab-grid" role="group" aria-label="Available tabs">
        {searchExpanded ? <div className="foss-earth-new-tab-search">
          <input
            ref={searchInput}
            type="search"
            aria-label="Search tabs, sections, settings, and text"
            aria-controls="foss-earth-tab-search-results"
            aria-activedescendant={results[selectedIndex] ? `foss-earth-search-result-${selectedIndex}` : undefined}
            placeholder="Search tabs, sections, settings, and text"
            value={query}
            onChange={event => { setQuery(event.currentTarget.value); setActiveIndex(0); }}
            onKeyDown={handleSearchKeyDown}
          />
          {query.trim() ? results.length > 0 ? <div id="foss-earth-tab-search-results" className="foss-earth-new-tab-search-results" role="listbox" aria-label="Search results">
            {results.map(({ entry, breadcrumb }, index) => <button
              key={`${entry.tabId}/${entry.id}`}
              id={`foss-earth-search-result-${index}`}
              type="button"
              role="option"
              aria-selected={index === selectedIndex}
              className="foss-earth-new-tab-search-result"
              onMouseEnter={() => setActiveIndex(index)}
              onClick={() => onSelectSearchEntry(entry)}
            >
              <span>{entry.title}</span>
              <span className="foss-earth-new-tab-search-result__context">{breadcrumb}</span>
              {entry.text && <span className="foss-earth-new-tab-search-result__text">{entry.text}</span>}
            </button>)}
          </div> : <p className="foss-earth-new-tab-search-empty" role="status">No matches</p> : null}
        </div> : <button
          ref={searchTile}
          type="button"
          className="foss-earth-new-tab-choice foss-earth-new-tab-search-choice"
          aria-label="Search tabs and settings"
          title="Search tabs and settings"
          onClick={() => setSearchExpanded(true)}
        >
          <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <circle cx="10.8" cy="10.8" r="6.8" />
            <path d="m16 16 5 5" />
          </svg>
          <span>Search</span>
        </button>}
        {availableTabs.length === 0 && !(searchExpanded && query.trim()) ? (
          <span>{allTabsOpenText ?? "All tabs open"}</span>
        ) : availableTabs.filter(() => !searchExpanded || !query.trim()).map(tabId => (
          <button
            key={tabId}
            type="button"
            className="foss-earth-new-tab-choice"
            data-tab-id={tabId}
            onClick={() => onOpenTab(tabId)}
          >
            {getLabel(tabId)}
          </button>
        ))}
      </div>
      {onTabPickerChange ? (
        <ChoiceTrack
          heading="Tab picker"
          choices={TAB_PICKER_CHOICES}
          value="tab"
          parameter={TAB_PICKER_ID}
          defaultValue="tab"
          help="Dropdown makes + open a menu instead of this tab. The menu's last item, Use New tab, comes back here."
          onChange={mode => { if (mode === "tab" || mode === "dropdown") onTabPickerChange(mode); }}
        />
      ) : null}
    </div>
  );
}
