import {
  useEffect,
  useLayoutEffect,
  useRef,
  useCallback,
  useState,
  useMemo,
  memo,
} from "react";
import {
  createChart,
  createTextWatermark,
  createSeriesMarkers,
  CandlestickSeries,
  HistogramSeries,
  LineSeries,
  LineStyle,
  type IChartApi,
  type ISeriesApi,
  type CandlestickData,
  type HistogramData,
  type LineData,
  type Time,
  type LogicalRange,
  type IRange,
  type MouseEventParams,
  type SeriesMarker,
  type LineWidth,
  ColorType,
  CrosshairMode,
} from "lightweight-charts";
import {
  isIntradayChartInterval,
  type ChartCandleDto,
  type ChartInterval,
} from "../api/chart-data.client";
import type { MovingAverageConfig } from "../utils/chart-utils";
import {
  createIntradayTickFormatter,
  formatIntradayCrosshair,
} from "../utils/intraday-time-format";
import {
  computeEMA,
  computeSMA,
  computeRS,
  computeVolumeHeatmapColor,
  toLineData,
  toMarkerData,
  fmt,
  fmtRatio,
  fmtVol,
  ratioPrecision,
} from "../utils/chart-utils";
import {
  getChartColors,
  MA_DEFAULT_COLORS,
  type ChartColorPalette,
} from "../utils/chart-colors";
import { MeasureTool } from "./chart-primitives/MeasureTool";
import { LongPositionTool } from "./chart-primitives/LongPositionTool";
import {
  QuadrantBackground,
  type ChartQuadrant,
  type QuadrantSegment,
} from "./chart-primitives/QuadrantBackground";

export type ChartDrawingTool = "none" | "measure" | "long-position";

// ── Props ─────────────────────────────────────────────────────────────

export interface VolumeConfig {
  show?: boolean;
  heatmap?: boolean;
}

export interface RSBenchmark {
  candles: ChartCandleDto[];
  /** Short label shown in legend/tooltip, e.g. "SPY" or the industry-group name */
  label: string;
  /**
   * Show the larger price-divergence markers (RS new high while price isn't)
   * for this benchmark. Defaults to true for the first benchmark only.
   */
  showDivergence?: boolean;
}

export interface RSConfig {
  /** One RS line per benchmark, all rendered in a single RS sub-pane. */
  benchmarks: RSBenchmark[];
  smaPeriod?: number;
  lookback?: number;
}

export interface QuadrantBackgroundConfig {
  segments: QuadrantSegment[];
  show: boolean;
  onShowChange?: (show: boolean) => void;
}

export interface TimeframeConfig {
  value: ChartInterval;
  onChange: (interval: ChartInterval) => void;
  options?: ChartInterval[];
}

export interface ExtendedHoursSessionControl {
  includeExtendedHours: boolean;
  onIncludeExtendedHoursChange: (value: boolean) => void;
}

export interface LongPositionSummary {
  entry: number;
  stop: number;
  target: number;
  riskReward: number;
  riskAmount: number;
  qty: number;
}

export interface DrawingToolConfig {
  activeTool: ChartDrawingTool;
  onToolChange: (tool: ChartDrawingTool) => void;
  /** Dollar amount at risk for long position sizing. Defaults to 1000. */
  riskAmount?: number;
  onRiskAmountChange?: (amount: number) => void;
  /** Called when the user clicks the "Submit" action on a long position */
  onSubmitLongPosition?: (summary: LongPositionSummary) => void;
}

export interface TechnicalChartPriceLine {
  price: number;
  color: string;
  title: string;
  lineStyle?: LineStyle;
  lineWidth?: LineWidth;
}

function tradingViewChartSymbol(ticker: string, exchange?: string): string {
  const t = ticker.trim();
  if (!t) return "";
  if (t.includes(":")) return t;
  const e = exchange?.trim();
  return e ? `${e}:${t}` : t;
}

export interface TechnicalChartProps {
  candles: ChartCandleDto[];
  ticker?: string;
  /** Used with `ticker` for TradingView deep links (`EXCHANGE:SYMBOL`). */
  exchange?: string;
  movingAverages?: MovingAverageConfig[];
  volume?: VolumeConfig;
  rs?: RSConfig;
  quadrantBackground?: QuadrantBackgroundConfig;
  timeframe?: TimeframeConfig;
  extendedHours?: ExtendedHoursSessionControl;
  drawingTool?: DrawingToolConfig;
  /** Number of bars to show initially. Defaults to all (fitContent). */
  visibleBars?: number;
  showLegend?: boolean;
  showTooltip?: boolean;
  showExport?: boolean;
  showTradingView?: boolean;
  theme?: "dark";
  onLoadMore?: () => void;
  isLoadingMore?: boolean;
  priceLines?: TechnicalChartPriceLine[];
  markers?: SeriesMarker<Time>[];
}

// ── Constants ─────────────────────────────────────────────────────────

const LOAD_MORE_THRESHOLD = 10;

const TIMEFRAME_LABELS: Record<string, string> = {
  "1": "1m",
  "5": "5m",
  "15": "15m",
  "30": "30m",
  "60": "1h",
  D: "D",
  W: "W",
  M: "M",
};

// ── Legend state ──────────────────────────────────────────────────────

interface RSLegendEntry {
  label: string;
  rs: number | null;
  rsSma: number | null;
  color: string;
  smaColor: string;
}

interface LegendData {
  o: number;
  h: number;
  l: number;
  c: number;
  vol: number;
  chg: number;
  chgPct: number;
  mas: { label: string; value: number; color: string }[];
  rsLines: RSLegendEntry[];
}

interface TooltipState {
  x: number;
  y: number;
  data: LegendData;
}

// ── Component ─────────────────────────────────────────────────────────

