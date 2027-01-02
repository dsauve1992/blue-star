import { useCallback, useEffect, useRef, useState } from "react";
import {
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Pencil,
  Plus,
  Trash2,
  X,
  Radio,
} from "lucide-react";
import { Button } from "src/global/design-system";
import { LoadingSpinner } from "src/global/design-system";
import type { Watchlist } from "../api/watchlist.client";
import {
  monitoringCoverage,
  useMonitoringStatus,
  useActivateMonitoring,
  useDeactivateMonitoring,
} from "src/watchlist-monitoring/hooks/use-watchlist-monitoring";
import { TICKER_DRAG_MIME } from "./TickerListItem";

interface WatchlistCardBarProps {
  watchlists: Watchlist[];
  selectedWatchlistId: string | null;
  isLoading: boolean;
  onSelectWatchlist: (id: string) => void;
  onDeleteWatchlist: (id: string) => void;
  onCreateWatchlist: (name: string) => Promise<void>;
  onRenameWatchlist: (id: string, name: string) => Promise<void>;
  onDropTicker: (
    targetWatchlistId: string,
    ticker: string,
    sourceWatchlistId: string,
  ) => void;
}

export function WatchlistCardBar({
  watchlists,
  selectedWatchlistId,
  isLoading,
  onSelectWatchlist,
  onDeleteWatchlist,
  onCreateWatchlist,
  onRenameWatchlist,
  onDropTicker,
}: WatchlistCardBarProps) {
  const [scrollEdges, setScrollEdges] = useState({ start: true, end: true });
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newWatchlistName, setNewWatchlistName] = useState("");
  const [isCreating, setIsCreating] = useState(false);
  const watchlistScrollRef = useRef<HTMLDivElement>(null);
  const cardRefs = useRef<Map<string, HTMLElement>>(new Map());
  const lastScrolledId = useRef<string | null>(null);

  const updateScrollEdges = useCallback(() => {
    const el = watchlistScrollRef.current;
    if (!el) return;
    setScrollEdges({
      start: el.scrollLeft <= 0,
      end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 1,
    });
  }, []);

  useEffect(() => {
    const el = watchlistScrollRef.current;
    if (!el) return;
    updateScrollEdges();
    const observer = new ResizeObserver(updateScrollEdges);
    observer.observe(el);
    if (el.firstElementChild) observer.observe(el.firstElementChild);
    return () => observer.disconnect();
  }, [updateScrollEdges]);

  useEffect(() => {
    if (!selectedWatchlistId || isLoading) return;
    if (lastScrolledId.current === selectedWatchlistId) return;
    const strip = watchlistScrollRef.current;
    const card = cardRefs.current.get(selectedWatchlistId);
    if (!strip || !card) return;
    lastScrolledId.current = selectedWatchlistId;
    const stripRect = strip.getBoundingClientRect();
    const cardRect = card.getBoundingClientRect();
    if (cardRect.left >= stripRect.left && cardRect.right <= stripRect.right)
      return;
    strip.scrollTo({
      left:
        strip.scrollLeft +
        (cardRect.left - stripRect.left) -
        (stripRect.width - cardRect.width) / 2,
      behavior: "smooth",
    });
  }, [selectedWatchlistId, watchlists, isLoading]);

  const scrollWatchlists = (direction: "left" | "right") => {
    watchlistScrollRef.current?.scrollBy({
      left: direction === "left" ? -200 : 200,
      behavior: "smooth",
    });
  };

  const handleCreateWatchlist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newWatchlistName.trim()) return;
    setIsCreating(true);
    try {
      await onCreateWatchlist(newWatchlistName.trim());
      setNewWatchlistName("");
      setShowCreateForm(false);
    } catch {
      // parent logs; keep form open so user can retry
    } finally {
      setIsCreating(false);
    }
  };

  return (
    <div className="flex-shrink-0 border-b border-slate-700/50 bg-slate-800/50 backdrop-blur-xl">
      <div className="flex items-center gap-1.5 px-3 py-1.5">
        <button
          onClick={() => scrollWatchlists("left")}
          aria-label="Scroll watchlists left"
          disabled={scrollEdges.start}
          className="p-1 rounded hover:bg-slate-700/50 text-slate-400 hover:text-white transition-colors flex-shrink-0 disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-slate-400"
        >
          <ChevronLeft className="w-3.5 h-3.5" />
        </button>

        <div
          ref={watchlistScrollRef}
          onScroll={updateScrollEdges}
          className="flex-1 overflow-x-auto scrollbar-none"
          style={{ scrollbarWidth: "none" }}
        >
          <div className="flex gap-1.5">
            {isLoading && <LoadingSpinner />}

            {!isLoading &&
              watchlists.map((watchlist) => (
                <WatchlistCard
                  key={watchlist.id}
                  watchlist={watchlist}
                  registerElement={(el) => {
                    if (el) cardRefs.current.set(watchlist.id, el);
                    else cardRefs.current.delete(watchlist.id);
                  }}
                  isSelected={selectedWatchlistId === watchlist.id}
                  onSelect={() => onSelectWatchlist(watchlist.id)}
                  onDelete={() => onDeleteWatchlist(watchlist.id)}
                  onRename={(name) => onRenameWatchlist(watchlist.id, name)}
                  onDropTicker={onDropTicker}
                />
              ))}

            {/* New Watchlist Card */}
            {!showCreateForm ? (
              <button
                onClick={() => setShowCreateForm(true)}
                className="flex-shrink-0 w-36 px-2.5 py-1.5 rounded border border-dashed border-slate-600 hover:border-blue-500/50 bg-slate-800/30 hover:bg-slate-700/30 transition-all flex items-center justify-center gap-1.5 text-slate-400 hover:text-white"
              >
                <Plus className="w-3 h-3" />
                <span className="text-xs font-medium">New</span>
              </button>
            ) : (
              <form
                onSubmit={handleCreateWatchlist}
                className="flex-shrink-0 w-36 px-2.5 py-1.5 rounded border border-blue-500/50 bg-slate-800/50 flex flex-col gap-1.5"
              >
                <input
                  type="text"
                  value={newWatchlistName}
                  onChange={(e) => setNewWatchlistName(e.target.value)}
                  placeholder="Name..."
                  maxLength={255}
                  className="w-full px-2 py-1 rounded text-[10px] bg-slate-900/50 border border-slate-600/50 text-slate-200 placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-blue-500/50"
                  autoFocus
                />
                <div className="flex gap-1">
                  <Button
                    type="submit"
                    size="sm"
                    disabled={!newWatchlistName.trim() || isCreating}
                    className="flex-1 text-[10px] py-0.5 h-auto"
                  >
                    Create
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setShowCreateForm(false);
                      setNewWatchlistName("");
                    }}
                    aria-label="Cancel"
                    className="text-[10px] py-0.5 px-1.5 h-auto text-slate-400 hover:text-white dark:hover:text-white border-slate-600/50 dark:border-slate-600/50 hover:bg-slate-700/50 dark:hover:bg-slate-700/50"
                  >
                    <X className="w-2.5 h-2.5" />
                  </Button>
                </div>
              </form>
            )}
          </div>
        </div>

        <button
          onClick={() => scrollWatchlists("right")}
          aria-label="Scroll watchlists right"
          disabled={scrollEdges.end}
          className="p-1 rounded hover:bg-slate-700/50 text-slate-400 hover:text-white transition-colors flex-shrink-0 disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-slate-400"
        >
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}

