import React, { useEffect, useRef, useState, useCallback } from 'react';
import { CalendarEvent, DnDState } from '../types/calendar';
import {
  formatDateString,
  getWeekDates,
  getFourDayDates,
  doesEventOccurOnDate,
  computeEventLayout,
  deduplicateEvents,
  findConflictingEvents,
} from '../utils/calendarUtils';
import {
  timeStringToMinutes,
  minutesToTimeString,
  snapDeltaMinutes,
  formatLiveDuration,
  HOUR_HEIGHT,
} from '../utils/dndUtils';
import { Video, MapPin, Check, Clock, AlertTriangle } from 'lucide-react';

interface TimeGridViewProps {
  currentDate: Date;
  viewType: 'week' | 'day' | 'fourDay';
  events: CalendarEvent[];
  visibleCategoryIds: Set<string>;
  onSelectEvent: (event: CalendarEvent, targetElement: HTMLElement) => void;
  onSlotClick: (dateStr: string, timeStr: string, clientX?: number, clientY?: number) => void;
  onSlotRangeSelect?: (dateStr: string, startTime: string, endTime: string, clientX: number, clientY: number) => void;
  lang: 'vi' | 'en';
  // DnD & Resize Props
  dndState?: DnDState;
  onStartDrag?: (event: CalendarEvent, clientX: number, clientY: number) => void;
  onStartResize?: (event: CalendarEvent, clientY: number) => void;
  onPointerMove?: (clientY: number, targetDate?: string) => void;
  onFinishDnD?: () => void;
  onCancelDnD?: () => void;
  weekStartsOnMonday?: boolean;
}

interface DragCreationState {
  isCreating: boolean;
  dateStr: string;
  startY: number;
  startTime: string;
  currentEndTime: string;
  durationMinutes: number;
}