function TechnicalChartInner({
  candles,
  ticker,
  exchange,
  movingAverages = [],
  volume = { show: true, heatmap: false },
  rs,
  quadrantBackground,
  timeframe,
  extendedHours,
  drawingTool,
  visibleBars,
  showLegend = true,
  showTooltip = true,
  showExport = true,
  showTradingView,
  theme = "dark",
  onLoadMore,
  isLoadingMore = false,
  priceLines = [],
  markers = [],
}: TechnicalChartProps) {
  const C = getChartColors(theme);
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const renderedChartRef = useRef<{
    identity: string;
    firstTime: ChartCandleDto["time"];
  } | null>(null);
  const chartIdentity = `${ticker}|${exchange}|${timeframe?.value}|${extendedHours?.includeExtendedHours}`;
  const chartIdentityRef = useRef(chartIdentity);
  chartIdentityRef.current = chartIdentity;

  // Stable refs for callbacks
  const onLoadMoreRef = useRef(onLoadMore);
  onLoadMoreRef.current = onLoadMore;
  const isLoadingMoreRef = useRef(isLoadingMore);
  isLoadingMoreRef.current = isLoadingMore;

  // Stable refs for config props (avoids effect re-runs on object identity changes)
  const rsRef = useRef(rs);
  rsRef.current = rs;
  const showRsDivergenceKey =
    rs?.benchmarks
      .filter((b) => b.candles.length > 0)
      .some((b, i) => b.showDivergence ?? i === 0) ?? false;
  const volumeRef = useRef(volume);
  volumeRef.current = volume;
  const movingAveragesRef = useRef(movingAverages);
  movingAveragesRef.current = movingAverages;
  const visibleBarsRef = useRef(visibleBars);
  visibleBarsRef.current = visibleBars;
  const priceLinesRef = useRef(priceLines);
  priceLinesRef.current = priceLines;
  const markersRef = useRef(markers);
  markersRef.current = markers;

  // Drawing tool refs
  const measureToolRef = useRef<MeasureTool>(new MeasureTool());
  const longPositionToolRef = useRef<LongPositionTool>(new LongPositionTool());
  const drawingToolRef = useRef(drawingTool);
  drawingToolRef.current = drawingTool;

  // Quadrant background primitive
  const quadrantBackgroundRef = useRef<QuadrantBackground>(
    new QuadrantBackground(),
  );
  const quadrantBackgroundConfigRef = useRef(quadrantBackground);
  quadrantBackgroundConfigRef.current = quadrantBackground;

  // Stable key to detect when data actually changes
  const rsBenchmarkKey =
    rs?.benchmarks.map((b) => `${b.label}:${b.candles.length}`).join("|") ?? "";
  const dataKey = useMemo(() => {
    const first = candles[0];
    const last = candles[candles.length - 1];
    return `${candles.length}-${first?.time}-${last?.close}-${rsBenchmarkKey}`;
  }, [candles, rsBenchmarkKey]);

  // Series refs for crosshair reads
  const csRef = useRef<ISeriesApi<"Candlestick"> | null>(null);
  const vsRef = useRef<ISeriesApi<"Histogram"> | null>(null);
  const maSeriesRefs = useRef<
    { series: ISeriesApi<"Line">; label: string; color: string }[]
  >([]);
  // One entry per RS benchmark line (for crosshair legend reads)
  const rsLineSeriesRefs = useRef<
    {
      lineSeries: ISeriesApi<"Line">;
      smaSeries: ISeriesApi<"Line">;
      label: string;
      color: string;
      smaColor: string;
    }[]
  >([]);
  const rsPaneSeriesRefs = useRef<ISeriesApi<"Line">[]>([]); // all series on RS pane (for cleanup)

  const lastBarLegendRef = useRef<LegendData | null>(null);
  const [legend, setLegend] = useState<LegendData | null>(null);
  const [tooltip, setTooltip] = useState<TooltipState | null>(null);
  const [compactLegend, setCompactLegend] = useState(false);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const observer = new ResizeObserver(([entry]) =>
      setCompactLegend(entry.contentRect.width < COMPACT_LEGEND_MAX_WIDTH),
    );
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  // ── Crosshair handler ────────────────────────────────────────────

  const handleCrosshairMove = useCallback((param: MouseEventParams) => {
    if (!param.time || !csRef.current) {
      setLegend(lastBarLegendRef.current);
      setTooltip(null);
      return;
    }

    const ohlc = param.seriesData.get(csRef.current) as
      | CandlestickData<Time>
      | undefined;
    if (!ohlc) {
      setLegend(lastBarLegendRef.current);
      setTooltip(null);
      return;
    }

    const vol = vsRef.current
      ? ((
          param.seriesData.get(vsRef.current) as HistogramData<Time> | undefined
        )?.value ?? 0)
      : 0;

    const mas: LegendData["mas"] = [];
    for (const m of maSeriesRefs.current) {
      const pt = param.seriesData.get(m.series) as LineData<Time> | undefined;
      if (pt?.value != null)
        mas.push({ label: m.label, value: pt.value, color: m.color });
    }

    const rsLines: RSLegendEntry[] = rsLineSeriesRefs.current.map((r) => ({
      label: r.label,
      color: r.color,
      smaColor: r.smaColor,
      rs:
        (param.seriesData.get(r.lineSeries) as LineData<Time> | undefined)
          ?.value ?? null,
      rsSma:
        (param.seriesData.get(r.smaSeries) as LineData<Time> | undefined)
          ?.value ?? null,
    }));

    const chg = ohlc.close - ohlc.open;
    const data: LegendData = {
      o: ohlc.open,
      h: ohlc.high,
      l: ohlc.low,
      c: ohlc.close,
      vol,
      chg,
      chgPct: ohlc.open ? (chg / ohlc.open) * 100 : 0,
      mas,
      rsLines,
    };
    setLegend(data);

    if (param.point) {
      const containerW = containerRef.current?.clientWidth ?? 800;
      const x =
        param.point.x > containerW - 200
          ? param.point.x - 180
          : param.point.x + 20;
      setTooltip({ x, y: Math.max(8, param.point.y - 80), data });
    } else {
      setTooltip(null);
    }
  }, []);

  // ── Drawing tool: measure drag state ────────────────────────────
  const isMeasureDragging = useRef(false);

  const handleCrosshairMoveForTools = useCallback((param: MouseEventParams) => {
    const chart = chartRef.current;
    const cs = csRef.current;
    if (!chart || !cs || !param.point) return;

    const activeTool = drawingToolRef.current?.activeTool;

    // Measure tool: update rubber-band while dragging
    if (activeTool === "measure" && isMeasureDragging.current) {
      const price = cs.coordinateToPrice(param.point.y as unknown as number);
      const logical = chart
        .timeScale()
        .coordinateToLogical(param.point.x as unknown as number);
      const time = chart
        .timeScale()
        .coordinateToTime(param.point.x as unknown as number);
      if (price !== null && logical !== null) {
        measureToolRef.current.updateDrawing(
          price as number,
          logical as number,
          time ?? ("" as Time),
        );
      }
    }

    // Long position: update hover highlight (even when tool is not active, so handles glow)
    const lpt = longPositionToolRef.current;
    if (lpt.hasPosition && !lpt.isDragging) {
      lpt.updateHover(param.point.y);
    }
  }, []);

  const handleChartClick = useCallback((param: MouseEventParams) => {
    const chart = chartRef.current;
    const cs = csRef.current;
    if (!chart || !cs || !param.point) return;

    const activeTool = drawingToolRef.current?.activeTool;

    // Measure tool: click-to-start, click-to-finish
    if (activeTool === "measure") {
      const price = cs.coordinateToPrice(param.point.y as unknown as number);
      const logical = chart
        .timeScale()
        .coordinateToLogical(param.point.x as unknown as number);
      const time = chart
        .timeScale()
        .coordinateToTime(param.point.x as unknown as number);
      if (price === null || logical === null) return;

      if (!isMeasureDragging.current) {
        measureToolRef.current.clear();
        measureToolRef.current.startDrawing(
          price as number,
          logical as number,
          time ?? ("" as Time),
        );
        isMeasureDragging.current = true;
      } else {
        measureToolRef.current.finishDrawing();
        isMeasureDragging.current = false;
      }
    }

    // Long position: single click places the position, then auto-deactivate tool
    if (activeTool === "long-position") {
      const lpt = longPositionToolRef.current;
      // Don't place a new one if we clicked on an existing handle
      if (lpt.hasPosition && lpt.hoveredHandle) return;

      const price = cs.coordinateToPrice(param.point.y as unknown as number);
      const logical = chart
        .timeScale()
        .coordinateToLogical(param.point.x as unknown as number);
      if (price === null || logical === null) return;

      lpt.place(price as number, logical as number);
      drawingToolRef.current?.onToolChange("none");
    }
  }, []);

  // ── Long position: DOM-level drag for handles ─────────────────────

  const handleContainerMouseDown = useCallback((e: React.MouseEvent) => {
    const lpt = longPositionToolRef.current;
    const chart = chartRef.current;
    if (!lpt.hasPosition || !lpt.hoveredHandle || !chart) return;

    if (lpt.startDrag()) {
      e.preventDefault();
      e.stopPropagation();
      // Freeze chart scrolling/scaling so the pane doesn't move while dragging
      chart.applyOptions({
        handleScroll: false,
        handleScale: false,
      });
    }
  }, []);

  const handleContainerMouseMove = useCallback((e: React.MouseEvent) => {
    const lpt = longPositionToolRef.current;
    const cs = csRef.current;
    if (!lpt.isDragging || !cs) return;

    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;

    const cssY = e.clientY - rect.top;
    const price = cs.coordinateToPrice(cssY as unknown as number);
    if (price !== null) {
      lpt.drag(price as number);
    }
  }, []);

  const handleContainerMouseUp = useCallback(() => {
    const lpt = longPositionToolRef.current;
    const chart = chartRef.current;
    if (lpt.isDragging && chart) {
      // Re-enable chart scrolling/scaling
      chart.applyOptions({
        handleScroll: true,
        handleScale: true,
      });
    }
    lpt.endDrag();
  }, []);

  // ── Load-more handler (with delay guard) ──────────────────────────

  const loadMoreEnabledRef = useRef(false);
  const visibleLogicalRangeRef = useRef<IRange<number> | null>(null);

  const handleVisibleLogicalRangeChange = useCallback(
    (logicalRange: LogicalRange | null) => {
      visibleLogicalRangeRef.current = logicalRange;
      if (!loadMoreEnabledRef.current) return;
      if (!logicalRange || !onLoadMoreRef.current || isLoadingMoreRef.current)
        return;
      if (logicalRange.from < LOAD_MORE_THRESHOLD) {
        onLoadMoreRef.current();
      }
    },
    [],
  );

  // ── Screenshot ───────────────────────────────────────────────────

  const handleScreenshot = useCallback(() => {
    const chart = chartRef.current;
    if (!chart) return;
    const canvas = chart.takeScreenshot();
    const link = document.createElement("a");
    link.download = `${ticker || "chart"}.png`;
    link.href = canvas.toDataURL("image/png");
    link.click();
  }, [ticker]);

  // ── Chart creation (once) ────────────────────────────────────────

  useEffect(() => {
    if (!containerRef.current) return;

    const chart = createChart(containerRef.current, {
      layout: {
        background: { type: ColorType.Solid, color: C.surface },
        textColor: C.text,
        fontFamily: "'JetBrains Mono', monospace",
        fontSize: 10,
        attributionLogo: true,
        panes: { separatorColor: C.border },
      },
      localization: { locale: "en-US" },
      grid: {
        vertLines: { color: C.gridVert },
        horzLines: { color: C.gridHorz },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: {
          color: C.crosshair,
          labelBackgroundColor: C.crosshairLabel,
        },
        horzLine: {
          color: C.crosshair,
          labelBackgroundColor: C.crosshairLabel,
        },
      },
      rightPriceScale: { borderColor: C.border, textColor: C.textMuted },
      timeScale: { borderColor: C.border, timeVisible: false },
      autoSize: true,
    });

    chart
      .timeScale()
      .subscribeVisibleLogicalRangeChange(handleVisibleLogicalRangeChange);
    chart.subscribeCrosshairMove(handleCrosshairMove);
    chart.subscribeCrosshairMove(handleCrosshairMoveForTools);
    chart.subscribeClick(handleChartClick);
    chartRef.current = chart;

    return () => {
      chart
        .timeScale()
        .unsubscribeVisibleLogicalRangeChange(handleVisibleLogicalRangeChange);
      chart.unsubscribeCrosshairMove(handleCrosshairMove);
      chart.unsubscribeCrosshairMove(handleCrosshairMoveForTools);
      chart.unsubscribeClick(handleChartClick);
      chart.remove();
      chartRef.current = null;
      csRef.current = null;
      vsRef.current = null;
      maSeriesRefs.current = [];
      rsLineSeriesRefs.current = [];
    };
  }, [
    C,
    handleVisibleLogicalRangeChange,
    handleCrosshairMove,
    handleCrosshairMoveForTools,
    handleChartClick,
  ]);

  const intradayTimeframe = timeframe
    ? isIntradayChartInterval(timeframe.value)
    : false;

  useEffect(() => {
    chartRef.current?.applyOptions({
      localization: { timeFormatter: formatIntradayCrosshair },
      timeScale: {
        timeVisible: intradayTimeframe,
        tickMarkFormatter: createIntradayTickFormatter(
          candles.map((c) => c.time),
        ),
      },
    });
  }, [intradayTimeframe, candles, C]);

  // ── Watermark ────────────────────────────────────────────────────

  useEffect(() => {
    const chart = chartRef.current;
    if (!chart || !ticker) return;

    const pane = chart.panes()[0];
    if (!pane) return;

    const watermark = createTextWatermark(pane, {
      horzAlign: "center",
      vertAlign: "center",
      lines: [
        {
          text: ticker,
          color: "rgba(148, 163, 184, 0.06)",
          fontSize: 48,
          fontFamily: "'JetBrains Mono', monospace",
          fontStyle: "bold",
        },
      ],
    });

    return () => {
      watermark.detach();
    };
  }, [ticker]);

  // ── Drawing tool sync ─────────────────────────────────────────────

  const activeTool = drawingTool?.activeTool ?? "none";
  const riskAmount = drawingTool?.riskAmount ?? 1000;

  useEffect(() => {
    // Clear measure tool when switching away from it; long position persists
    measureToolRef.current.clear();
    isMeasureDragging.current = false;
  }, [activeTool]);

  useEffect(() => {
    longPositionToolRef.current.setRiskAmount(riskAmount);
  }, [riskAmount]);

  // ── Quadrant background sync (no full chart rebuild) ─────────────
  const quadrantShow = quadrantBackground?.show ?? false;
  const quadrantSegments = quadrantBackground?.segments;
  useEffect(() => {
    quadrantBackgroundRef.current.setSegments(
      quadrantShow && quadrantSegments ? quadrantSegments : [],
    );
  }, [quadrantShow, quadrantSegments]);

  // ── Data update ──────────────────────────────────────────────────
  // Depends on `dataKey` (candle counts) and `C` (theme). Config objects
  // (movingAverages, volume, rs) are read from refs to avoid re-runs
  // caused by unstable object identity from parent renders.

  useEffect(() => {
    const chart = chartRef.current;
    if (!chart || candles.length === 0) return;

    // Disable load-more during rebuild to prevent fitContent() from triggering it
    loadMoreEnabledRef.current = false;

    const currentMAs = movingAveragesRef.current;
    const currentVolume = volumeRef.current;
    const currentRS = rsRef.current;

    const rendered = renderedChartRef.current;
    const prependedBarsCount =
      rendered?.identity === chartIdentityRef.current
        ? candles.findIndex((c) => c.time === rendered.firstTime)
        : -1;
    const savedLogicalRange =
      prependedBarsCount >= 0 ? visibleLogicalRangeRef.current : null;
    renderedChartRef.current = {
      identity: chartIdentityRef.current,
      firstTime: candles[0].time,
    };

    // Collect all series currently on the chart so we can safely remove them.
    // In React 18 Strict Mode, refs may hold stale series from a destroyed chart,
    // so we query the chart directly instead of trusting refs.
    const existingPanes = chart.panes();
    for (let p = existingPanes.length - 1; p >= 0; p--) {
      const paneSeries = existingPanes[p].getSeries();
      for (const s of paneSeries) chart.removeSeries(s);
      if (p > 0) chart.removePane(p);
    }
    rsPaneSeriesRefs.current = [];
    rsLineSeriesRefs.current = [];
    maSeriesRefs.current = [];

    // ── Pane 0: Candlesticks ─────────────────────────────────────
    const cs = chart.addSeries(CandlestickSeries, {
      upColor: C.upBody,
      downColor: C.downBody,
      borderUpColor: C.up,
      borderDownColor: C.down,
      wickUpColor: C.upWick,
      wickDownColor: C.downWick,
    });
    cs.setData(
      candles
        .filter(
          (c) =>
            c.open != null &&
            c.high != null &&
            c.low != null &&
            c.close != null,
        )
        .map((c) => ({
          time: c.time as Time,
          open: c.open,
          high: c.high,
          low: c.low,
          close: c.close,
        })),
    );
    csRef.current = cs;

    // ── Static price lines ─────────────────────────────────────────
    for (const priceLine of priceLinesRef.current) {
      cs.createPriceLine({
        price: priceLine.price,
        color: priceLine.color,
        title: priceLine.title,
        lineStyle: priceLine.lineStyle ?? LineStyle.Dashed,
        lineWidth: priceLine.lineWidth ?? 1,
      });
    }

    // ── Static markers ──────────────────────────────────────────────
    if (markersRef.current.length > 0) {
      const sortedMarkers = [...markersRef.current].sort((a, b) =>
        a.time < b.time ? -1 : a.time > b.time ? 1 : 0,
      );
      createSeriesMarkers(cs, sortedMarkers);
    }

    // ── Attach drawing tool primitives ────────────────────────────
    cs.attachPrimitive(measureToolRef.current);
    cs.attachPrimitive(longPositionToolRef.current);

    // ── Quadrant background bands (behind candles) ─────────────────
    cs.attachPrimitive(quadrantBackgroundRef.current);
    const qbConfig = quadrantBackgroundConfigRef.current;
    quadrantBackgroundRef.current.setSegments(
      qbConfig?.show ? qbConfig.segments : [],
    );

    // ── Moving averages (pane 0) ─────────────────────────────────
    const closes = candles.map((c) => c.close);
    const maConfigs: {
      values: (number | null)[];
      color: string;
      label: string;
    }[] = [];

    currentMAs.forEach((ma, idx) => {
      const values =
        ma.type === "EMA"
          ? computeEMA(closes, ma.length)
          : computeSMA(closes, ma.length);
      const color =
        ma.color || MA_DEFAULT_COLORS[idx % MA_DEFAULT_COLORS.length];
      const label = `${ma.type} ${ma.length}`;
      maConfigs.push({ values, color, label });

      const ls = chart.addSeries(LineSeries, {
        color,
        lineWidth: 1,
        priceLineVisible: false,
        lastValueVisible: false,
        crosshairMarkerVisible: false,
      });
      ls.setData(toLineData(candles, values));
      maSeriesRefs.current.push({ series: ls, label, color });
    });

    // ── Volume (pane 0, secondary scale) ─────────────────────────
    const showVolume = currentVolume.show !== false;
    if (showVolume) {
      const vs = chart.addSeries(HistogramSeries, {
        priceFormat: { type: "volume" },
        priceScaleId: "vol",
        lastValueVisible: false,
        priceLineVisible: false,
      });
      chart
        .priceScale("vol")
        .applyOptions({ scaleMargins: { top: 0.75, bottom: 0 } });

      const maxVol = Math.max(...candles.map((c) => c.volume ?? 0));
      vs.setData(
        candles
          .filter((c) => c.volume != null)
          .map((c) => {
            const isUp = c.close >= c.open;
            const color = currentVolume.heatmap
              ? computeVolumeHeatmapColor(c.volume, maxVol, isUp)
              : isUp
                ? C.volumeUp
                : C.volumeDown;
            return { time: c.time as Time, value: c.volume, color };
          }),
      );
      vsRef.current = vs;
    } else {
      vsRef.current = null;
    }

    // ── Pane 1: RS sub-chart (optional, one line per benchmark) ──
    const rsBenchmarks =
      currentRS?.benchmarks.filter((b) => b.candles.length > 0) ?? [];
    if (rsBenchmarks.length > 0) {
      const smaPeriod = currentRS!.smaPeriod ?? 50;
      const lookback = currentRS!.lookback ?? 52;

      rsBenchmarks.forEach((benchmark, bIdx) => {
        const isPrimary = bIdx === 0;
        const scaleId = isPrimary ? undefined : `rs-${bIdx}`;
        const lineColor = isPrimary ? C.rsLine : C.rsLine2;
        const smaColor = isPrimary ? C.rsSma : C.rsSma2;
        const showDivergence = benchmark.showDivergence ?? isPrimary;

        const rsResult = computeRS(
          candles,
          benchmark.candles,
          smaPeriod,
          lookback,
        );

        const ratioDecimals = ratioPrecision(
          rsResult.rsLine.filter((v): v is number => v !== null).pop(),
        );
        const ratioPriceFormat = {
          type: "price" as const,
          precision: ratioDecimals,
          minMove: 10 ** -ratioDecimals,
        };

        // RS line
        const rsLineSeries = chart.addSeries(
          LineSeries,
          {
            color: lineColor,
            lineWidth: 2,
            priceScaleId: scaleId,
            priceFormat: ratioPriceFormat,
            priceLineVisible: false,
            lastValueVisible: false,
            crosshairMarkerVisible: true,
            crosshairMarkerRadius: 3,
            crosshairMarkerBorderColor: lineColor,
            crosshairMarkerBackgroundColor: C.surface,
          },
          1,
        );
        rsLineSeries.setData(toLineData(candles, rsResult.rsLine));
        rsPaneSeriesRefs.current.push(rsLineSeries);

        // RS SMA
        const rsSmaSeries = chart.addSeries(
          LineSeries,
          {
            color: smaColor,
            lineWidth: 1,
            priceScaleId: scaleId,
            priceFormat: ratioPriceFormat,
            priceLineVisible: false,
            lastValueVisible: false,
            crosshairMarkerVisible: false,
          },
          1,
        );
        rsSmaSeries.setData(toLineData(candles, rsResult.rsSma));
        rsPaneSeriesRefs.current.push(rsSmaSeries);

        rsLineSeriesRefs.current.push({
          lineSeries: rsLineSeries,
          smaSeries: rsSmaSeries,
          label: benchmark.label,
          color: lineColor,
          smaColor,
        });

        // New high dots (exclude divergence indices when divergence is shown,
        // so the two markers don't stack on the same point)
        const highMarkerIdx = [...rsResult.newHighIndices].filter(
          (idx) => !(showDivergence && rsResult.divergenceIndices.has(idx)),
        );
        if (highMarkerIdx.length > 0) {
          const highSeries = chart.addSeries(
            LineSeries,
            {
              color: C.rsNewHigh,
              priceScaleId: scaleId,
              lineVisible: false,
              pointMarkersVisible: true,
              pointMarkersRadius: 4,
              priceLineVisible: false,
              lastValueVisible: false,
              crosshairMarkerVisible: false,
            },
            1,
          );
          highSeries.setData(
            toMarkerData(candles, rsResult.rsLine, highMarkerIdx),
          );
          rsPaneSeriesRefs.current.push(highSeries);
        }

        // New low dots
        if (rsResult.newLowIndices.size > 0) {
          const lowSeries = chart.addSeries(
            LineSeries,
            {
              color: C.rsNewLow,
              priceScaleId: scaleId,
              lineVisible: false,
              pointMarkersVisible: true,
              pointMarkersRadius: 4,
              priceLineVisible: false,
              lastValueVisible: false,
              crosshairMarkerVisible: false,
            },
            1,
          );
          lowSeries.setData(
            toMarkerData(candles, rsResult.rsLine, [...rsResult.newLowIndices]),
          );
          rsPaneSeriesRefs.current.push(lowSeries);
        }

        // Divergence markers: RS new high while price is not (the early signal).
        // Larger, distinct color so it stands out from plain RS new highs.
        if (showDivergence && rsResult.divergenceIndices.size > 0) {
          const divSeries = chart.addSeries(
            LineSeries,
            {
              color: C.rsDivergence,
              priceScaleId: scaleId,
              lineVisible: false,
              pointMarkersVisible: true,
              pointMarkersRadius: 6,
              priceLineVisible: false,
              lastValueVisible: false,
              crosshairMarkerVisible: false,
            },
            1,
          );
          divSeries.setData(
            toMarkerData(candles, rsResult.rsLine, [
              ...rsResult.divergenceIndices,
            ]),
          );
          rsPaneSeriesRefs.current.push(divSeries);
        }

        if (scaleId) {
          chart
            .priceScale(scaleId, 1)
            .applyOptions({ scaleMargins: { top: 0.1, bottom: 0.1 } });
        }
      });

      // Pane sizing: 3:1 ratio
      chart.panes()[0].setStretchFactor(3);
      chart.panes()[1].setStretchFactor(1);

      // RS pane watermark (per-line labels live in the legend)
      const rsPane = chart.panes()[1];
      if (rsPane) {
        createTextWatermark(rsPane, {
          horzAlign: "center",
          vertAlign: "center",
          lines: [
            {
              text: "RS",
              color: "rgba(148, 163, 184, 0.08)",
              fontSize: 20,
              fontFamily: "'JetBrains Mono', monospace",
              fontStyle: "",
            },
          ],
        });
      }

      // RS pane price scale margins
      chart.priceScale("right", 1).applyOptions({
        scaleMargins: { top: 0.1, bottom: 0.1 },
      });
    }

    // ── Set initial legend to last bar ────────────────────────────
    const lc = candles[candles.length - 1];
    const lChg = lc.close - lc.open;
    const lastLegend: LegendData = {
      o: lc.open,
      h: lc.high,
      l: lc.low,
      c: lc.close,
      vol: lc.volume,
      chg: lChg,
      chgPct: lc.open ? (lChg / lc.open) * 100 : 0,
      mas: maConfigs.map(({ label, color, values }) => ({
        label,
        color,
        value: values.filter((v): v is number => v !== null).pop() ?? 0,
      })),
      rsLines: rsBenchmarks.map((benchmark, bIdx) => {
        const rsResult = computeRS(
          candles,
          benchmark.candles,
          currentRS!.smaPeriod ?? 50,
          currentRS!.lookback ?? 52,
        );
        return {
          label: benchmark.label,
          color: bIdx === 0 ? C.rsLine : C.rsLine2,
          smaColor: bIdx === 0 ? C.rsSma : C.rsSma2,
          rs:
            rsResult.rsLine.filter((v): v is number => v !== null).pop() ??
            null,
          rsSma:
            rsResult.rsSma.filter((v): v is number => v !== null).pop() ?? null,
        };
      }),
    };
    lastBarLegendRef.current = lastLegend;
    setLegend(lastLegend);

    // ── Scroll position ──────────────────────────────────────────
    let requestedLogicalRange: IRange<number> | null = null;
    if (savedLogicalRange) {
      requestedLogicalRange = {
        from: savedLogicalRange.from + prependedBarsCount,
        to: savedLogicalRange.to + prependedBarsCount,
      };
    } else if (
      visibleBarsRef.current &&
      candles.length > visibleBarsRef.current
    ) {
      requestedLogicalRange = {
        from: candles.length - visibleBarsRef.current,
        to: candles.length,
      };
    }
    if (requestedLogicalRange) {
      chart.timeScale().setVisibleLogicalRange(requestedLogicalRange);
    } else {
      chart.timeScale().fitContent();
    }
    visibleLogicalRangeRef.current = requestedLogicalRange;

    // Re-enable load-more after a delay so fitContent/setVisibleLogicalRange
    // doesn't immediately trigger it
    const enableTimer = window.setTimeout(() => {
      loadMoreEnabledRef.current = true;
    }, 500);
    return () => {
      window.clearTimeout(enableTimer);
      loadMoreEnabledRef.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dataKey, C]);

  // ── Render ───────────────────────────────────────────────────────

  const isUp = legend ? legend.c >= legend.o : true;
  const clr = isUp ? C.up : C.down;

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        width: "100%",
        height: "100%",
        minHeight: 0,
      }}
    >
      {(timeframe ||
        showExport ||
        showTradingView ||
        drawingTool ||
        extendedHours ||
        quadrantBackground?.onShowChange) && (
        <ChartToolbar
          timeframe={timeframe}
          extendedHours={extendedHours}
          quadrantBackground={quadrantBackground}
          showExport={showExport}
          showTradingView={showTradingView}
          ticker={ticker}
          exchange={exchange}
          onScreenshot={handleScreenshot}
          drawingTool={drawingTool}
          onClearLongPosition={
            longPositionToolRef.current.hasPosition
              ? () => longPositionToolRef.current.clear()
              : undefined
          }
          onSubmitLongPosition={
            longPositionToolRef.current.hasPosition &&
            drawingTool?.onSubmitLongPosition
              ? () => {
                  const s = longPositionToolRef.current.state;
                  if (!s) return;
                  const riskPerShare = Math.abs(s.entry - s.stop);
                  const rewardPerShare = Math.abs(s.target - s.entry);
                  drawingTool!.onSubmitLongPosition!({
                    entry: s.entry,
                    stop: s.stop,
                    target: s.target,
                    riskReward:
                      riskPerShare > 0 ? rewardPerShare / riskPerShare : 0,
                    riskAmount: s.riskAmount,
                    qty:
                      riskPerShare > 0
                        ? Math.floor(s.riskAmount / riskPerShare)
                        : 0,
                  });
                }
              : undefined
          }
          colors={C}
        />
      )}
      <div
        style={{
          position: "relative",
          flex: 1,
          minHeight: 0,
          minWidth: 0,
          width: "100%",
        }}
        onMouseDown={handleContainerMouseDown}
        onMouseMove={handleContainerMouseMove}
        onMouseUp={handleContainerMouseUp}
        onMouseLeave={handleContainerMouseUp}
      >
        <div ref={containerRef} style={{ width: "100%", height: "100%" }} />
        {showLegend && legend && (
          <ChartLegend
            legend={legend}
            clr={clr}
            colors={C}
            compact={compactLegend}
            showRsDivergenceKey={showRsDivergenceKey}
          />
        )}
        {showTooltip && tooltip && (
          <ChartTooltip tooltip={tooltip} colors={C} />
        )}
        {showLegend &&
          quadrantBackground?.show &&
          quadrantBackground.segments.length > 0 && (
            <QuadrantLegend compact={compactLegend} />
          )}
      </div>
    </div>
  );
}

