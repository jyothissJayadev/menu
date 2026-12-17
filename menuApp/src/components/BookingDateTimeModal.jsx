// src/components/BookingDateTimeModal.jsx
import React, { useMemo, useRef, useState, useEffect } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Platform,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, FONTS, SHADOWS } from '../theme/colors';

const WEEKDAYS_MON_FIRST = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const HOURS = ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12'];
const MINUTES = ['00', '05', '10', '15', '20', '25', '30', '35', '40', '45', '50', '55'];
const PERIODS = ['AM', 'PM'];
const WHEEL_ITEM_HEIGHT = 40;
const WHEEL_WINDOW_HEIGHT = WHEEL_ITEM_HEIGHT * 3;

function formatISO(year, monthIndex, day) {
  return `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function buildMonths(monthCount = 6) {
  const now = new Date();
  const baseYear = now.getFullYear();
  const baseMonth = now.getMonth();
  const todayStr = formatISO(baseYear, baseMonth, now.getDate());

  const months = [];
  for (let offset = 0; offset < monthCount; offset++) {
    const d = new Date(baseYear, baseMonth + offset, 1);
    const year = d.getFullYear();
    const month = d.getMonth();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const leadingBlanks = (d.getDay() + 6) % 7;

    const cells = [];
    for (let i = 0; i < leadingBlanks; i++) {
      cells.push({ key: `blank-${year}-${month}-${i}`, blank: true });
    }
    for (let day = 1; day <= daysInMonth; day++) {
      const iso = formatISO(year, month, day);
      const colIndex = (leadingBlanks + day - 1) % 7;
      cells.push({
        key: iso,
        blank: false,
        day,
        iso,
        isPast: iso < todayStr,
        isToday: iso === todayStr,
        isWeekend: colIndex === 5 || colIndex === 6,
      });
    }

    months.push({
      key: `${year}-${month}`,
      label: `${MONTH_NAMES[month]} ${year}`,
      cells,
    });
  }

  return months;
}

function formatLongDate(dateStr) {
  if (!dateStr) return '';
  try {
    const [year, month, day] = dateStr.split('-').map(Number);
    const d = new Date(year, month - 1, day);
    const weekday = d.toLocaleDateString('en-IN', { weekday: 'short' });
    const monthName = d.toLocaleDateString('en-IN', { month: 'short' });
    return `${weekday}, ${day} ${monthName} ${year}`;
  } catch {
    return dateStr;
  }
}

function parseTime(str) {
  if (!str || str.includes('ASAP')) {
    return { hour: '04', minute: '00', period: 'PM' };
  }
  const match = str.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (match) {
    const h = match[1].padStart(2, '0');
    const m = match[2];
    const p = match[3].toUpperCase();
    return {
      hour: HOURS.includes(h) ? h : '04',
      minute: MINUTES.includes(m) ? m : '00',
      period: PERIODS.includes(p) ? p : 'PM',
    };
  }
  return { hour: '04', minute: '00', period: 'PM' };
}

const DrumWheelColumn = ({ items, value, onChange, label, onScrollLock }) => {
  const scrollRef = useRef(null);
  const isUserDraggingRef = useRef(false);
  const programmaticTargetRef = useRef(null);
  const programmaticTimerRef = useRef(null);
  const webSnapTimerRef = useRef(null);

  const selectedIndex = items.indexOf(value) !== -1 ? items.indexOf(value) : 0;

  useEffect(() => {
    if (isUserDraggingRef.current || programmaticTargetRef.current !== null) {
      return;
    }
    const frame = requestAnimationFrame(() => {
      scrollRef.current?.scrollTo({
        y: selectedIndex * WHEEL_ITEM_HEIGHT,
        animated: false,
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [selectedIndex, items.length]);

  useEffect(() => {
    return () => {
      if (programmaticTimerRef.current) clearTimeout(programmaticTimerRef.current);
      if (webSnapTimerRef.current) clearTimeout(webSnapTimerRef.current);
    };
  }, []);

  const scrollToIndex = (targetIdx, animated = true) => {
    const clamped = Math.max(0, Math.min(items.length - 1, targetIdx));
    programmaticTargetRef.current = clamped;
    if (programmaticTimerRef.current) clearTimeout(programmaticTimerRef.current);
    programmaticTimerRef.current = setTimeout(() => {
      programmaticTargetRef.current = null;
    }, 350);

    if (items[clamped] !== value) {
      Haptics.selectionAsync().catch(() => {});
      onChange(items[clamped]);
    }
    scrollRef.current?.scrollTo({
      y: clamped * WHEEL_ITEM_HEIGHT,
      animated,
    });
  };

  const step = (delta) => {
    scrollToIndex(selectedIndex + delta, true);
  };

  const commitOffset = (offsetY, snapIfNeeded = false) => {
    const idx = Math.max(0, Math.min(items.length - 1, Math.round(offsetY / WHEEL_ITEM_HEIGHT)));
    if (items[idx] && items[idx] !== value) {
      Haptics.selectionAsync().catch(() => {});
      onChange(items[idx]);
    }
    if (snapIfNeeded) {
      const targetY = idx * WHEEL_ITEM_HEIGHT;
      if (Math.abs(offsetY - targetY) > 1) {
        scrollRef.current?.scrollTo({ y: targetY, animated: true });
      }
    }
  };

  const handleScroll = (e) => {
    const offsetY = e.nativeEvent.contentOffset.y;
    const idx = Math.max(0, Math.min(items.length - 1, Math.round(offsetY / WHEEL_ITEM_HEIGHT)));

    if (programmaticTargetRef.current !== null) {
      if (Math.abs(offsetY - programmaticTargetRef.current * WHEEL_ITEM_HEIGHT) <= 2) {
        programmaticTargetRef.current = null;
      }
      return;
    }

    if (items[idx] && items[idx] !== value) {
      Haptics.selectionAsync().catch(() => {});
      onChange(items[idx]);
    }

    if (Platform.OS === 'web') {
      if (webSnapTimerRef.current) clearTimeout(webSnapTimerRef.current);
      webSnapTimerRef.current = setTimeout(() => {
        commitOffset(offsetY, true);
      }, 90);
    }
  };

  const handleScrollBeginDrag = () => {
    isUserDraggingRef.current = true;
    programmaticTargetRef.current = null;
    onScrollLock?.(true);
  };

  const handleScrollEndDrag = (e) => {
    onScrollLock?.(false);
    const vy = e.nativeEvent.velocity?.y ?? 0;
    if (Math.abs(vy) < 0.05) {
      isUserDraggingRef.current = false;
      commitOffset(e.nativeEvent.contentOffset.y, true);
    }
  };

  const handleMomentumScrollEnd = (e) => {
    isUserDraggingRef.current = false;
    onScrollLock?.(false);
    commitOffset(e.nativeEvent.contentOffset.y, true);
  };

  const handleWheelLayout = () => {
    if (!isUserDraggingRef.current && programmaticTargetRef.current === null) {
      scrollRef.current?.scrollTo({
        y: selectedIndex * WHEEL_ITEM_HEIGHT,
        animated: false,
      });
    }
  };

  return (
    <View style={styles.wheelCol}>
      <Text style={styles.wheelLabel}>{label}</Text>
      <TouchableOpacity
        style={styles.wheelArrowBtn}
        onPress={() => step(-1)}
        disabled={selectedIndex === 0}
        activeOpacity={0.7}
        accessibilityLabel={`Previous ${label}`}
      >
        <Ionicons
          name="chevron-up"
          size={18}
          color={selectedIndex === 0 ? COLORS.border : COLORS.textSecondary}
        />
      </TouchableOpacity>

      <View
        style={styles.wheelWindow}
        onTouchStart={() => onScrollLock?.(true)}
        onTouchEnd={() => {
          if (!isUserDraggingRef.current) onScrollLock?.(false);
        }}
        onTouchCancel={() => {
          isUserDraggingRef.current = false;
          onScrollLock?.(false);
        }}
      >
        <View pointerEvents="none" style={styles.wheelHighlightBand} />
        <ScrollView
          ref={scrollRef}
          showsVerticalScrollIndicator={false}
          nestedScrollEnabled
          snapToInterval={WHEEL_ITEM_HEIGHT}
          decelerationRate="fast"
          bounces={false}
          overScrollMode="never"
          scrollEventThrottle={16}
          onLayout={handleWheelLayout}
          onScroll={handleScroll}
          onScrollBeginDrag={handleScrollBeginDrag}
          onScrollEndDrag={handleScrollEndDrag}
          onMomentumScrollEnd={handleMomentumScrollEnd}
          contentContainerStyle={styles.wheelScrollContent}
        >
          {items.map((item, idx) => {
            const isSelected = idx === selectedIndex;
            return (
              <TouchableOpacity
                key={item}
                style={styles.wheelSlot}
                onPress={() => scrollToIndex(idx, true)}
                activeOpacity={0.75}
                accessibilityRole="button"
                accessibilityState={{ selected: isSelected }}
                accessibilityLabel={`${label} ${item}`}
              >
                <Text style={isSelected ? styles.wheelItemActive : styles.wheelItemMuted}>
                  {item}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      <TouchableOpacity
        style={styles.wheelArrowBtn}
        onPress={() => step(1)}
        disabled={selectedIndex === items.length - 1}
        activeOpacity={0.7}
        accessibilityLabel={`Next ${label}`}
      >
        <Ionicons
          name="chevron-down"
          size={18}
          color={selectedIndex === items.length - 1 ? COLORS.border : COLORS.textSecondary}
        />
      </TouchableOpacity>
    </View>
  );
};

export const BookingDateTimeModal = ({
  visible,
  initialDate = '',
  initialTime = '',
  onClose,
  onConfirm,
}) => {
  const months = useMemo(() => buildMonths(6), []);
  const [modalStep, setModalStep] = useState('date');
  const [draftDate, setDraftDate] = useState(initialDate || '');
  const [draftTime, setDraftTime] = useState(initialTime || '04:00 PM');
  const [wheelLocked, setWheelLocked] = useState(false);

  useEffect(() => {
    if (visible) {
      setModalStep('date');
      setWheelLocked(false);
      setDraftDate(initialDate || '');
      setDraftTime(initialTime && !initialTime.includes('ASAP') ? initialTime : '04:00 PM');
    }
  }, [visible, initialDate, initialTime]);

  const { hour, minute, period } = parseTime(draftTime);
  const updateTime = (h, m, p) => setDraftTime(`${h}:${m} ${p}`);

  const handlePickDate = (iso) => {
    setDraftDate(iso);
    setModalStep('time');
  };

  const handleConfirm = () => {
    if (!draftDate || !draftTime) return;
    onConfirm(draftDate, draftTime);
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.sheet}>
          {/* Header */}
          <View style={styles.header}>
            <View style={styles.headerLeft}>
              {modalStep === 'time' && (
                <TouchableOpacity
                  style={styles.backBtn}
                  onPress={() => setModalStep('date')}
                  accessibilityLabel="Back to date selection"
                >
                  <Ionicons name="chevron-back" size={18} color={COLORS.textSecondary} />
                </TouchableOpacity>
              )}
              <Text style={styles.headerTitle}>
                {modalStep === 'date' ? 'Select Date' : 'Select Time'}
              </Text>
            </View>
            <TouchableOpacity style={styles.closeBtn} onPress={onClose} accessibilityLabel="Close">
              <Ionicons name="close" size={20} color={COLORS.textSecondary} />
            </TouchableOpacity>
          </View>

          {modalStep === 'date' ? (
            <>
              {/* Sticky Mon-Sun Header */}
              <View style={styles.weekHeader}>
                {WEEKDAYS_MON_FIRST.map((day) => (
                  <Text key={day} style={styles.weekDayText}>
                    {day}
                  </Text>
                ))}
              </View>

              <ScrollView style={styles.calendarScroll} contentContainerStyle={styles.calendarContent}>
                {months.map((month) => (
                  <View key={month.key} style={styles.monthBlock}>
                    <Text style={styles.monthLabel}>{month.label}</Text>
                    <View style={styles.daysGrid}>
                      {month.cells.map((cell) => {
                        if (cell.blank) {
                          return <View key={cell.key} style={styles.dayCellWrapper} />;
                        }

                        if (cell.isPast) {
                          return (
                            <View key={cell.key} style={styles.dayCellWrapper}>
                              <Text style={styles.dayTextPast}>{cell.day}</Text>
                            </View>
                          );
                        }

                        const isSelected = cell.iso === draftDate;
                        return (
                          <View key={cell.key} style={styles.dayCellWrapper}>
                            <TouchableOpacity
                              style={[
                                styles.dayBtn,
                                cell.isToday && !isSelected && styles.dayBtnToday,
                                isSelected && styles.dayBtnSelected,
                              ]}
                              onPress={() => handlePickDate(cell.iso)}
                              activeOpacity={0.75}
                            >
                              <Text
                                style={[
                                  styles.dayText,
                                  cell.isWeekend && !isSelected && styles.dayTextWeekend,
                                  cell.isToday && !isSelected && styles.dayTextToday,
                                  isSelected && styles.dayTextSelected,
                                ]}
                              >
                                {cell.day}
                              </Text>
                            </TouchableOpacity>
                          </View>
                        );
                      })}
                    </View>
                  </View>
                ))}
              </ScrollView>
            </>
          ) : (
            <>
              <ScrollView
                style={styles.timeScroll}
                contentContainerStyle={styles.timeContent}
                scrollEnabled={!wheelLocked}
              >
                {/* Selected Date Pill */}
                <View style={styles.selectedDateBanner}>
                  <View style={styles.selectedDateLeft}>
                    <Ionicons name="calendar-outline" size={16} color={COLORS.primary} />
                    <Text style={styles.selectedDateText}>{formatLongDate(draftDate)}</Text>
                  </View>
                  <TouchableOpacity onPress={() => setModalStep('date')}>
                    <Text style={styles.changeDateLink}>Change Date</Text>
                  </TouchableOpacity>
                </View>

                {/* Digital Readout */}
                <View style={styles.readoutContainer}>
                  <View style={styles.readoutRow}>
                    <Ionicons name="time-outline" size={18} color={COLORS.primary} />
                    <Text style={styles.readoutClock}>{`${hour}:${minute}`}</Text>
                    <View style={styles.readoutPeriodBadge}>
                      <Text style={styles.readoutPeriodText}>{period}</Text>
                    </View>
                  </View>
                  <Text style={styles.readoutHint}>Scroll, tap, or use arrows to set pickup time</Text>
                </View>

                {/* Alarm Drum Wheel */}
                <View style={styles.drumCard}>
                  <View style={styles.drumRow}>
                    <DrumWheelColumn
                      items={HOURS}
                      value={hour}
                      onChange={(h) => updateTime(h, minute, period)}
                      label="Hour"
                      onScrollLock={setWheelLocked}
                    />
                    <Text style={styles.colon}>:</Text>
                    <DrumWheelColumn
                      items={MINUTES}
                      value={minute}
                      onChange={(m) => updateTime(hour, m, period)}
                      label="Minute"
                      onScrollLock={setWheelLocked}
                    />
                    <View style={{ width: 8 }} />
                    <DrumWheelColumn
                      items={PERIODS}
                      value={period}
                      onChange={(p) => updateTime(hour, minute, p)}
                      label="AM/PM"
                      onScrollLock={setWheelLocked}
                    />
                  </View>
                </View>
              </ScrollView>

              {/* Footer */}
              <View style={styles.footer}>
                <TouchableOpacity
                  style={styles.backFooterBtn}
                  onPress={() => setModalStep('date')}
                  activeOpacity={0.8}
                >
                  <Text style={styles.backFooterText}>Back</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.confirmBtn}
                  onPress={handleConfirm}
                  activeOpacity={0.85}
                >
                  <Ionicons name="checkmark" size={16} color={COLORS.textWhite} />
                  <Text style={styles.confirmText}>Confirm Date & Time</Text>
                </TouchableOpacity>
              </View>
            </>
          )}
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(26, 16, 43, 0.55)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: COLORS.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: '86%',
    paddingBottom: Platform.OS === 'ios' ? 20 : 8,
    ...SHADOWS.lg,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderLight,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  backBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: COLORS.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontFamily: FONTS.display,
    fontSize: 19,
    fontWeight: '700',
    color: COLORS.textPrimary,
    letterSpacing: -0.2,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: COLORS.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
  },
  weekHeader: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderLight,
    backgroundColor: COLORS.surface,
  },
  weekDayText: {
    width: `${100 / 7}%`,
    textAlign: 'center',
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  calendarScroll: {
    maxHeight: 420,
  },
  calendarContent: {
    paddingHorizontal: 16,
    paddingVertical: 14,
    gap: 20,
  },
  monthBlock: {
    marginBottom: 8,
  },
  monthLabel: {
    fontSize: 14,
    fontWeight: '800',
    color: COLORS.textPrimary,
    marginBottom: 10,
    paddingHorizontal: 4,
  },
  daysGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  dayCellWrapper: {
    width: `${100 / 7}%`,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayBtnToday: {
    borderWidth: 2,
    borderColor: COLORS.primary,
  },
  dayBtnSelected: {
    backgroundColor: COLORS.primary,
    ...SHADOWS.sm,
  },
  dayText: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  dayTextPast: {
    fontSize: 14,
    fontWeight: '500',
    color: COLORS.disabled,
    textDecorationLine: 'line-through',
  },
  dayTextWeekend: {
    color: COLORS.danger,
  },
  dayTextToday: {
    color: COLORS.primaryDark,
    fontWeight: '800',
  },
  dayTextSelected: {
    color: COLORS.textWhite,
    fontWeight: '800',
  },
  timeScroll: {
    maxHeight: 420,
  },
  timeContent: {
    padding: 18,
    gap: 16,
  },
  selectedDateBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: COLORS.primarySoft,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  selectedDateLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  selectedDateText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  changeDateLink: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.primaryDark,
    textDecorationLine: 'underline',
  },
  readoutContainer: {
    alignItems: 'center',
    paddingVertical: 4,
  },
  readoutRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  readoutClock: {
    fontFamily: FONTS.display,
    fontSize: 32,
    fontWeight: '700',
    color: COLORS.primaryDark,
    letterSpacing: -0.5,
    fontVariant: ['tabular-nums'],
  },
  readoutPeriodBadge: {
    backgroundColor: COLORS.primaryLight,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  readoutPeriodText: {
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.primary,
  },
  readoutHint: {
    fontSize: 11,
    fontWeight: '500',
    color: COLORS.textSecondary,
    marginTop: 4,
  },
  drumCard: {
    backgroundColor: COLORS.primarySoft,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
    paddingVertical: 14,
    paddingHorizontal: 12,
  },
  drumRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  wheelCol: {
    alignItems: 'center',
    width: 64,
  },
  wheelLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: COLORS.textLight,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginBottom: 4,
  },
  wheelArrowBtn: {
    width: 36,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  wheelWindow: {
    width: 64,
    height: WHEEL_WINDOW_HEIGHT,
    position: 'relative',
    overflow: 'hidden',
  },
  wheelHighlightBand: {
    position: 'absolute',
    top: WHEEL_ITEM_HEIGHT,
    left: 0,
    right: 0,
    height: WHEEL_ITEM_HEIGHT,
    backgroundColor: 'rgba(109, 60, 196, 0.14)',
    borderTopWidth: 2,
    borderBottomWidth: 2,
    borderColor: COLORS.accent,
    borderRadius: 10,
  },
  wheelScrollContent: {
    paddingVertical: WHEEL_ITEM_HEIGHT,
  },
  wheelSlot: {
    width: '100%',
    height: WHEEL_ITEM_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  wheelItemMuted: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.textLight,
  },
  wheelItemActive: {
    fontSize: 20,
    fontWeight: '900',
    color: COLORS.primaryDark,
  },
  colon: {
    fontSize: 24,
    fontWeight: '900',
    color: COLORS.primary,
    marginTop: 14,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderTopWidth: 1,
    borderTopColor: COLORS.borderLight,
    backgroundColor: COLORS.background,
  },
  backFooterBtn: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  backFooterText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  confirmBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: COLORS.primary,
    ...SHADOWS.sm,
  },
  confirmText: {
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.textWhite,
  },
});
