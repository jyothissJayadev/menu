import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { COLORS, TYPE } from '../theme/colors';

export function ActivityTable({ title, rows, showQty = false }) {
  const [width, setWidth] = useState(0);
  const stacked = width < (showQty ? 350 : 300);
  return (
    <View style={styles.activityCard} onLayout={event => setWidth(event.nativeEvent.layout.width)}>
      <Text style={styles.activityTitle}>{title}</Text>
      <View style={[styles.activityRow, styles.activityHeader]}>
        <Text style={[styles.activityHeading, styles.statusColumn]}>Status</Text>
        {showQty && <Text style={[styles.activityHeading, styles.qtyColumn]}>Qty</Text>}
        <Text style={[styles.activityHeading, stacked ? styles.whenColumn : styles.dateColumn]}>
          {stacked ? 'Date & time' : 'Date'}
        </Text>
        {!stacked && <Text style={[styles.activityHeading, styles.timeColumn]}>Time</Text>}
      </View>
      {rows.map(({ label, date, time, actor, qty, details }, index) => (
        <View key={index} style={styles.entry} accessible>
          <View style={styles.activityRow}>
            <Text style={[styles.activityStatus, styles.statusColumn]}>{label}</Text>
            {showQty && <Text style={[styles.activityValue, styles.qtyColumn]}>{qty ?? '—'}</Text>}
            {stacked ? (
              <Text style={[styles.activityValue, styles.whenColumn]}>{date}{'\n'}{time}</Text>
            ) : (
              <>
                <Text style={[styles.activityValue, styles.dateColumn]}>{date}</Text>
                <Text style={[styles.activityValue, styles.timeColumn]}>{time}</Text>
              </>
            )}
          </View>
          {!!(actor || details) && (
            <Text style={styles.activityActor}>{[actor, details].filter(Boolean).join(' · ')}</Text>
          )}
        </View>
      ))}
      {!rows.length && <Text style={styles.empty}>No activity yet</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  entry: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: COLORS.borderLight },
  qtyColumn: { width: 34, textAlign: 'center' },
  whenColumn: { width: 94, textAlign: 'right' },
  empty: { ...TYPE.footnote, padding: 12, color: COLORS.textSecondary },
  activityCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    marginBottom: 8,
  },
  activityTitle: {
    ...TYPE.subhead,
    fontWeight: '700',
    color: COLORS.textPrimary,
    padding: 12,
  },
  activityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 6,
  },
  activityHeader: {
    backgroundColor: COLORS.surfaceAlt,
    paddingVertical: 7,
  },
  activityHeading: { ...TYPE.caption, fontWeight: '700', color: COLORS.primaryDark },
  statusColumn: { flex: 1.35, minWidth: 0 },
  dateColumn: { flex: 1.1, minWidth: 0 },
  timeColumn: { flex: 0.85, minWidth: 0, textAlign: 'right' },
  activityStatus: { ...TYPE.footnote, fontWeight: '600', color: COLORS.textPrimary },
  activityActor: { ...TYPE.caption, color: COLORS.textSecondary, paddingHorizontal: 12, paddingBottom: 10, marginTop: -5 },
  activityValue: { ...TYPE.caption, ...TYPE.tabular, color: COLORS.textPrimary },
});