export const TechnicalChart = memo(TechnicalChartInner);

// ── Sub-components ────────────────────────────────────────────────────

const QUADRANT_LEGEND_ITEMS: { label: ChartQuadrant; color: string }[] = [
  { label: "Leading", color: "#10b981" },
  { label: "Improving", color: "#3b82f6" },
  { label: "Weakening", color: "#f59e0b" },
  { label: "Lagging", color: "#ef4444" },
];

function QuadrantLegend({ compact }: { compact: boolean }) {
  return (
    <div
      style={{
        position: "absolute",
        bottom: 34,
        left: 48,
        zIndex: 10,
        pointerEvents: "none",
        display: "flex",
        flexWrap: compact ? "nowrap" : "wrap",
        gap: "4px 10px",
        fontFamily: "'JetBrains Mono', monospace",
        fontSize: 9,
        background: "rgba(15, 23, 42, 0.6)",
        border: "1px solid rgba(51, 65, 85, 0.4)",
        borderRadius: 6,
        padding: "4px 8px",
      }}
    >
      {!compact && (
        <span style={{ color: "rgba(148, 163, 184, 0.7)" }}>Group RRG</span>
      )}
      {QUADRANT_LEGEND_ITEMS.map((item) => (
        <span
          key={item.label}
          style={{ display: "flex", alignItems: "center", gap: 4 }}
        >
          <span
            style={{
              width: 8,
              height: 8,
              borderRadius: 2,
              background: item.color,
              opacity: 0.6,
            }}
          />
          {!compact && (
            <span style={{ color: "rgba(148, 163, 184, 0.85)" }}>
              {item.label}
            </span>
          )}
        </span>
      ))}
    </div>
  );
}

