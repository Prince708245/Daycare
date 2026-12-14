import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { GripVertical } from 'lucide-react';
import {
  ActivitySegment,
  AppSettings,
  SECTOR_ORDER,
  SECTORS,
  SectorId,
} from '../types';
import {
  clampMin,
  createId,
  findBestDropSlot,
  formatDuration,
  formatHourLabel,
  formatTimeRange,
  getNextAvailableSlot,
  getResizeBounds,
  MIN_BLOCK_MINUTES,
  snapMinutes,
} from '../utils/time';

interface TimetableBoardProps {
  segments: ActivitySegment[];
  settings: AppSettings;
  nowFloatMin: number;
  onAddSegment: (segment: ActivitySegment) => void;
  onUpdateSegment: (segment: ActivitySegment) => void;
  onSelectSegment: (segment: ActivitySegment) => void;
  onNotify: (message: string) => void;
}

const PX_PER_HOUR = 64;
const PX_PER_MIN = PX_PER_HOUR / 60;
const DEFAULT_DROP_DURATION = 60;

type DragMode =
  | {
      type: 'palette';
      sectorId: SectorId;
      durationMin: number;
      startX: number;
      startY: number;
      clientX: number;
      clientY: number;
      hasMoved: boolean;
      preview: { startMin: number; endMin: number } | null;
    }
  | {
      type: 'move';
      segment: ActivitySegment;
      grabOffsetMin: number;
      startX: number;
      startY: number;
      hasMoved: boolean;
      preview: { startMin: number; endMin: number };
    }
  | {
      type: 'resize-bottom';
      segment: ActivitySegment;
      minStart: number;
      maxEnd: number;
      previewEndMin: number;
    }
  | {
      type: 'resize-top';
      segment: ActivitySegment;
      minStart: number;
      maxEnd: number;
      previewStartMin: number;
    };

