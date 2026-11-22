import { useEffect, useMemo, useRef } from "react";
import {
  createGameLog,
  GAME_LOG_LINE_MS,
  GAME_LOG_MAX_LINES,
  type GameLog,
  type GameLogEntry,
  type GameLogLine,
  type GameLogSizeChange,
} from "../log/createGameLog.js";
import type { SettingsRegistry } from "../settings/registry.js";

export interface GameLogController {
  print(entry: GameLogEntry): GameLogLine;
  setBusy(busy: boolean): void;
  setOpen(open: boolean): void;
  isOpen(): boolean;
  minimize(): void;
  isMinimized(): boolean;
  /** Internal: binds mounted DOM instance to controller. */
  _attach(instance: GameLog | null): void;
}

export function useGameLog(): GameLogController {
  const instanceRef = useRef<GameLog | null>(null);
  const pendingRef = useRef<Array<{ entry: GameLogEntry; proxy: { target: GameLogLine | null; removed: boolean } }>>([]);

  return useMemo<GameLogController>(
    () => ({
      print(entry: GameLogEntry): GameLogLine {
        if (instanceRef.current) {
          return instanceRef.current.print(entry);
        }
        const proxy: { target: GameLogLine | null; removed: boolean } = {
          target: null,
          removed: false,
        };
        let latest = entry;
        pendingRef.current.push({ entry: latest, proxy });
        return {
          update(next) {
            if (proxy.target) {
              proxy.target.update(next);
            } else {
              latest = next;
              const item = pendingRef.current.find((entryItem) => entryItem.proxy === proxy);
              if (item) item.entry = next;
            }
          },
          focusAction() {
            proxy.target?.focusAction();
          },
          remove() {
            proxy.removed = true;
            proxy.target?.remove();
          },
          isRemoved: () => proxy.removed || (proxy.target?.isRemoved?.() ?? false),
        };
      },
      setBusy(busy: boolean) {
        instanceRef.current?.setBusy(busy);
      },
      setOpen(open: boolean) {
        instanceRef.current?.setOpen(open);
      },
      isOpen: () => instanceRef.current?.isOpen() ?? false,
      minimize() {
        instanceRef.current?.minimize();
      },
      isMinimized: () => instanceRef.current?.isMinimized() ?? false,
      _attach(instance: GameLog | null) {
        instanceRef.current = instance;
        if (instance && pendingRef.current.length > 0) {
          const queued = pendingRef.current.splice(0, pendingRef.current.length);
          for (const item of queued) {
            if (!item.proxy.removed) {
              item.proxy.target = instance.print(item.entry);
            }
          }
        }
      },
    }),
    [],
  );
}

export interface GameLogOverlayProps {
  controller: GameLogController;
  /** Optional FOSS Earth settings registry; when omitted, `lineDurationMs` and `maxLines` are used directly. */
  settings?: SettingsRegistry;
  lineDurationMs?: number;
  maxLines?: number;
  align?: "center" | "left";
  ariaLabel?: string;
  onSize?: (change: GameLogSizeChange) => void;
  className?: string;
}

export function GameLogOverlay({
  controller,
  settings,
  lineDurationMs = GAME_LOG_LINE_MS,
  maxLines = GAME_LOG_MAX_LINES,
  align = "center",
  ariaLabel,
  onSize,
  className,
}: GameLogOverlayProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const onSizeRef = useRef(onSize);
  onSizeRef.current = onSize;

  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    const effectiveSettings =
      settings ??
      ({
        get(id: string) {
          if (id === "interface.log.lineDuration") return lineDurationMs / 1000;
          if (id === "interface.log.maxLines") return maxLines;
          return undefined;
        },
      } as unknown as SettingsRegistry);

    const log = createGameLog(effectiveSettings, {
      element: el,
      copy: (text) =>
        typeof navigator !== "undefined" && navigator.clipboard?.writeText
          ? navigator.clipboard.writeText(text)
          : Promise.reject(new Error("Clipboard unavailable")),
      onSize: (change) => onSizeRef.current?.(change),
      viewportHeight: () => (typeof window !== "undefined" ? window.innerHeight : 800),
      isCentered: () => align === "center",
      timers: {
        set: (work, ms) => globalThis.setTimeout(work, ms),
        clear: (timer) => {
          if (timer !== undefined) globalThis.clearTimeout(timer as ReturnType<typeof setTimeout>);
        },
      },
    });
    if (ariaLabel) el.setAttribute("aria-label", ariaLabel);
    if (align === "center") el.setAttribute("data-align", "center");
    else el.removeAttribute("data-align");
    if (className) {
      for (const cls of className.split(/\s+/).filter(Boolean)) {
        el.classList.add(cls);
      }
    }
    controller._attach(log);
    return () => {
      controller._attach(null);
      log.destroy();
    };
  }, [controller, settings, lineDurationMs, maxLines, align, ariaLabel, className]);

  return <div ref={hostRef} />;
}