const COMPACT_LEGEND_MAX_WIDTH = 480;

function ChartLegend({
  legend,
  clr,
  colors: C,
  compact,
  showRsDivergenceKey,
}: {
  legend: LegendData;
  clr: string;
  colors: ChartColorPalette;
  compact: boolean;
  showRsDivergenceKey: boolean;
}) {
  return (
    <div
      style={{
        position: "absolute",
        top: 8,
        left: 8,
        zIndex: 10,
        pointerEvents: "none",
        fontFamily: "'JetBrains Mono', monospace",
        fontSize: 11,
        lineHeight: "18px",
        display: "flex",
        flexDirection: "column",
        gap: 2,
        background: "rgba(0, 0, 0, 0.55)",
        padding: "4px 8px",
        borderRadius: 6,
        border: `1px solid ${C.border}`,
        maxWidth: "calc(100% - 72px)",
      }}
    >
      <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
        {!compact && (
          <>
            <span style={{ color: C.textMuted }}>O</span>
            <span style={{ color: clr }}>{fmt(legend.o)}</span>
            <span style={{ color: C.textMuted }}>H</span>
            <span style={{ color: clr }}>{fmt(legend.h)}</span>
            <span style={{ color: C.textMuted }}>L</span>
            <span style={{ color: clr }}>{fmt(legend.l)}</span>
          </>
        )}
        <span style={{ color: C.textMuted }}>C</span>
        <span style={{ color: clr }}>{fmt(legend.c)}</span>
        <span style={{ color: clr }}>
          {legend.chg >= 0 ? "+" : ""}
          {fmt(legend.chg)} ({legend.chgPct >= 0 ? "+" : ""}
          {legend.chgPct.toFixed(2)}%)
        </span>
      </div>
      {!compact && legend.vol > 0 && (
        <div style={{ display: "flex", gap: "6px" }}>
          <span style={{ color: C.textMuted }}>Vol</span>
          <span style={{ color: C.text }}>{fmtVol(legend.vol)}</span>
        </div>
      )}
      {legend.mas.length > 0 && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
          {legend.mas.map((m) => (
            <span key={m.label}>
              <span style={{ color: m.color, opacity: 0.7 }}>{m.label}</span>{" "}
              <span style={{ color: m.color }}>{fmt(m.value)}</span>
            </span>
          ))}
        </div>
      )}
      {legend.rsLines.map((r) =>
        r.rs != null ? (
          <div
            key={r.label}
            style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}
          >
            <span>
              <span style={{ color: r.color, opacity: 0.7 }}>
                RS vs {r.label}
              </span>{" "}
              <span style={{ color: r.color }}>{fmtRatio(r.rs)}</span>
            </span>
            {r.rsSma != null && (
              <span>
                <span style={{ color: r.smaColor, opacity: 0.7 }}>SMA</span>{" "}
                <span style={{ color: r.smaColor }}>{fmtRatio(r.rsSma)}</span>
              </span>
            )}
          </div>
        ) : null,
      )}
      {!compact && legend.rsLines.some((r) => r.rs != null) && (
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: "8px",
            color: C.textMuted,
          }}
        >
          <span>
            <span style={{ color: C.rsNewHigh }}>●</span> RS new high
          </span>
          <span>
            <span style={{ color: C.rsNewLow }}>●</span> RS new low
          </span>
          {showRsDivergenceKey && (
            <span>
              <span style={{ color: C.rsDivergence }}>●</span> RS new high,
              price not
            </span>
          )}
        </div>
      )}
    </div>
  );
}