interface WatchlistCardProps {
  watchlist: Watchlist;
  registerElement: (el: HTMLElement | null) => void;
  isSelected: boolean;
  onSelect: () => void;
  onDelete: () => void;
  onRename: (name: string) => Promise<void>;
  onDropTicker: (
    targetWatchlistId: string,
    ticker: string,
    sourceWatchlistId: string,
  ) => void;
}

function WatchlistCard({
  watchlist,
  registerElement,
  isSelected,
  onSelect,
  onDelete,
  onRename,
  onDropTicker,
}: WatchlistCardProps) {
  const {
    data: monitoringData,
    isPending: statusPending,
    isError: statusFailed,
    isFetching: statusFetching,
    refetch,
  } = useMonitoringStatus(watchlist.id);
  const activateMonitoring = useActivateMonitoring();
  const deactivateMonitoring = useDeactivateMonitoring();

  const monitorings = monitoringData?.monitorings ?? [];
  const coverage = monitoringCoverage(monitorings);
  const activeTypes = monitorings
    .filter((m) => m.active)
    .map((m) => m.type)
    .join(", ");

  const handleToggleMonitoring = (e: React.MouseEvent) => {
    e.stopPropagation();
    activateMonitoring.reset();
    deactivateMonitoring.reset();
    if (statusFailed) {
      void refetch();
      return;
    }
    if (statusPending) return;
    if (coverage === "all") {
      deactivateMonitoring.mutate({ watchlistId: watchlist.id });
    } else {
      activateMonitoring.mutate({ watchlistId: watchlist.id });
    }
  };

  const isToggling =
    activateMonitoring.isPending || deactivateMonitoring.isPending;
  const toggleFailed =
    activateMonitoring.isError || deactivateMonitoring.isError;
  const isPillDisabled =
    isToggling || statusPending || (statusFailed && statusFetching);

  const [isEditing, setIsEditing] = useState(false);
  const [draftName, setDraftName] = useState(watchlist.name);
  const [isSaving, setIsSaving] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const savingRef = useRef(false);

  const isTickerDrag = (e: React.DragEvent<HTMLDivElement>) =>
    e.dataTransfer.types.includes(TICKER_DRAG_MIME);

  const handleDragEnter = (e: React.DragEvent<HTMLDivElement>) => {
    if (!isTickerDrag(e)) return;
    e.preventDefault();
    setIsDragOver(true);
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    if (!isTickerDrag(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    if (e.currentTarget.contains(e.relatedTarget as Node)) return;
    setIsDragOver(false);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    if (!isTickerDrag(e)) return;
    e.preventDefault();
    setIsDragOver(false);
    const raw = e.dataTransfer.getData(TICKER_DRAG_MIME);
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw) as {
        ticker: string;
        sourceWatchlistId: string;
      };
      if (parsed.sourceWatchlistId === watchlist.id) return;
      onDropTicker(watchlist.id, parsed.ticker, parsed.sourceWatchlistId);
    } catch {
      // ignore malformed drag payloads
    }
  };

  useEffect(() => {
    if (!isEditing) setDraftName(watchlist.name);
  }, [watchlist.name, isEditing]);

  useEffect(() => {
    if (isEditing) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [isEditing]);

  const startEdit = (e: React.MouseEvent) => {
    e.stopPropagation();
    setDraftName(watchlist.name);
    setIsEditing(true);
  };

  const cancelEdit = () => {
    setDraftName(watchlist.name);
    setIsEditing(false);
  };

  const commitEdit = async () => {
    if (savingRef.current) return;
    const trimmed = draftName.trim();
    if (!trimmed || trimmed === watchlist.name) {
      cancelEdit();
      return;
    }
    savingRef.current = true;
    setIsSaving(true);
    try {
      await onRename(trimmed);
      setIsEditing(false);
    } catch {
      // parent logs; keep edit mode open so user can retry
    } finally {
      savingRef.current = false;
      setIsSaving(false);
    }
  };

  return (
    <div
      ref={registerElement}
      onClick={onSelect}
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={`
        group relative flex-shrink-0 w-52 px-2.5 py-1.5 rounded cursor-pointer
        border transition-all duration-200
        ${
          isDragOver
            ? "ring-2 ring-blue-400/70 scale-[1.02] border-blue-400/70 bg-blue-500/10"
            : isSelected
              ? "bg-gradient-to-br from-blue-500/20 to-purple-500/20 border-blue-500/50 shadow-lg"
              : "bg-slate-800/50 border-slate-700/50 hover:border-slate-600"
        }
      `}
    >
      <div className="flex items-start justify-between">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5">
            <Bookmark className="w-3 h-3 text-blue-400 flex-shrink-0" />
            {isEditing ? (
              <input
                ref={inputRef}
                type="text"
                value={draftName}
                onClick={(e) => e.stopPropagation()}
                onChange={(e) => setDraftName(e.target.value)}
                onBlur={() => void commitEdit()}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void commitEdit();
                  } else if (e.key === "Escape") {
                    e.preventDefault();
                    cancelEdit();
                  }
                }}
                disabled={isSaving}
                maxLength={255}
                className="flex-1 min-w-0 text-xs font-semibold text-white bg-slate-900/60 border border-blue-500/50 rounded px-1 py-0 focus:outline-none focus:ring-1 focus:ring-blue-500/50 disabled:opacity-50"
              />
            ) : (
              <h3
                onDoubleClick={startEdit}
                title={`${watchlist.name} (double-click to rename)`}
                className="text-xs font-semibold text-white truncate"
              >
                {watchlist.name}
              </h3>
            )}
            {!isEditing && (
              <button
                onClick={startEdit}
                title="Rename watchlist"
                aria-label="Rename watchlist"
                className={`${isSelected ? "" : "opacity-0 "}group-hover:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100 p-px rounded hover:bg-slate-700/50 text-slate-400 hover:text-blue-400 transition-all flex-shrink-0`}
              >
                <Pencil className="w-3 h-3" />
              </button>
            )}
          </div>
          <div className="flex items-center gap-1 mt-0.5">
            <p className="text-[10px] text-slate-400 whitespace-nowrap">
              {watchlist.tickers.length} ticker
              {watchlist.tickers.length !== 1 ? "s" : ""}
            </p>
            <button
              onClick={handleToggleMonitoring}
              disabled={isPillDisabled}
              aria-pressed={
                statusPending || statusFailed
                  ? undefined
                  : coverage === "partial"
                    ? "mixed"
                    : coverage === "all"
              }
              title={
                statusFailed
                  ? "Couldn't load alert status. Click to retry"
                  : statusPending
                    ? "Loading alert status"
                    : toggleFailed
                      ? "Couldn't update alerts. Click to retry"
                      : coverage === "all"
                        ? "Breakout and gap alerts are on. Click to turn off"
                        : coverage === "partial"
                          ? `Monitoring partially enabled (${activeTypes}). Click to enable all`
                          : "Breakout and gap alerts are off. Click to turn on"
              }
              className={`
                flex items-center gap-0.5 px-1 py-px rounded-full border text-[10px] font-medium leading-tight transition-all flex-shrink-0
                ${
                  statusFailed
                    ? "border-red-500/40 text-red-400 hover:bg-red-500/10"
                    : statusPending
                      ? "border-slate-700 text-slate-500"
                      : toggleFailed
                        ? "border-red-500/40 bg-red-500/15 text-red-400 hover:bg-red-500/25"
                        : coverage === "all"
                          ? "border-green-500/40 bg-green-500/15 text-green-400 hover:bg-green-500/25"
                          : coverage === "partial"
                            ? "border-amber-500/40 bg-amber-500/15 text-amber-400 hover:bg-amber-500/25"
                            : "border-slate-600 text-slate-400 hover:border-slate-500 hover:text-slate-200"
                }
                ${isPillDisabled ? "opacity-50 cursor-not-allowed" : ""}
              `}
            >
              <Radio
                className={`w-2.5 h-2.5 ${coverage === "all" ? "animate-pulse" : ""}`}
              />
              {statusFailed
                ? "Alerts ?"
                : statusPending
                  ? "Alerts …"
                  : toggleFailed
                    ? "Retry alerts"
                    : coverage === "all"
                      ? "Alerts on"
                      : coverage === "partial"
                        ? "Alerts partial"
                        : "Alerts off"}
            </button>
          </div>
        </div>
        <button
          onClick={(e) => {
            e.stopPropagation();
            onDelete();
          }}
          title="Delete watchlist"
          aria-label="Delete watchlist"
          className={`${isSelected ? "" : "opacity-0 "}group-hover:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100 p-1 rounded hover:bg-slate-700/50 text-slate-400 hover:text-red-400 transition-all flex-shrink-0`}
        >
          <Trash2 className="w-3 h-3" />
        </button>
      </div>
    </div>
  );
}