export const TimeGridView: React.FC<TimeGridViewProps> = ({
  currentDate,
  viewType,
  events,
  visibleCategoryIds,
  onSelectEvent,
  onSlotClick,
  onSlotRangeSelect,
  lang,
  dndState,
  onStartDrag,
  onStartResize,
  onPointerMove,
  onFinishDnD,
  onCancelDnD,
  weekStartsOnMonday = false,
}) => {
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const gridContainerRef = useRef<HTMLDivElement>(null);

  // Drag-to-Create state
  const [dragCreation, setDragCreation] = useState<DragCreationState | null>(null);

  // Compute the columns of dates
  let days: Date[] = [];
  if (viewType === 'day') {
    days = [currentDate];
  } else if (viewType === 'fourDay') {
    days = getFourDayDates(currentDate);
  } else {
    days = getWeekDates(currentDate, weekStartsOnMonday);
  }

  const hours = Array.from({ length: 24 }, (_, i) => i);
  const todayStr = formatDateString(new Date());

  // Auto-scroll to 8:00 AM on initial mount
  useEffect(() => {
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTop = 420;
    }
  }, []);

  // Filter active events and deduplicate
  const activeEvents = React.useMemo(() => {
    return deduplicateEvents(events.filter((e) => visibleCategoryIds.has(e.calendarId)));
  }, [events, visibleCategoryIds]);

  // Current time position (for red horizontal bar)
  const now = new Date();
  const currentMinutes = now.getHours() * 60 + now.getMinutes();
  const currentTimeTopPercent = (currentMinutes / (24 * 60)) * 100;

  const weekdayNamesVi = ['CN', 'THỨ 2', 'THỨ 3', 'THỨ 4', 'THỨ 5', 'THỨ 6', 'THỨ 7'];
  const weekdayNamesEn = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];

  // Global Pointer Events for Existing Events Drag & Resize
  const isInteracting = Boolean(dndState?.isDragging || dndState?.isResizing);

  const handleGlobalPointerMove = useCallback(
    (e: PointerEvent) => {
      // 1. Existing event DnD
      if (isInteracting && onPointerMove && gridContainerRef.current) {
        const rect = gridContainerRef.current.getBoundingClientRect();
        const relativeX = e.clientX - rect.left;
        const colWidth = rect.width / days.length;
        const colIndex = Math.max(0, Math.min(days.length - 1, Math.floor(relativeX / colWidth)));
        const targetDate = formatDateString(days[colIndex]);

        onPointerMove(e.clientY, targetDate);

        if (scrollContainerRef.current) {
          const scrollRect = scrollContainerRef.current.getBoundingClientRect();
          if (e.clientY < scrollRect.top + 50) {
            scrollContainerRef.current.scrollTop -= 10;
          } else if (e.clientY > scrollRect.bottom - 50) {
            scrollContainerRef.current.scrollTop += 10;
          }
        }
      }

      // 2. Drag to Create
      if (dragCreation?.isCreating) {
        const deltaY = e.clientY - dragCreation.startY;
        const deltaMins = snapDeltaMinutes((deltaY / HOUR_HEIGHT) * 60, 15);
        const startM = timeStringToMinutes(dragCreation.startTime);
        const endM = Math.max(startM + 15, Math.min(24 * 60, startM + Math.max(15, deltaMins)));
        const duration = endM - startM;

        setDragCreation((prev) =>
          prev
            ? {
                ...prev,
                currentEndTime: minutesToTimeString(endM),
                durationMinutes: duration,
              }
            : null
        );
      }
    },
    [isInteracting, onPointerMove, days, dragCreation]
  );

  const handleGlobalPointerUp = useCallback(
    (e: PointerEvent) => {
      if (isInteracting && onFinishDnD) {
        onFinishDnD();
      }

      if (dragCreation?.isCreating) {
        const { dateStr, startTime, currentEndTime, durationMinutes } = dragCreation;
        setDragCreation(null);

        if (durationMinutes > 15 && onSlotRangeSelect) {
          onSlotRangeSelect(dateStr, startTime, currentEndTime, e.clientX, e.clientY);
        } else {
          onSlotClick(dateStr, startTime, e.clientX, e.clientY);
        }
      }
    },
    [isInteracting, onFinishDnD, dragCreation, onSlotRangeSelect, onSlotClick]
  );

  useEffect(() => {
    if (isInteracting || dragCreation?.isCreating) {
      const handlePointerCancel = () => {
        onCancelDnD?.();
        setDragCreation(null);
      };
      window.addEventListener('pointermove', handleGlobalPointerMove);
      window.addEventListener('pointerup', handleGlobalPointerUp);
      window.addEventListener('pointercancel', handlePointerCancel);
      return () => {
        window.removeEventListener('pointermove', handleGlobalPointerMove);
        window.removeEventListener('pointerup', handleGlobalPointerUp);
        window.removeEventListener('pointercancel', handlePointerCancel);
      };
    }
  }, [isInteracting, dragCreation?.isCreating, handleGlobalPointerMove, handleGlobalPointerUp, onCancelDnD]);

  return (
    <div className="flex-1 flex flex-col h-full overflow-hidden bg-white dark:bg-gray-900 select-none">
      <div className="flex-1 flex flex-col min-w-full overflow-x-auto">
        <div className={viewType === 'week' ? 'min-w-[680px] flex flex-col h-full' : 'w-full flex flex-col h-full'}>
          {/* Top Header Row with Days */}
          <div className="flex border-b border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 shrink-0">
            <div className="w-16 sm:w-20 border-r border-gray-200 dark:border-gray-800 p-2 text-right text-[11px] font-medium text-gray-400">
              GMT+7
            </div>
            <div className="flex-1 grid" style={{ gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))` }}>
              {days.map((d, idx) => {
                const dateStr = formatDateString(d);
                const isToday = dateStr === todayStr;
                const dayOfWeek = d.getDay();
                const label = lang === 'vi' ? weekdayNamesVi[dayOfWeek] : weekdayNamesEn[dayOfWeek];

                return (
                  <div
                    key={idx}
                    className="py-2.5 px-1 text-center border-r border-gray-200 dark:border-gray-800 flex flex-col items-center justify-center transition-colors hover:bg-gray-50/50 dark:hover:bg-gray-800/30"
                  >
                    <span
                      className={`text-[11px] font-semibold tracking-wider ${
                        isToday ? 'text-rose-600 dark:text-rose-400 font-bold' : 'text-gray-500 dark:text-gray-400'
                      }`}
                    >
                      {label}
                    </span>
                    <span
                      className={`text-xl font-medium w-9 h-9 flex items-center justify-center rounded-full mt-0.5 transition-all ${
                        isToday
                          ? 'bg-rose-600 text-white font-bold shadow-md'
                          : 'text-gray-800 dark:text-gray-100'
                      }`}
                    >
                      {d.getDate()}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* All Day Events Section */}
          <div className="flex border-b border-gray-200 dark:border-gray-800 bg-gray-50/40 dark:bg-[#1a1e24]/40 shrink-0 max-h-28 overflow-y-auto">
            <div className="w-16 sm:w-20 border-r border-gray-200 dark:border-gray-800 p-2 text-[10px] font-medium text-gray-400 text-center flex items-center justify-center">
              {lang === 'vi' ? 'Cả ngày' : 'All day'}
            </div>
            <div className="flex-1 grid" style={{ gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))` }}>
              {days.map((d, idx) => {
                const dateStr = formatDateString(d);
                const allDayEvents = activeEvents.filter(
                  (e) => (e.allDay || e.startDate !== e.endDate) && doesEventOccurOnDate(e, dateStr)
                );

                return (
                  <div
                    key={idx}
                    onClick={(e) => onSlotClick(dateStr, '09:00', e.clientX, e.clientY)}
                    className="p-1 border-r border-gray-200 dark:border-gray-800 min-h-[36px] flex flex-col gap-1 cursor-pointer"
                  >
                    {allDayEvents.map((ev) => (
                      <div
                        key={ev.id}
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectEvent(ev, e.currentTarget);
                        }}
                        style={{ backgroundColor: ev.color }}
                        className="px-2 py-0.5 rounded text-[11px] font-medium text-white truncate shadow-xs cursor-pointer hover:brightness-95 flex items-center gap-1 transition-all hover:shadow-md"
                        title={`${ev.title} (${lang === 'vi' ? 'Cả ngày' : 'All day'})`}
                      >
                        {ev.meetUrl && <Video className="w-2.5 h-2.5 shrink-0" />}
                        <span className="truncate">{ev.title}</span>
                      </div>
                    ))}
                  </div>
                );
              })}
            </div>
          </div>

          {/* 24-Hour Scrollable Grid */}
          <div ref={scrollContainerRef} className="flex-1 overflow-y-auto relative flex">
            {/* Time Labels Column */}
            <div className="w-16 sm:w-20 shrink-0 select-none border-r border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900">
              {hours.map((hour) => (
                <div
                  key={hour}
                  className="h-14 relative -top-2.5 text-right pr-2 text-xs text-gray-400 dark:text-gray-500 font-mono"
                >
                  {hour === 0 ? '' : `${String(hour).padStart(2, '0')}:00`}
                </div>
              ))}
            </div>

            {/* Day Columns */}
            <div
              ref={gridContainerRef}
              className="flex-1 grid relative"
              style={{
                gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))` ,
                height: `${24 * 56}px`, // 24 hours * 56px per hour
              }}
            >
              {days.map((d, colIdx) => {
                const dateStr = formatDateString(d);
                const isToday = dateStr === todayStr;
                const layoutMap = computeEventLayout(activeEvents, dateStr);

                // Existing event ghost
                const showGhostHere =
                  isInteracting &&
                  dndState?.currentPreview &&
                  dndState.currentPreview.date === dateStr &&
                  dndState.initialEvent;

                const ghostStartMins = showGhostHere
                  ? timeStringToMinutes(dndState.currentPreview!.startTime)
                  : 0;
                const ghostEndMins = showGhostHere
                  ? timeStringToMinutes(dndState.currentPreview!.endTime)
                  : 0;
                const ghostTopPercent = (ghostStartMins / (24 * 60)) * 100;
                const ghostHeightPercent = Math.max(
                  ((ghostEndMins - ghostStartMins) / (24 * 60)) * 100,
                  1.5
                );

                // Drag to create box
                const isCreatingHere = dragCreation?.isCreating && dragCreation.dateStr === dateStr;
                const createStartMins = isCreatingHere ? timeStringToMinutes(dragCreation.startTime) : 0;
                const createEndMins = isCreatingHere ? timeStringToMinutes(dragCreation.currentEndTime) : 0;
                const createTopPercent = (createStartMins / (24 * 60)) * 100;
                const createHeightPercent = Math.max(((createEndMins - createStartMins) / (24 * 60)) * 100, 1.2);

                return (
                  <div
                    key={colIdx}
                    className="border-r border-gray-200 dark:border-gray-800 relative h-full group"
                  >
                    {/* 24 Hour slot grid lines */}
                    {hours.map((hour) => {
                      const timeFormatted = `${String(hour).padStart(2, '0')}:00`;
                      return (
                        <div
                          key={hour}
                          onPointerDown={(e) => {
                            if (e.button !== 0 || isInteracting) return;
                            // Start Drag-to-Create
                            setDragCreation({
                              isCreating: true,
                              dateStr,
                              startY: e.clientY,
                              startTime: timeFormatted,
                              currentEndTime: `${String(Math.min(23, hour + 1)).padStart(2, '0')}:00`,
                              durationMinutes: 60,
                            });
                          }}
                          className="h-14 border-b border-gray-100 dark:border-gray-800/80 hover:bg-rose-50/20 dark:hover:bg-blue-900/10 cursor-pointer relative"
                        >
                          {/* Half-hour subtle dashed line */}
                          <div className="absolute inset-x-0 top-1/2 border-b border-dashed border-gray-100 dark:border-[#1a1e24]/60 pointer-events-none" />
                        </div>
                      );
                    })}

                    {/* Live Drag-to-Create Selection Box */}
                    {isCreatingHere && dragCreation && (() => {
                      const createConflicts = findConflictingEvents(
                        {
                          startDate: dateStr,
                          startTime: dragCreation.startTime,
                          endTime: dragCreation.currentEndTime,
                        },
                        activeEvents
                      );
                      const hasCreateConflict = createConflicts.length > 0;
                      return (
                      <div
                        style={{
                          top: `${createTopPercent}%`,
                          height: `${createHeightPercent}%`,
                          left: '4px',
                          right: '4px',
                        }}
                        className={`absolute z-30 rounded-lg border-2 shadow-md pointer-events-none flex flex-col justify-between p-1.5 ${
                          hasCreateConflict
                            ? 'bg-amber-500/25 border-amber-500'
                            : 'bg-rose-500/25 border-rose-500'
                        }`}
                      >
                        <div className="flex flex-wrap items-center gap-1">
                          <div className={`${hasCreateConflict ? 'bg-amber-600' : 'bg-rose-600'} text-white text-[10px] font-mono font-bold px-2 py-0.5 rounded shadow-sm w-fit flex items-center gap-1`}>
                            <Clock className="w-3 h-3" />
                            <span>
                              {dragCreation.startTime} – {dragCreation.currentEndTime} ({formatLiveDuration(dragCreation.durationMinutes, lang)})
                            </span>
                          </div>
                          {hasCreateConflict && (
                            <div className="bg-amber-950/90 text-amber-200 border border-amber-400/60 text-[10px] font-bold px-2 py-0.5 rounded shadow-sm flex items-center gap-1">
                              <AlertTriangle className="w-3 h-3 shrink-0" />
                              <span className="truncate max-w-[140px]">
                                {lang === 'vi'
                                  ? `Trùng: ${createConflicts.map((c) => c.title).join(', ')}`
                                  : `Conflict: ${createConflicts.map((c) => c.title).join(', ')}`}
                              </span>
                            </div>
                          )}
                        </div>
                        <span className={`text-[11px] font-semibold ${hasCreateConflict ? 'text-amber-700 dark:text-amber-300' : 'text-rose-700 dark:text-rose-300'}`}>
                          {hasCreateConflict
                            ? lang === 'vi'
                              ? '(Đang trùng lịch — thả để mở cảnh báo)'
                              : '(Overlap detected — release to review)'
                            : lang === 'vi'
                            ? '(Thả chuột để thêm sự kiện)'
                            : '(Release to create event)'}
                        </span>
                      </div>
                      );
                    })()}

                    {/* Real-time Current Time Line (Red) */}
                    {isToday && (
                      <div
                        style={{ top: `${currentTimeTopPercent}%` }}
                        className="absolute inset-x-0 z-20 pointer-events-none flex items-center"
                      >
                        <div className="w-2.5 h-2.5 rounded-full bg-red-500 -ml-1.5 shadow-sm" />
                        <div className="flex-1 h-0.5 bg-red-500 shadow-sm" />
                      </div>
                    )}

                    {/* Ghost Preview Card when Dragging or Resizing existing event */}
                    {showGhostHere && dndState?.initialEvent && dndState.currentPreview && (() => {
                      const ghostConflicts = findConflictingEvents(
                        {
                          id: dndState.initialEvent.id,
                          startDate: dateStr,
                          startTime: dndState.currentPreview.startTime,
                          endTime: dndState.currentPreview.endTime,
                          allDay: dndState.initialEvent.allDay,
                        },
                        activeEvents
                      );
                      const hasGhostConflict = ghostConflicts.length > 0;
                      return (
                      <div
                        style={{
                          top: `${ghostTopPercent}%`,
                          height: `${ghostHeightPercent}%`,
                          left: '4px',
                          right: '4px',
                          backgroundColor: hasGhostConflict ? '#f59e0b33' : `${dndState.initialEvent.color}33`,
                          borderColor: hasGhostConflict ? '#f59e0b' : dndState.initialEvent.color,
                        }}
                        className="absolute z-30 rounded-md p-1.5 border-2 border-dashed shadow-lg pointer-events-none flex flex-col justify-between transition-all"
                      >
                        {/* Live Floating Tooltip Badge */}
                        <div className={`absolute -top-7 left-1/2 -translate-x-1/2 text-white text-[11px] px-2.5 py-0.5 rounded-md shadow-xl whitespace-nowrap z-40 font-medium flex items-center gap-1.5 border backdrop-blur-xs ${
                          hasGhostConflict
                            ? 'bg-amber-950/95 border-amber-400/70 text-amber-100'
                            : 'bg-gray-900/95 border-white/10'
                        }`}>
                          {hasGhostConflict ? (
                            <AlertTriangle className="w-3 h-3 text-amber-400 shrink-0" />
                          ) : (
                            <Clock className="w-3 h-3 text-rose-400 shrink-0" />
                          )}
                          <span className="font-mono">
                            {dndState.currentPreview.startTime} – {dndState.currentPreview.endTime}
                          </span>
                          <span className="text-gray-300 font-sans">
                            ({formatLiveDuration(dndState.currentPreview.durationMinutes, lang)})
                          </span>
                          {hasGhostConflict && (
                            <span className="text-amber-300 font-bold">
                              · {lang === 'vi' ? `Trùng ${ghostConflicts[0].title}` : `Overlaps ${ghostConflicts[0].title}`}
                            </span>
                          )}
                        </div>

                        <div>
                          <div className="flex items-center gap-1 font-semibold text-xs truncate" style={{ color: hasGhostConflict ? '#f59e0b' : dndState.initialEvent.color }}>
                            <span>{dndState.initialEvent.title}</span>
                          </div>
                        </div>
                      </div>
                      );
                    })()}

                    {/* Timed Events */}
                    {Array.from(layoutMap.entries()).map(([eventId, layout]) => {
                      const ev = activeEvents.find((e) => e.id === eventId);
                      if (!ev) return null;

                      const isCurrentlyActive = isInteracting && dndState?.eventId === ev.id;
                      const isOverlapping = layout.widthPercent < 90;

                      return (
                        <div
                          key={ev.id}
                          onPointerDown={(e) => {
                            if (e.button !== 0) return;
                            e.stopPropagation();
                            onStartDrag?.(ev, e.clientX, e.clientY);
                          }}
                          onClick={(e) => {
                            e.stopPropagation();
                            if (!isInteracting) {
                              onSelectEvent(ev, e.currentTarget);
                            }
                          }}
                          style={{
                            top: `${layout.topPercent}%`,
                            height: `${Math.max(layout.heightPercent, 2.2)}%`,
                            left: `${layout.leftPercent}%`,
                            width: `${layout.widthPercent}%`,
                            backgroundColor: ev.color,
                            opacity: isCurrentlyActive ? 0.35 : 1,
                            zIndex: isCurrentlyActive ? 50 : (layout.zIndex || 10),
                          }}
                          className={`absolute rounded-md p-1.5 text-white shadow-sm cursor-grab active:cursor-grabbing overflow-hidden transition-all duration-150 hover:brightness-105 flex flex-col justify-between group/card hover:z-40 hover:!left-[2%] hover:!w-[96%] hover:shadow-xl hover:ring-2 hover:ring-white/40 ${
                            isCurrentlyActive
                              ? 'border border-white/20 ring-2 ring-rose-400'
                              : isOverlapping
                              ? 'border border-amber-300/90 ring-1 ring-amber-400/60'
                              : 'border border-white/20'
                          }`}
                        >
                          <div>
                            <div className="flex items-center gap-1 font-semibold text-xs truncate">
                              {ev.meetUrl && <Video className="w-3 h-3 shrink-0" />}
                              {ev.type === 'task' && <Check className="w-3 h-3 shrink-0 stroke-[3]" />}
                              <span className={`truncate flex-1 ${ev.isCompleted ? 'line-through' : ''}`}>
                                {ev.title}
                              </span>
                              {isOverlapping && (
                                <span
                                  title={lang === 'vi' ? 'Trùng khung giờ với sự kiện khác' : 'Time conflict with another event'}
                                  className="shrink-0 inline-flex items-center gap-0.5 px-1 py-0.5 rounded bg-amber-950/60 text-amber-200 border border-amber-300/60 text-[9px] font-bold leading-none"
                                >
                                  <AlertTriangle className="w-2.5 h-2.5" />
                                  <span className="hidden sm:inline">{lang === 'vi' ? 'Trùng' : 'Overlap'}</span>
                                </span>
                              )}
                            </div>
                            <div className="text-[10px] text-white/90 font-mono mt-0.5 truncate">
                              {ev.startTime} – {ev.endTime}
                            </div>
                          </div>

                          {ev.location && (
                            <div className="flex items-center gap-0.5 text-[9px] text-white/80 truncate mt-0.5">
                              <MapPin className="w-2.5 h-2.5 shrink-0" />
                              <span className="truncate">{ev.location}</span>
                            </div>
                          )}

                          {/* Resize Handle at Bottom Edge (unobtrusive, only visible on card hover) */}
                          <div
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              onStartResize?.(ev, e.clientY);
                            }}
                            className="absolute inset-x-0 bottom-0 h-2 cursor-ns-resize hover:bg-white/30 transition-all flex items-center justify-center opacity-0 group-hover/card:opacity-100 rounded-b-md"
                            title={lang === 'vi' ? 'Kéo để co giãn thời lượng' : 'Drag to resize duration'}
                          >
                            <div className="w-6 h-0.5 bg-white/70 rounded-full shadow-xs" />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