const TOOLTIP_EDGE_GAP = 4;

function ChartTooltip({
  tooltip,
  colors: C,
}: {
  tooltip: TooltipState;
  colors: ChartColorPalette;
}) {
  const d = tooltip.data;
  const isUp = d.c >= d.o;
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    const container = el?.parentElement;
    if (!el || !container) return;
    const maxLeft = container.clientWidth - el.offsetWidth - TOOLTIP_EDGE_GAP;
    el.style.left = `${Math.max(TOOLTIP_EDGE_GAP, Math.min(tooltip.x, maxLeft))}px`;
  }, [tooltip]);
  return (
    <div
      ref={ref}
      style={{
        position: "absolute",
        top: tooltip.y,
        maxWidth: `calc(100% - ${2 * TOOLTIP_EDGE_GAP}px)`,
        zIndex: 20,
        pointerEvents: "none",
        background: "rgba(15, 23, 42, 0.92)",
        border: "1px solid rgba(51, 65, 85, 0.6)",
        borderRadius: 8,
        padding: "8px 10px",
        fontFamily: "'JetBrains Mono', monospace",
        fontSize: 10,
        lineHeight: "15px",
        backdropFilter: "blur(8px)",
        minWidth: 140,
      }}
    >
      <div
        style={{
          color: isUp ? C.up : C.down,
          fontWeight: 600,
          marginBottom: 3,
        }}
      >
        {fmt(d.c)}{" "}
        <span style={{ fontWeight: 400 }}>
          ({d.chgPct >= 0 ? "+" : ""}
          {d.chgPct.toFixed(2)}%)
        </span>
      </div>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "auto 1fr",
          gap: "1px 8px",
          color: C.text,
        }}
      >
        <span style={{ color: C.textMuted }}>O</span>
        <span>{fmt(d.o)}</span>
        <span style={{ color: C.textMuted }}>H</span>
        <span>{fmt(d.h)}</span>
        <span style={{ color: C.textMuted }}>L</span>
        <span>{fmt(d.l)}</span>
        <span style={{ color: C.textMuted }}>Vol</span>
        <span>{fmtVol(d.vol)}</span>
      </div>
      {d.mas.length > 0 && (
        <div
          style={{
            marginTop: 4,
            borderTop: "1px solid rgba(51,65,85,0.4)",
            paddingTop: 4,
            display: "flex",
            flexDirection: "column",
            gap: 1,
          }}
        >
          {d.mas.map((m) => (
            <div
              key={m.label}
              style={{
                display: "flex",
                justifyContent: "space-between",
                gap: 8,
              }}
            >
              <span style={{ color: m.color, opacity: 0.7 }}>{m.label}</span>
              <span style={{ color: m.color }}>{fmt(m.value)}</span>
            </div>
          ))}
        </div>
      )}
      {d.rsLines.some((r) => r.rs != null) && (
        <div
          style={{
            marginTop: 4,
            borderTop: "1px solid rgba(51,65,85,0.4)",
            paddingTop: 4,
            display: "flex",
            flexDirection: "column",
            gap: 1,
          }}
        >
          {d.rsLines.map((r) =>
            r.rs != null ? (
              <div
                key={r.label}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  gap: 8,
                }}
              >
                <span style={{ color: r.color, opacity: 0.7 }}>
                  RS vs {r.label}
                </span>
                <span style={{ color: r.color }}>{fmtRatio(r.rs)}</span>
              </div>
            ) : null,
          )}
        </div>
      )}
    </div>
  );
}