export const TimetableBoard: React.FC<TimetableBoardProps> = ({
  segments,
  settings,
  nowFloatMin,
  onAddSegment,
  onUpdateSegment,
  onSelectSegment,
  onNotify,
}) => {
  const [selectedSector, setSelectedSector] = useState<SectorId>('health');
  const [drag, setDrag] = useState<DragMode | null>(null);
  const [justDroppedId, setJustDroppedId] = useState<string | null>(null);

  const gridRef = useRef<HTMLDivElement | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const suppressNextClickRef = useRef(false);
  const dragRef = useRef<DragMode | null>(null);
  dragRef.current = drag;

  const segmentsRef = useRef(segments);
  segmentsRef.current = segments;

  const { viewStartMin, viewEndMin } = useMemo(() => {
    let minStart = settings.dayStartMin;
    let maxEnd = settings.dayEndMin;
    for (const seg of segments) {
      if (seg.startMin < minStart) minStart = seg.startMin;
      if (seg.endMin > maxEnd) maxEnd = seg.endMin;
    }
    const alignedStart = Math.floor(minStart / 30) * 30;
    const alignedEnd = Math.min(
      1440,
      Math.max(alignedStart + 120, Math.ceil(maxEnd / 30) * 30)
    );
    return { viewStartMin: alignedStart, viewEndMin: alignedEnd };
  }, [segments, settings.dayStartMin, settings.dayEndMin]);

  const totalHeightPx = Math.max(320, (viewEndMin - viewStartMin) * PX_PER_MIN);

  const hourLines = useMemo(() => {
    const firstHour = Math.ceil(viewStartMin / 60);
    const lastHour = Math.floor(viewEndMin / 60);
    const list: { hour: number; topPx: number }[] = [];
    for (let h = firstHour; h <= lastHour; h++) {
      list.push({
        hour: h,
        topPx: (h * 60 - viewStartMin) * PX_PER_MIN,
      });
    }
    return list;
  }, [viewStartMin, viewEndMin]);

  const clientYToMinutes = useCallback(
    (clientY: number): number | null => {
      const grid = gridRef.current;
      if (!grid) return null;
      const rect = grid.getBoundingClientRect();
      return viewStartMin + (clientY - rect.top) / PX_PER_MIN;
    },
    [viewStartMin]
  );

  const isPointerOverGrid = useCallback((clientX: number, clientY: number) => {
    const grid = gridRef.current;
    if (!grid) return false;
    const rect = grid.getBoundingClientRect();
    return (
      clientX >= rect.left - 36 &&
      clientX <= rect.right + 36 &&
      clientY >= rect.top - 24 &&
      clientY <= rect.bottom + 24
    );
  }, []);

  const markDropped = useCallback((id: string) => {
    setJustDroppedId(id);
    window.setTimeout(() => {
      setJustDroppedId((cur) => (cur === id ? null : cur));
    }, 320);
  }, []);

  const autoScrollIfNeeded = useCallback((clientY: number) => {
    const scroller = scrollContainerRef.current;
    if (!scroller) return;
    const rect = scroller.getBoundingClientRect();
    const edge = 48;
    if (clientY < rect.top + edge && clientY > rect.top - 40) {
      scroller.scrollTop -= 8;
    } else if (clientY > rect.bottom - edge && clientY < rect.bottom + 40) {
      scroller.scrollTop += 8;
    }
  }, []);

  useEffect(() => {
    if (!drag) return;

    const suppressClicksBriefly = () => {
      suppressNextClickRef.current = true;
      window.setTimeout(() => {
        suppressNextClickRef.current = false;
      }, 120);
    };

    const handlePointerMove = (e: PointerEvent) => {
      const cur = dragRef.current;
      if (!cur) return;

      if (cur.type === 'palette') {
        const dist = Math.hypot(e.clientX - cur.startX, e.clientY - cur.startY);
        const hasMoved = cur.hasMoved || dist > 6;

        if (!hasMoved) {
          setDrag({ ...cur, clientX: e.clientX, clientY: e.clientY });
          return;
        }

        autoScrollIfNeeded(e.clientY);

        let preview: { startMin: number; endMin: number } | null = null;
        if (isPointerOverGrid(e.clientX, e.clientY)) {
          const rawMin = clientYToMinutes(e.clientY);
          if (rawMin !== null) {
            const desiredStart = snapMinutes(rawMin - cur.durationMin / 2, 15);
            preview = findBestDropSlot(
              segmentsRef.current,
              desiredStart,
              cur.durationMin,
              settings.dayStartMin,
              settings.dayEndMin,
              undefined,
              true
            );
          }
        }

        setDrag({
          ...cur,
          clientX: e.clientX,
          clientY: e.clientY,
          hasMoved: true,
          preview,
        });
        return;
      }

      if (cur.type === 'move') {
        const dist = Math.hypot(e.clientX - cur.startX, e.clientY - cur.startY);
        const hasMoved = cur.hasMoved || dist > 5;
        if (!hasMoved) return;

        autoScrollIfNeeded(e.clientY);
        const rawMin = clientYToMinutes(e.clientY);
        if (rawMin === null) return;

        const duration = cur.segment.endMin - cur.segment.startMin;
        const desiredStart = snapMinutes(rawMin - cur.grabOffsetMin, 15);
        const slot = findBestDropSlot(
          segmentsRef.current,
          desiredStart,
          duration,
          Math.min(settings.dayStartMin, viewStartMin),
          Math.max(settings.dayEndMin, viewEndMin),
          cur.segment.id,
          false
        );

        setDrag(slot ? { ...cur, hasMoved: true, preview: slot } : { ...cur, hasMoved: true });
        return;
      }

      if (cur.type === 'resize-bottom') {
        autoScrollIfNeeded(e.clientY);
        const rawMin = clientYToMinutes(e.clientY);
        if (rawMin === null) return;
        const snapped =
          rawMin >= cur.maxEnd - 6 ? cur.maxEnd : snapMinutes(rawMin, 15);
        const nextEnd = clampMin(
          snapped,
          Math.min(cur.segment.startMin + MIN_BLOCK_MINUTES, cur.maxEnd),
          cur.maxEnd
        );
        if (nextEnd !== cur.previewEndMin) {
          setDrag({ ...cur, previewEndMin: nextEnd });
        }
        return;
      }

      if (cur.type === 'resize-top') {
        autoScrollIfNeeded(e.clientY);
        const rawMin = clientYToMinutes(e.clientY);
        if (rawMin === null) return;
        const snapped =
          rawMin <= cur.minStart + 6 ? cur.minStart : snapMinutes(rawMin, 15);
        const nextStart = clampMin(
          snapped,
          cur.minStart,
          Math.max(cur.minStart, cur.segment.endMin - MIN_BLOCK_MINUTES)
        );
        if (nextStart !== cur.previewStartMin) {
          setDrag({ ...cur, previewStartMin: nextStart });
        }
      }
    };

    const handlePointerUp = () => {
      const cur = dragRef.current;
      if (!cur) return;
      setDrag(null);
      suppressClicksBriefly();

      if (cur.type === 'palette') {
        setSelectedSector(cur.sectorId);
        if (!cur.hasMoved) {
          const slot = getNextAvailableSlot(
            segmentsRef.current,
            settings.dayStartMin,
            settings.dayEndMin,
            cur.durationMin
          );
          if (!slot) {
            onNotify('Day window is full');
            return;
          }
          const created: ActivitySegment = {
            id: createId(),
            sectorId: cur.sectorId,
            startMin: slot.startMin,
            endMin: slot.endMin,
            note: '',
          };
          onAddSegment(created);
          markDropped(created.id);
        } else if (cur.preview) {
          const created: ActivitySegment = {
            id: createId(),
            sectorId: cur.sectorId,
            startMin: cur.preview.startMin,
            endMin: cur.preview.endMin,
            note: '',
          };
          onAddSegment(created);
          markDropped(created.id);
        }
        return;
      }

      if (cur.type === 'move') {
        if (!cur.hasMoved) {
          onSelectSegment(cur.segment);
          return;
        }
        if (
          cur.preview.startMin !== cur.segment.startMin ||
          cur.preview.endMin !== cur.segment.endMin
        ) {
          onUpdateSegment({
            ...cur.segment,
            startMin: cur.preview.startMin,
            endMin: cur.preview.endMin,
          });
          markDropped(cur.segment.id);
        }
        return;
      }

      if (cur.type === 'resize-bottom' && cur.previewEndMin !== cur.segment.endMin) {
        onUpdateSegment({ ...cur.segment, endMin: cur.previewEndMin });
        markDropped(cur.segment.id);
        return;
      }

      if (cur.type === 'resize-top' && cur.previewStartMin !== cur.segment.startMin) {
        onUpdateSegment({ ...cur.segment, startMin: cur.previewStartMin });
        markDropped(cur.segment.id);
      }
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);

    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };
  }, [
    drag !== null,
    autoScrollIfNeeded,
    clientYToMinutes,
    isPointerOverGrid,
    markDropped,
    onAddSegment,
    onNotify,
    onSelectSegment,
    onUpdateSegment,
    settings.dayEndMin,
    settings.dayStartMin,
    viewEndMin,
    viewStartMin,
  ]);

  const handleEmptyGridClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (drag || suppressNextClickRef.current) return;
    const rawMin = clientYToMinutes(e.clientY);
    if (rawMin === null) return;
    const desiredStart = snapMinutes(rawMin, 15);
    const slot = findBestDropSlot(
      segments,
      desiredStart,
      DEFAULT_DROP_DURATION,
      settings.dayStartMin,
      settings.dayEndMin,
      undefined,
      true
    );
    if (!slot) {
      onNotify('Day window is full');
      return;
    }
    const created: ActivitySegment = {
      id: createId(),
      sectorId: selectedSector,
      startMin: slot.startMin,
      endMin: slot.endMin,
      note: '',
    };
    onAddSegment(created);
    markDropped(created.id);
  };

  const startPaletteDrag = (
    sectorId: SectorId,
    e: React.PointerEvent<HTMLButtonElement>
  ) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault();
    setDrag({
      type: 'palette',
      sectorId,
      durationMin: DEFAULT_DROP_DURATION,
      startX: e.clientX,
      startY: e.clientY,
      clientX: e.clientX,
      clientY: e.clientY,
      hasMoved: false,
      preview: null,
    });
  };

  const startBlockMove = (
    seg: ActivitySegment,
    e: React.PointerEvent<HTMLElement>,
    forceImmediate: boolean
  ) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (!forceImmediate && e.pointerType !== 'mouse') return;
    e.stopPropagation();
    e.preventDefault();
    const rawMin = clientYToMinutes(e.clientY) ?? seg.startMin;
    setDrag({
      type: 'move',
      segment: seg,
      grabOffsetMin: Math.max(
        0,
        Math.min(seg.endMin - seg.startMin, rawMin - seg.startMin)
      ),
      startX: e.clientX,
      startY: e.clientY,
      hasMoved: false,
      preview: { startMin: seg.startMin, endMin: seg.endMin },
    });
  };

  const startResize = (
    seg: ActivitySegment,
    edge: 'top' | 'bottom',
    e: React.PointerEvent<HTMLDivElement>
  ) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.stopPropagation();
    e.preventDefault();
    const bounds = getResizeBounds(
      segments,
      seg.id,
      settings.dayStartMin,
      settings.dayEndMin
    );
    if (edge === 'bottom') {
      setDrag({
        type: 'resize-bottom',
        segment: seg,
        minStart: bounds.minStart,
        maxEnd: bounds.maxEnd,
        previewEndMin: seg.endMin,
      });
    } else {
      setDrag({
        type: 'resize-top',
        segment: seg,
        minStart: bounds.minStart,
        maxEnd: bounds.maxEnd,
        previewStartMin: seg.startMin,
      });
    }
  };

  const showNowLine = nowFloatMin >= viewStartMin && nowFloatMin <= viewEndMin;
  const nowTopPx = (nowFloatMin - viewStartMin) * PX_PER_MIN;

  return (
    <section className="liquid-glass rounded-[30px] p-3.5 sm:p-5 space-y-3.5">
      {/* Minimal 4-Sector Draggable Palette */}
      <div className="grid grid-cols-4 gap-2">
        {SECTOR_ORDER.map((id) => {
          const meta = SECTORS[id];
          const isSelected = selectedSector === id;
          const isDraggingThis =
            drag?.type === 'palette' && drag.sectorId === id && drag.hasMoved;
          return (
            <button
              key={id}
              type="button"
              onPointerDown={(e) => startPaletteDrag(id, e)}
              style={{ touchAction: 'none' }}
              className={`min-h-[44px] px-2.5 rounded-2xl border flex items-center justify-center gap-2 text-xs sm:text-sm font-semibold text-slate-900 dark:text-white transition-all select-none cursor-grab active:cursor-grabbing ${
                meta.tintBg
              } ${meta.tintBorder} ${
                isSelected ? 'ring-2 ring-slate-900/18 dark:ring-white/25' : ''
              } ${isDraggingThis ? 'opacity-40 scale-95' : 'hover:brightness-105'}`}
            >
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0"
                style={{
                  backgroundColor: meta.color,
                  boxShadow: `0 0 8px ${meta.glow}`,
                }}
              />
              <span className="truncate">{settings.sectorNames[id]}</span>
            </button>
          );
        })}
      </div>

      {/* Clean Vertical Timetable */}
      <div
        ref={scrollContainerRef}
        className="relative rounded-[22px] bg-slate-900/[0.025] dark:bg-black/22 border border-slate-900/[0.06] dark:border-white/[0.07] overflow-y-auto no-scrollbar max-h-[540px] sm:max-h-[620px]"
      >
        <div
          className="relative flex select-none"
          style={{ height: `${totalHeightPx}px` }}
        >
          {/* Minimal Hour Labels */}
          <div className="w-[54px] sm:w-[60px] shrink-0 relative border-r border-slate-900/[0.05] dark:border-white/[0.06]">
            {hourLines.map(({ hour, topPx }) => (
              <span
                key={hour}
                style={{ top: `${topPx}px` }}
                className="absolute right-2.5 -translate-y-1/2 text-[10.5px] font-medium text-slate-400 dark:text-slate-500 tnum pointer-events-none whitespace-nowrap"
              >
                {formatHourLabel(hour, settings.timeFormat)}
              </span>
            ))}
          </div>

          {/* Interactive Drop Grid */}
          <div
            ref={gridRef}
            onClick={handleEmptyGridClick}
            className="relative flex-1 min-w-0 cursor-pointer"
          >
            {/* Clean hourly hairlines */}
            {hourLines.map(({ hour, topPx }) => (
              <div
                key={`hl-${hour}`}
                style={{ top: `${topPx}px` }}
                className="absolute left-0 right-0 border-t border-slate-900/[0.06] dark:border-white/[0.07] pointer-events-none"
              />
            ))}

            {/* Quiet Empty Hint */}
            {segments.length === 0 && !drag && (
              <div className="pointer-events-none absolute inset-x-4 top-1/2 -translate-y-1/2 text-center">
                <p className="text-sm text-slate-400 dark:text-slate-500">
                  Drag a block here or tap any hour
                </p>
              </div>
            )}

            {/* Snapped Drop Preview Ghost */}
            {drag?.type === 'palette' && drag.hasMoved && drag.preview && (
              <div
                style={{
                  top: `${(drag.preview.startMin - viewStartMin) * PX_PER_MIN + 2}px`,
                  height: `${Math.max(
                    24,
                    (drag.preview.endMin - drag.preview.startMin) * PX_PER_MIN - 4
                  )}px`,
                  borderColor: SECTORS[drag.sectorId].color,
                  backgroundColor: `${SECTORS[drag.sectorId].color}20`,
                }}
                className="absolute left-2 right-2 rounded-2xl border-2 border-dashed px-3.5 py-2 flex items-center justify-between gap-2 pointer-events-none z-20 transition-all duration-100"
              >
                <span className="text-xs font-semibold text-slate-900 dark:text-white tnum">
                  {formatTimeRange(
                    drag.preview.startMin,
                    drag.preview.endMin,
                    settings.timeFormat
                  )}
                </span>
                <span className="text-xs font-semibold text-slate-900 dark:text-white tnum">
                  {formatDuration(drag.preview.endMin - drag.preview.startMin, false)}
                </span>
              </div>
            )}

            {/* Scheduled Blocks */}
            {segments.map((seg) => {
              const meta = SECTORS[seg.sectorId];
              const isMoving =
                drag?.type === 'move' && drag.segment.id === seg.id && drag.hasMoved;
              const isResizingBottom =
                drag?.type === 'resize-bottom' && drag.segment.id === seg.id;
              const isResizingTop =
                drag?.type === 'resize-top' && drag.segment.id === seg.id;
              const isActiveDrag = isMoving || isResizingBottom || isResizingTop;

              const displayStart = isMoving
                ? drag.preview.startMin
                : isResizingTop
                ? drag.previewStartMin
                : seg.startMin;
              const displayEnd = isMoving
                ? drag.preview.endMin
                : isResizingBottom
                ? drag.previewEndMin
                : seg.endMin;

              const duration = Math.max(5, displayEnd - displayStart);
              const topPx = (displayStart - viewStartMin) * PX_PER_MIN + 2;
              const heightPx = Math.max(26, duration * PX_PER_MIN - 4);
              const isCompact = heightPx < 48;
              const isPopping = justDroppedId === seg.id;

              return (
                <motion.div
                  key={seg.id}
                  initial={false}
                  animate={{
                    scale: isActiveDrag ? 1.015 : isPopping ? [1, 1.022, 1] : 1,
                  }}
                  transition={{ duration: 0.18 }}
                  style={{
                    top: `${topPx}px`,
                    height: `${heightPx}px`,
                    backgroundColor: `${meta.color}24`,
                    borderColor: `${meta.color}62`,
                    boxShadow: isActiveDrag
                      ? `0 14px 30px -8px ${meta.glow}, inset 0 1px 0 rgba(255,255,255,0.28)`
                      : `inset 0 1px 0 rgba(255,255,255,0.2)`,
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (!drag && !suppressNextClickRef.current) {
                      onSelectSegment(seg);
                    }
                  }}
                  onPointerDown={(e) => startBlockMove(seg, e, false)}
                  className={`group absolute left-2 right-2 rounded-2xl border backdrop-blur-md overflow-hidden flex items-center px-3 ${
                    isActiveDrag
                      ? 'z-30 cursor-grabbing'
                      : 'z-10 cursor-pointer sm:cursor-grab transition-[top,height] duration-150 ease-out'
                  }`}
                >
                  {/* Invisible top resize hitzone */}
                  <div
                    role="slider"
                    aria-label="Resize start time"
                    aria-valuenow={displayStart}
                    onPointerDown={(e) => startResize(seg, 'top', e)}
                    onClick={(e) => e.stopPropagation()}
                    style={{ touchAction: 'none' }}
                    className="absolute top-0 inset-x-6 h-3 cursor-ns-resize z-20"
                  />

                  {/* Subtle touch move grip on mobile */}
                  <div
                    role="button"
                    aria-label={`Move ${settings.sectorNames[seg.sectorId]}`}
                    onPointerDown={(e) => startBlockMove(seg, e, true)}
                    onClick={(e) => e.stopPropagation()}
                    style={{ touchAction: 'none' }}
                    className="sm:hidden -ml-1.5 mr-1.5 w-7 h-7 flex items-center justify-center text-slate-700/60 dark:text-white/55 shrink-0"
                  >
                    <GripVertical className="w-4 h-4" />
                  </div>

                  {/* Clean block text */}
                  <div className="flex-1 min-w-0">
                    {isCompact ? (
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                          {settings.sectorNames[seg.sectorId]}
                        </span>
                        {seg.note && (
                          <span className="text-[11px] text-slate-700/80 dark:text-slate-200/80 truncate">
                            · {seg.note}
                          </span>
                        )}
                      </div>
                    ) : (
                      <>
                        <div className="flex items-baseline gap-1.5 min-w-0">
                          <span className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                            {settings.sectorNames[seg.sectorId]}
                          </span>
                          {seg.note && (
                            <span className="text-xs text-slate-700/80 dark:text-slate-200/80 truncate">
                              · {seg.note}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] font-medium text-slate-700/80 dark:text-slate-200/80 tnum">
                          {formatTimeRange(displayStart, displayEnd, settings.timeFormat)}
                        </p>
                      </>
                    )}
                  </div>

                  <span className="text-xs font-semibold text-slate-900 dark:text-white tnum shrink-0 ml-2">
                    {formatDuration(duration, false)}
                  </span>

                  {/* Clean bottom edge resize bar */}
                  <div
                    role="slider"
                    aria-label="Resize end time"
                    aria-valuenow={displayEnd}
                    onPointerDown={(e) => startResize(seg, 'bottom', e)}
                    onClick={(e) => e.stopPropagation()}
                    style={{ touchAction: 'none' }}
                    className="absolute bottom-0 inset-x-4 h-4 cursor-ns-resize flex items-end justify-center pb-1 z-20"
                  >
                    <span className="w-8 h-1 rounded-full bg-slate-900/20 dark:bg-white/35 group-hover:bg-slate-900/40 dark:group-hover:bg-white/65 transition-colors" />
                  </div>
                </motion.div>
              );
            })}

            {/* Thin live current-time hairline */}
            {showNowLine && (
              <div
                style={{ top: `${nowTopPx}px` }}
                className="absolute left-0 right-0 z-20 pointer-events-none flex items-center"
              >
                <span className="-ml-1 w-2 h-2 rounded-full bg-slate-900 dark:bg-white shrink-0" />
                <div className="flex-1 h-[1.5px] bg-slate-900/70 dark:bg-white/80" />
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Floating Ghost Card while dragging from palette */}
      {drag?.type === 'palette' && drag.hasMoved && (
        <div
          style={{
            left: `${drag.clientX}px`,
            top: `${drag.clientY}px`,
            transform: 'translate(-50%, -50%) scale(1.04)',
            borderColor: SECTORS[drag.sectorId].color,
            boxShadow: `0 18px 40px -10px ${SECTORS[drag.sectorId].glow}`,
          }}
          className="fixed z-50 pointer-events-none rounded-2xl liquid-glass-elevated border-2 px-4 py-2.5 flex items-center gap-2.5 min-w-[140px]"
        >
          <span
            className="w-2.5 h-2.5 rounded-full shrink-0"
            style={{ backgroundColor: SECTORS[drag.sectorId].color }}
          />
          <div className="min-w-0">
            <p className="text-sm font-semibold text-slate-900 dark:text-white leading-tight">
              {settings.sectorNames[drag.sectorId]}
            </p>
            {drag.preview && (
              <p className="text-[11px] font-medium text-slate-600 dark:text-slate-300 tnum">
                {formatTimeRange(
                  drag.preview.startMin,
                  drag.preview.endMin,
                  settings.timeFormat
                )}
              </p>
            )}
          </div>
        </div>
      )}
    </section>
  );
};
