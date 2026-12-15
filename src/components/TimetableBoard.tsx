import React, { useEffect, useMemo, useRef, useState } from 'react';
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
  findDropSlotAtPointer,
  findMoveSlotAtPointer,
  findOverlap,
  formatDuration,
  formatHourLabel,
  formatTimeRange,
  getResizeBounds,
  MAX_MINUTE,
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

export const PX_PER_HOUR = 80;
export const PX_PER_MIN = PX_PER_HOUR / 60;
const DEFAULT_DROP_DURATION = 60;

/**
 * Pure pixel layout for a block inside the timetable grid.
 * Guarantees topA + heightA <= topB - 2 for any non-overlapping blocks >= 5m.
 */
export function computeBlockRect(
  startMin: number,
  endMin: number,
  viewStartMin: number
): { topPx: number; heightPx: number } {
  const topPx = Math.round((startMin - viewStartMin) * PX_PER_MIN) + 1;
  const bottomPx = Math.round((endMin - viewStartMin) * PX_PER_MIN) - 1;
  const heightPx = Math.max(4, bottomPx - topPx);
  return { topPx, heightPx };
}

type DragMode =
  | {
      type: 'palette';
      pointerId: number;
      sectorId: SectorId;
      durationMin: number;
      startX: number;
      startY: number;
      hasMoved: boolean;
      overGrid: boolean;
      preview: { startMin: number; endMin: number } | null;
    }
  | {
      type: 'move';
      pointerId: number;
      segment: ActivitySegment;
      grabOffsetMin: number;
      startX: number;
      startY: number;
      hasMoved: boolean;
      preview: { startMin: number; endMin: number };
    }
  | {
      type: 'resize-bottom';
      pointerId: number;
      segment: ActivitySegment;
      startY: number;
      hasMoved: boolean;
      minStart: number;
      maxEnd: number;
      previewEndMin: number;
    }
  | {
      type: 'resize-top';
      pointerId: number;
      segment: ActivitySegment;
      startY: number;
      hasMoved: boolean;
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
  const [drag, setDrag] = useState<DragMode | null>(null);
  const [justDroppedId, setJustDroppedId] = useState<string | null>(null);

  const gridRef = useRef<HTMLDivElement | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const ghostRef = useRef<HTMLDivElement | null>(null);

  const pointerPosRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const dragRef = useRef<DragMode | null>(null);
  dragRef.current = drag;

  const suppressNextClickRef = useRef(false);
  const suppressTimerRef = useRef<number | null>(null);
  const droppedTimerRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);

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

  // Keep latest props/values in one stable ref so drag listeners never churn mid-drag
  const latestRef = useRef({
    segments,
    settings,
    viewStartMin,
    viewEndMin,
    onAddSegment,
    onUpdateSegment,
    onSelectSegment,
    onNotify,
  });
  latestRef.current = {
    segments,
    settings,
    viewStartMin,
    viewEndMin,
    onAddSegment,
    onUpdateSegment,
    onSelectSegment,
    onNotify,
  };

  // Cleanup timers on unmount
  useEffect(() => {
    return () => {
      if (suppressTimerRef.current) window.clearTimeout(suppressTimerRef.current);
      if (droppedTimerRef.current) window.clearTimeout(droppedTimerRef.current);
      if (rafRef.current) window.cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const totalHeightPx = Math.max(320, (viewEndMin - viewStartMin) * PX_PER_MIN);

  const hourLines = useMemo(() => {
    const firstHour = Math.ceil(viewStartMin / 60);
    const lastHour = Math.floor(viewEndMin / 60);
    const list: { hour: number; topPx: number }[] = [];
    for (let h = firstHour; h <= lastHour; h++) {
      list.push({
        hour: h,
        topPx: Math.round((h * 60 - viewStartMin) * PX_PER_MIN),
      });
    }
    return list;
  }, [viewStartMin, viewEndMin]);

  const isDragging = drag !== null;

  // Position newly mounted ghost card immediately at current pointer position
  useEffect(() => {
    if (drag?.type === 'palette' && drag.hasMoved && ghostRef.current) {
      const { x, y } = pointerPosRef.current;
      ghostRef.current.style.transform = `translate3d(${x}px, ${y}px, 0) translate(-50%, -50%) scale(1.03)`;
    }
  }, [drag?.type, drag?.type === 'palette' ? drag.hasMoved : false]);

  // Single stable pointer + RAF auto-scroll lifecycle active only while dragging
  useEffect(() => {
    if (!isDragging) return;

    const markDropped = (id: string) => {
      setJustDroppedId(id);
      if (droppedTimerRef.current) window.clearTimeout(droppedTimerRef.current);
      droppedTimerRef.current = window.setTimeout(() => {
        setJustDroppedId((cur) => (cur === id ? null : cur));
      }, 240);
    };

    const suppressClicksBriefly = () => {
      suppressNextClickRef.current = true;
      if (suppressTimerRef.current) window.clearTimeout(suppressTimerRef.current);
      suppressTimerRef.current = window.setTimeout(() => {
        suppressNextClickRef.current = false;
      }, 140);
    };

    const clientYToMinutes = (clientY: number): number | null => {
      const grid = gridRef.current;
      if (!grid) return null;
      const rect = grid.getBoundingClientRect();
      return latestRef.current.viewStartMin + (clientY - rect.top) / PX_PER_MIN;
    };

    const checkOverGrid = (clientX: number, clientY: number): boolean => {
      const grid = gridRef.current;
      const scroller = scrollContainerRef.current;
      if (!grid || !scroller) return false;
      const gRect = grid.getBoundingClientRect();
      const sRect = scroller.getBoundingClientRect();
      return (
        clientX >= gRect.left - 24 &&
        clientX <= gRect.right + 24 &&
        clientY >= sRect.top - 12 &&
        clientY <= sRect.bottom + 12
      );
    };

    const updateDragAtPointer = (clientX: number, clientY: number) => {
      const cur = dragRef.current;
      if (!cur) return;

      const {
        segments: curSegments,
        settings: curSettings,
        viewStartMin: vStart,
        viewEndMin: vEnd,
      } = latestRef.current;

      const activeMin = Math.min(curSettings.dayStartMin, vStart);
      const activeMax = Math.min(MAX_MINUTE, Math.max(curSettings.dayEndMin, vEnd));

      if (cur.type === 'palette') {
        const dist = Math.hypot(clientX - cur.startX, clientY - cur.startY);
        const hasMoved = cur.hasMoved || dist > 6;
        if (!hasMoved) return;

        // Move floating ghost directly via GPU transform (zero React re-renders)
        if (ghostRef.current) {
          ghostRef.current.style.transform = `translate3d(${clientX}px, ${clientY}px, 0) translate(-50%, -50%) scale(1.03)`;
        }

        const overGrid = checkOverGrid(clientX, clientY);
        let nextPreview: { startMin: number; endMin: number } | null = null;
        if (overGrid) {
          const rawMin = clientYToMinutes(clientY);
          if (rawMin !== null) {
            nextPreview = findDropSlotAtPointer(
              curSegments,
              rawMin,
              cur.durationMin,
              activeMin,
              activeMax
            );
          }
        }

        const previewUnchanged =
          (cur.preview === null && nextPreview === null) ||
          (cur.preview !== null &&
            nextPreview !== null &&
            cur.preview.startMin === nextPreview.startMin &&
            cur.preview.endMin === nextPreview.endMin);

        if (!cur.hasMoved || cur.overGrid !== overGrid || !previewUnchanged) {
          setDrag({
            ...cur,
            hasMoved: true,
            overGrid,
            preview: nextPreview,
          });
        }
        return;
      }

      if (cur.type === 'move') {
        const dist = Math.hypot(clientX - cur.startX, clientY - cur.startY);
        const hasMoved = cur.hasMoved || dist > 5;
        if (!hasMoved) return;

        const rawMin = clientYToMinutes(clientY);
        if (rawMin === null) return;

        const duration = cur.segment.endMin - cur.segment.startMin;
        const desiredStart = snapMinutes(rawMin - cur.grabOffsetMin, 15);

        const slot = findMoveSlotAtPointer(
          curSegments,
          desiredStart,
          rawMin,
          duration,
          activeMin,
          activeMax,
          cur.segment.id
        );

        const nextPreview = slot ?? cur.preview;
        if (
          !cur.hasMoved ||
          nextPreview.startMin !== cur.preview.startMin ||
          nextPreview.endMin !== cur.preview.endMin
        ) {
          setDrag({
            ...cur,
            hasMoved: true,
            preview: nextPreview,
          });
        }
        return;
      }

      if (cur.type === 'resize-bottom') {
        const hasMoved = cur.hasMoved || Math.abs(clientY - cur.startY) > 4;
        if (!hasMoved) return;
        const rawMin = clientYToMinutes(clientY);
        if (rawMin === null) return;
        const snapped =
          rawMin >= cur.maxEnd - 6 ? cur.maxEnd : snapMinutes(rawMin, 15);
        const nextEnd = clampMin(
          snapped,
          Math.min(cur.segment.startMin + MIN_BLOCK_MINUTES, cur.maxEnd),
          cur.maxEnd
        );
        if (!cur.hasMoved || nextEnd !== cur.previewEndMin) {
          setDrag({ ...cur, hasMoved: true, previewEndMin: nextEnd });
        }
        return;
      }

      if (cur.type === 'resize-top') {
        const hasMoved = cur.hasMoved || Math.abs(clientY - cur.startY) > 4;
        if (!hasMoved) return;
        const rawMin = clientYToMinutes(clientY);
        if (rawMin === null) return;
        const snapped =
          rawMin <= cur.minStart + 6 ? cur.minStart : snapMinutes(rawMin, 15);
        const nextStart = clampMin(
          snapped,
          cur.minStart,
          Math.max(cur.minStart, cur.segment.endMin - MIN_BLOCK_MINUTES)
        );
        if (!cur.hasMoved || nextStart !== cur.previewStartMin) {
          setDrag({ ...cur, hasMoved: true, previewStartMin: nextStart });
        }
      }
    };

    // Smooth continuous edge auto-scroll loop while pointer is held near top/bottom
    const tickAutoScroll = () => {
      const cur = dragRef.current;
      const scroller = scrollContainerRef.current;
      if (cur && scroller && cur.hasMoved) {
        const { x, y } = pointerPosRef.current;
        const rect = scroller.getBoundingClientRect();
        const edge = 52;
        let delta = 0;
        if (y < rect.top + edge && y > rect.top - 48) {
          const intensity = Math.min(1, (rect.top + edge - y) / edge);
          delta = -Math.ceil(3 + intensity * 8);
        } else if (y > rect.bottom - edge && y < rect.bottom + 48) {
          const intensity = Math.min(1, (y - (rect.bottom - edge)) / edge);
          delta = Math.ceil(3 + intensity * 8);
        }
        if (delta !== 0) {
          const prevTop = scroller.scrollTop;
          scroller.scrollTop += delta;
          if (scroller.scrollTop !== prevTop) {
            updateDragAtPointer(x, y);
          }
        }
      }
      rafRef.current = window.requestAnimationFrame(tickAutoScroll);
    };
    rafRef.current = window.requestAnimationFrame(tickAutoScroll);

    const handlePointerMove = (e: PointerEvent) => {
      const cur = dragRef.current;
      if (!cur || e.pointerId !== cur.pointerId) return;
      pointerPosRef.current = { x: e.clientX, y: e.clientY };
      updateDragAtPointer(e.clientX, e.clientY);
    };

    const cancelDrag = () => {
      if (!dragRef.current) return;
      setDrag(null);
      suppressClicksBriefly();
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        cancelDrag();
      }
    };

    const handlePointerUp = (e: PointerEvent) => {
      const cur = dragRef.current;
      if (!cur || e.pointerId !== cur.pointerId) return;
      setDrag(null);
      suppressClicksBriefly();

      const {
        segments: curSegments,
        onAddSegment: addSeg,
        onUpdateSegment: updateSeg,
        onSelectSegment: selectSeg,
        onNotify: notify,
      } = latestRef.current;

      if (cur.type === 'palette') {
        if (!cur.hasMoved) {
          // Pure drag-and-drop: tapping a chip does NOT accidentally add blocks
          notify('Drag onto an open slot on the timetable');
          return;
        }
        if (cur.preview) {
          const { startMin, endMin } = cur.preview;
          if (!findOverlap(curSegments, startMin, endMin)) {
            const created: ActivitySegment = {
              id: createId(),
              sectorId: cur.sectorId,
              startMin,
              endMin,
              note: '',
            };
            addSeg(created);
            markDropped(created.id);
          }
        } else if (cur.overGrid) {
          notify('That time slot is already occupied');
        }
        return;
      }

      if (cur.type === 'move') {
        if (!cur.hasMoved) {
          selectSeg(cur.segment);
          return;
        }
        if (
          cur.preview.startMin !== cur.segment.startMin ||
          cur.preview.endMin !== cur.segment.endMin
        ) {
          if (
            !findOverlap(
              curSegments,
              cur.preview.startMin,
              cur.preview.endMin,
              cur.segment.id
            )
          ) {
            updateSeg({
              ...cur.segment,
              startMin: cur.preview.startMin,
              endMin: cur.preview.endMin,
            });
            markDropped(cur.segment.id);
          }
        }
        return;
      }

      if (cur.type === 'resize-bottom') {
        if (!cur.hasMoved) {
          // Tapping the bottom resize edge without dragging opens edit sheet (no dead tap zone)
          selectSeg(cur.segment);
          return;
        }
        if (
          cur.previewEndMin !== cur.segment.endMin &&
          !findOverlap(
            curSegments,
            cur.segment.startMin,
            cur.previewEndMin,
            cur.segment.id
          )
        ) {
          updateSeg({ ...cur.segment, endMin: cur.previewEndMin });
          markDropped(cur.segment.id);
        }
        return;
      }

      if (cur.type === 'resize-top') {
        if (!cur.hasMoved) {
          // Tapping the top resize edge without dragging opens edit sheet (no dead tap zone)
          selectSeg(cur.segment);
          return;
        }
        if (
          cur.previewStartMin !== cur.segment.startMin &&
          !findOverlap(
            curSegments,
            cur.previewStartMin,
            cur.segment.endMin,
            cur.segment.id
          )
        ) {
          updateSeg({ ...cur.segment, startMin: cur.previewStartMin });
          markDropped(cur.segment.id);
        }
      }
    };

    const handlePointerCancel = (e: PointerEvent) => {
      const cur = dragRef.current;
      if (!cur || e.pointerId !== cur.pointerId) return;
      cancelDrag();
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerCancel);
    window.addEventListener('blur', cancelDrag);
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerCancel);
      window.removeEventListener('blur', cancelDrag);
      window.removeEventListener('keydown', handleKeyDown);
      if (rafRef.current) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [isDragging]);

  const startPaletteDrag = (
    sectorId: SectorId,
    e: React.PointerEvent<HTMLButtonElement>
  ) => {
    if (dragRef.current) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault();
    pointerPosRef.current = { x: e.clientX, y: e.clientY };
    setDrag({
      type: 'palette',
      pointerId: e.pointerId,
      sectorId,
      durationMin: DEFAULT_DROP_DURATION,
      startX: e.clientX,
      startY: e.clientY,
      hasMoved: false,
      overGrid: false,
      preview: null,
    });
  };

  const startBlockMove = (
    seg: ActivitySegment,
    e: React.PointerEvent<HTMLElement>,
    forceImmediate: boolean
  ) => {
    if (dragRef.current) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (!forceImmediate && e.pointerType !== 'mouse') return;
    e.stopPropagation();
    e.preventDefault();
    pointerPosRef.current = { x: e.clientX, y: e.clientY };
    const grid = gridRef.current;
    const rawMin = grid
      ? viewStartMin + (e.clientY - grid.getBoundingClientRect().top) / PX_PER_MIN
      : seg.startMin;
    setDrag({
      type: 'move',
      pointerId: e.pointerId,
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
    if (dragRef.current) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.stopPropagation();
    e.preventDefault();
    pointerPosRef.current = { x: e.clientX, y: e.clientY };
    const bounds = getResizeBounds(
      segments,
      seg.id,
      settings.dayStartMin,
      settings.dayEndMin
    );
    if (edge === 'bottom') {
      setDrag({
        type: 'resize-bottom',
        pointerId: e.pointerId,
        segment: seg,
        startY: e.clientY,
        hasMoved: false,
        minStart: bounds.minStart,
        maxEnd: bounds.maxEnd,
        previewEndMin: seg.endMin,
      });
    } else {
      setDrag({
        type: 'resize-top',
        pointerId: e.pointerId,
        segment: seg,
        startY: e.clientY,
        hasMoved: false,
        minStart: bounds.minStart,
        maxEnd: bounds.maxEnd,
        previewStartMin: seg.startMin,
      });
    }
  };

  const showNowLine = nowFloatMin >= viewStartMin && nowFloatMin <= viewEndMin;
  const nowTopPx = Math.round((nowFloatMin - viewStartMin) * PX_PER_MIN);

  const previewRect =
    drag?.type === 'palette' && drag.hasMoved && drag.preview
      ? computeBlockRect(drag.preview.startMin, drag.preview.endMin, viewStartMin)
      : null;

  return (
    <section className="liquid-glass rounded-[30px] p-3.5 sm:p-5 space-y-3.5">
      {/* Minimal 4-Sector Pure Drag Palette */}
      <div className="grid grid-cols-4 gap-2">
        {SECTOR_ORDER.map((id) => {
          const meta = SECTORS[id];
          const isDraggingThis =
            drag?.type === 'palette' && drag.sectorId === id && drag.hasMoved;
          return (
            <button
              key={id}
              type="button"
              onPointerDown={(e) => startPaletteDrag(id, e)}
              style={{ touchAction: 'none' }}
              className={`min-h-[44px] px-2.5 rounded-2xl border flex items-center justify-center gap-2 text-xs sm:text-sm font-semibold text-slate-900 dark:text-white transition-transform duration-150 select-none cursor-grab active:cursor-grabbing ${
                meta.tintBg
              } ${meta.tintBorder} ${
                isDraggingThis ? 'opacity-40 scale-95' : 'hover:brightness-105 active:scale-[0.97]'
              }`}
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
                style={{ transform: `translate3d(0, ${topPx}px, 0) translateY(-50%)` }}
                className="absolute top-0 right-2.5 text-[10.5px] font-medium text-slate-400 dark:text-slate-500 tnum pointer-events-none whitespace-nowrap"
              >
                {formatHourLabel(hour, settings.timeFormat)}
              </span>
            ))}
          </div>

          {/* Drop Target Grid */}
          <div ref={gridRef} className="relative flex-1 min-w-0">
            {/* Clean hourly hairlines */}
            {hourLines.map(({ hour, topPx }) => (
              <div
                key={`hl-${hour}`}
                style={{ transform: `translate3d(0, ${topPx}px, 0)` }}
                className="absolute top-0 left-0 right-0 border-t border-slate-900/[0.06] dark:border-white/[0.07] pointer-events-none"
              />
            ))}

            {/* Quiet Empty Hint */}
            {segments.length === 0 && !drag && (
              <div className="pointer-events-none absolute inset-x-4 top-1/2 -translate-y-1/2 text-center">
                <p className="text-sm text-slate-400 dark:text-slate-500">
                  Drag a sector block onto the timetable
                </p>
              </div>
            )}

            {/* Snapped Drop Preview Ghost */}
            {drag?.type === 'palette' && drag.hasMoved && drag.preview && previewRect && (
              <div
                style={{
                  transform: `translate3d(0, ${previewRect.topPx}px, 0)`,
                  height: `${previewRect.heightPx}px`,
                  borderColor: SECTORS[drag.sectorId].color,
                  backgroundColor: `${SECTORS[drag.sectorId].color}22`,
                }}
                className="absolute top-0 left-2 right-2 rounded-2xl border-2 border-dashed px-3 flex items-center justify-between gap-2 pointer-events-none z-20 transition-transform duration-75 ease-out will-change-transform"
              >
                <span className="text-xs font-semibold text-slate-900 dark:text-white tnum truncate">
                  {formatTimeRange(
                    drag.preview.startMin,
                    drag.preview.endMin,
                    settings.timeFormat
                  )}
                </span>
                <span className="text-xs font-semibold text-slate-900 dark:text-white tnum shrink-0">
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
                drag?.type === 'resize-bottom' &&
                drag.segment.id === seg.id &&
                drag.hasMoved;
              const isResizingTop =
                drag?.type === 'resize-top' &&
                drag.segment.id === seg.id &&
                drag.hasMoved;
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
              const { topPx, heightPx } = computeBlockRect(
                displayStart,
                displayEnd,
                viewStartMin
              );
              const isMicro = heightPx < 14;
              const isShort = heightPx < 26;
              const isCompact = heightPx < 48;
              const isPopping = justDroppedId === seg.id;

              const scaleValue = isActiveDrag ? 1.015 : isPopping ? 1.018 : 1;

              return (
                <div
                  key={seg.id}
                  style={{
                    transform: `translate3d(0, ${topPx}px, 0) scale(${scaleValue})`,
                    height: `${heightPx}px`,
                    backgroundColor: `${meta.color}29`,
                    borderColor: `${meta.color}68`,
                    boxShadow: isActiveDrag
                      ? `0 12px 26px -8px ${meta.glow}, inset 0 1px 0 rgba(255,255,255,0.28)`
                      : `inset 0 1px 0 rgba(255,255,255,0.2)`,
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (!drag && !suppressNextClickRef.current) {
                      onSelectSegment(seg);
                    }
                  }}
                  onPointerDown={(e) => startBlockMove(seg, e, false)}
                  className={`group absolute top-0 left-2 right-2 rounded-2xl border overflow-hidden flex items-center px-3 will-change-transform ${
                    isActiveDrag
                      ? 'z-30 cursor-grabbing'
                      : 'z-10 cursor-pointer [@media(hover:hover)_and_(pointer:fine)]:cursor-grab transition-transform duration-150 ease-out'
                  }`}
                >
                  {/* Top resize hitzone (still accessible on 15m blocks) */}
                  {!isMicro && (
                    <div
                      role="slider"
                      aria-label="Resize start time"
                      aria-valuenow={displayStart}
                      onPointerDown={(e) => startResize(seg, 'top', e)}
                      onClick={(e) => e.stopPropagation()}
                      style={{ touchAction: 'none' }}
                      className={`absolute top-0 inset-x-6 cursor-ns-resize z-20 ${
                        isShort ? 'h-1.5' : heightPx < 38 ? 'h-2' : 'h-3'
                      }`}
                    />
                  )}

                  {/* Touch move grip (visible on touch / coarse pointers including iPad, down to 15m blocks) */}
                  {!isMicro && (
                    <div
                      role="button"
                      aria-label={`Move ${settings.sectorNames[seg.sectorId]}`}
                      onPointerDown={(e) => startBlockMove(seg, e, true)}
                      onClick={(e) => e.stopPropagation()}
                      style={{ touchAction: 'none' }}
                      className="[@media(hover:hover)_and_(pointer:fine)]:hidden -ml-1.5 mr-1 w-6 h-full max-h-8 flex items-center justify-center text-slate-700/60 dark:text-white/55 shrink-0"
                    >
                      <GripVertical className="w-3.5 h-3.5" />
                    </div>
                  )}

                  {/* Clean block text */}
                  <div className="flex-1 min-w-0">
                    {isCompact ? (
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className={`${
                            isShort ? 'text-[10.5px]' : 'text-xs'
                          } font-semibold text-slate-900 dark:text-white truncate leading-none`}
                        >
                          {settings.sectorNames[seg.sectorId]}
                        </span>
                        {seg.note && !isShort && (
                          <span className="text-[11px] text-slate-700/80 dark:text-slate-200/80 truncate leading-none">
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

                  <span
                    className={`${
                      isShort ? 'text-[10px]' : 'text-xs'
                    } font-semibold text-slate-900 dark:text-white tnum shrink-0 ml-2 leading-none`}
                  >
                    {formatDuration(duration, false)}
                  </span>

                  {/* Bottom edge resize bar (still accessible on 15m blocks so they can be grown back) */}
                  {!isMicro && (
                    <div
                      role="slider"
                      aria-label="Resize end time"
                      aria-valuenow={displayEnd}
                      onPointerDown={(e) => startResize(seg, 'bottom', e)}
                      onClick={(e) => e.stopPropagation()}
                      style={{ touchAction: 'none' }}
                      className={`absolute bottom-0 inset-x-5 cursor-ns-resize flex items-end justify-center z-20 ${
                        isShort ? 'h-2' : heightPx < 38 ? 'h-2.5 pb-0.5' : 'h-4 pb-1'
                      }`}
                    >
                      {heightPx >= 34 && (
                        <span className="w-8 h-1 rounded-full bg-slate-900/20 dark:bg-white/35 group-hover:bg-slate-900/40 dark:group-hover:bg-white/65 transition-colors" />
                      )}
                    </div>
                  )}
                </div>
              );
            })}

            {/* Thin live current-time hairline */}
            {showNowLine && (
              <div
                style={{ transform: `translate3d(0, ${nowTopPx}px, 0)` }}
                className="absolute top-0 left-0 right-0 z-20 pointer-events-none flex items-center"
              >
                <span className="-ml-1 w-2 h-2 rounded-full bg-slate-900 dark:bg-white shrink-0" />
                <div className="flex-1 h-[1.5px] bg-slate-900/70 dark:bg-white/80" />
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Zero-Re-Render Floating Ghost Card while dragging from palette */}
      {drag?.type === 'palette' && drag.hasMoved && (
        <div
          ref={ghostRef}
          style={{
            top: 0,
            left: 0,
            transform: `translate3d(${pointerPosRef.current.x}px, ${pointerPosRef.current.y}px, 0) translate(-50%, -50%) scale(1.03)`,
            borderColor:
              drag.overGrid && !drag.preview
                ? '#fb7185'
                : SECTORS[drag.sectorId].color,
            boxShadow: `0 16px 36px -10px ${SECTORS[drag.sectorId].glow}`,
          }}
          className="fixed z-50 pointer-events-none rounded-2xl liquid-glass-elevated border-2 px-4 py-2.5 flex items-center gap-2.5 min-w-[144px] will-change-transform"
        >
          <span
            className="w-2.5 h-2.5 rounded-full shrink-0"
            style={{ backgroundColor: SECTORS[drag.sectorId].color }}
          />
          <div className="min-w-0">
            <p className="text-sm font-semibold text-slate-900 dark:text-white leading-tight">
              {settings.sectorNames[drag.sectorId]}
            </p>
            {drag.preview ? (
              <p className="text-[11px] font-medium text-slate-600 dark:text-slate-300 tnum">
                {formatTimeRange(
                  drag.preview.startMin,
                  drag.preview.endMin,
                  settings.timeFormat
                )}
              </p>
            ) : drag.overGrid ? (
              <p className="text-[11px] font-medium text-rose-500 dark:text-rose-400">
                Occupied
              </p>
            ) : null}
          </div>
        </div>
      )}
    </section>
  );
};