const DRAWING_TOOLS: { id: ChartDrawingTool; label: string; title: string }[] =
  [
    {
      id: "measure",
      label: "Measure",
      title: "Measure: click start, click end",
    },
    {
      id: "long-position",
      label: "Long",
      title: "Long Position: click to place, then drag handles",
    },
  ];

function ChartToolbar({
  timeframe,
  extendedHours,
  quadrantBackground,
  showExport,
  showTradingView,
  ticker,
  exchange,
  onScreenshot,
  drawingTool,
  onClearLongPosition,
  onSubmitLongPosition,
  colors: C,
}: {
  timeframe?: TimeframeConfig;
  extendedHours?: ExtendedHoursSessionControl;
  quadrantBackground?: QuadrantBackgroundConfig;
  showExport?: boolean;
  showTradingView?: boolean;
  ticker?: string;
  exchange?: string;
  onScreenshot: () => void;
  drawingTool?: DrawingToolConfig;
  onClearLongPosition?: () => void;
  onSubmitLongPosition?: () => void;
  colors: ChartColorPalette;
}) {
  return (
    <div
      style={{
        flexShrink: 0,
        width: "100%",
        display: "flex",
        flexWrap: "wrap",
        gap: 6,
        alignItems: "center",
        justifyContent: "flex-end",
        padding: "6px 8px",
        borderBottom: `1px solid ${C.border}`,
        background: "rgba(15, 23, 42, 0.85)",
        boxSizing: "border-box",
      }}
    >
      {quadrantBackground?.onShowChange && (
        <button
          type="button"
          onClick={() =>
            quadrantBackground.onShowChange?.(!quadrantBackground.show)
          }
          title={
            quadrantBackground.show
              ? "Industry-group RRG quadrant background on. Click to hide."
              : "Show the industry-group RRG quadrant as a chart background."
          }
          style={{
            padding: "3px 8px",
            fontSize: 10,
            fontFamily: "'JetBrains Mono', monospace",
            borderRadius: 4,
            border: `1px solid ${quadrantBackground.show ? "rgba(59,130,246,0.5)" : "rgba(51,65,85,0.5)"}`,
            cursor: "pointer",
            background: quadrantBackground.show
              ? "rgba(59,130,246,0.15)"
              : "rgba(15,23,42,0.7)",
            color: quadrantBackground.show ? "#93c5fd" : C.textMuted,
            transition: "all 150ms",
          }}
        >
          Group
        </button>
      )}
      {/* Drawing tools */}
      {drawingTool &&
        DRAWING_TOOLS.map((tool) => {
          const isActive = drawingTool.activeTool === tool.id;
          return (
            <button
              key={tool.id}
              onClick={() =>
                drawingTool.onToolChange(isActive ? "none" : tool.id)
              }
              title={tool.title}
              style={{
                padding: "3px 8px",
                fontSize: 10,
                fontFamily: "'JetBrains Mono', monospace",
                borderRadius: 4,
                border: `1px solid ${isActive ? "rgba(59,130,246,0.6)" : "rgba(51,65,85,0.5)"}`,
                cursor: "pointer",
                background: isActive
                  ? "rgba(59,130,246,0.2)"
                  : "rgba(15,23,42,0.7)",
                color: isActive ? "#60a5fa" : C.textMuted,
                transition: "all 150ms",
              }}
            >
              {tool.label}
            </button>
          );
        })}
      {onSubmitLongPosition && (
        <button
          onClick={onSubmitLongPosition}
          title="Submit long position order"
          style={{
            padding: "3px 8px",
            fontSize: 10,
            fontFamily: "'JetBrains Mono', monospace",
            borderRadius: 4,
            border: "1px solid rgba(34,197,94,0.6)",
            cursor: "pointer",
            background: "rgba(34,197,94,0.15)",
            color: "#22c55e",
            fontWeight: 600,
            transition: "all 150ms",
          }}
        >
          Submit
        </button>
      )}
      {onClearLongPosition && (
        <button
          onClick={onClearLongPosition}
          title="Clear long position"
          style={{
            padding: "3px 6px",
            fontSize: 10,
            fontFamily: "'JetBrains Mono', monospace",
            borderRadius: 4,
            border: "1px solid rgba(239,68,68,0.4)",
            cursor: "pointer",
            background: "rgba(239,68,68,0.1)",
            color: "#ef4444",
            transition: "all 150ms",
          }}
        >
          Clear
        </button>
      )}
      {drawingTool && timeframe && (
        <div
          style={{
            width: 1,
            height: 16,
            background: "rgba(51,65,85,0.5)",
            margin: "0 4px",
          }}
        />
      )}
      {timeframe &&
        (timeframe.options ?? ["D", "W", "M"]).map((tf) => (
          <button
            key={tf}
            onClick={() => timeframe.onChange(tf)}
            style={{
              padding: "3px 8px",
              fontSize: 10,
              fontFamily: "'JetBrains Mono', monospace",
              borderRadius: 4,
              border: "1px solid rgba(51,65,85,0.5)",
              cursor: "pointer",
              background:
                timeframe.value === tf
                  ? "rgba(59,130,246,0.2)"
                  : "rgba(15,23,42,0.7)",
              color: timeframe.value === tf ? C.up : C.text,
              transition: "all 150ms",
            }}
          >
            {TIMEFRAME_LABELS[tf] ?? tf}
          </button>
        ))}
      {extendedHours &&
        timeframe &&
        isIntradayChartInterval(timeframe.value) && (
          <>
            <div
              style={{
                width: 1,
                height: 16,
                background: "rgba(51,65,85,0.5)",
                margin: "0 4px",
              }}
            />
            <button
              type="button"
              onClick={() =>
                extendedHours.onIncludeExtendedHoursChange(
                  !extendedHours.includeExtendedHours,
                )
              }
              title={
                extendedHours.includeExtendedHours
                  ? "Including pre-market and post-market bars (Yahoo). Click for regular session only."
                  : "Regular session only. Click to include pre-market and post-market bars."
              }
              style={{
                padding: "3px 8px",
                fontSize: 10,
                fontFamily: "'JetBrains Mono', monospace",
                borderRadius: 4,
                border: `1px solid ${extendedHours.includeExtendedHours ? "rgba(59,130,246,0.5)" : "rgba(51,65,85,0.5)"}`,
                cursor: "pointer",
                background: extendedHours.includeExtendedHours
                  ? "rgba(59,130,246,0.15)"
                  : "rgba(15,23,42,0.7)",
                color: extendedHours.includeExtendedHours ? "#93c5fd" : C.text,
                transition: "all 150ms",
              }}
            >
              {extendedHours.includeExtendedHours ? "Pre/Post" : "RTH"}
            </button>
          </>
        )}
      {timeframe && (showExport || (showTradingView && ticker)) && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 6,
            flexShrink: 0,
          }}
        >
          <div
            style={{
              width: 1,
              height: 16,
              background: "rgba(51,65,85,0.5)",
              margin: "0 4px",
            }}
          />
          {showTradingView && ticker && (
            <button
              type="button"
              onClick={() => {
                const symbol = tradingViewChartSymbol(ticker, exchange);
                window.open(
                  `https://www.tradingview.com/chart/?symbol=${encodeURIComponent(symbol)}`,
                  "_blank",
                  "noopener,noreferrer",
                );
              }}
              style={{
                padding: "3px 8px",
                fontSize: 10,
                fontFamily: "'JetBrains Mono', monospace",
                borderRadius: 4,
                border: "1px solid rgba(51,65,85,0.5)",
                background: "rgba(15,23,42,0.7)",
                color: C.text,
                cursor: "pointer",
              }}
              title={`Open ${tradingViewChartSymbol(ticker, exchange)} on TradingView`}
            >
              TV
            </button>
          )}
          {showExport && (
            <button
              onClick={onScreenshot}
              style={{
                padding: "3px 8px",
                fontSize: 10,
                fontFamily: "'JetBrains Mono', monospace",
                borderRadius: 4,
                border: "1px solid rgba(51,65,85,0.5)",
                background: "rgba(15,23,42,0.7)",
                color: C.text,
                cursor: "pointer",
              }}
              title="Download chart as PNG"
            >
              PNG
            </button>
          )}
        </div>
      )}
    </div>
  );
}
