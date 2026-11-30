import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Circle, G } from 'react-native-svg';
import { api } from '../../lib/api';
import { ADMIN_COLORS, ActionButton } from './AdminComponents';

const PIPELINE_LEGEND = [
  { key: 'reported', label: 'Reported', color: ADMIN_COLORS.dotSlate },
  { key: 'under_review', label: 'Review', color: ADMIN_COLORS.dotAmber },
  { key: 'in_progress', label: 'In Progress', color: ADMIN_COLORS.dotBlue },
  { key: 'resolved', label: 'Resolved', color: ADMIN_COLORS.dotGreen },
];

const RING_SIZE = 124;
const RING_STROKE = 13;
const RING_CENTER = RING_SIZE / 2;
const RING_RADIUS = (RING_SIZE - RING_STROKE) / 2;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

const ResolutionDonut = ({ breakdown, totalPipeline }) => {
  const resolvedCount = breakdown.resolved || 0;
  const resolutionPct = totalPipeline > 0 ? Math.round((resolvedCount / totalPipeline) * 100) : 0;

  let cumulativeOffset = 0;
  const arcs =
    totalPipeline > 0
      ? PIPELINE_LEGEND.map((stage) => {
          const count = breakdown[stage.key] || 0;
          if (count <= 0) return null;
          const dashLength = (count / totalPipeline) * RING_CIRCUMFERENCE;
          const arc = {
            key: stage.key,
            color: stage.color,
            dashArray: `${dashLength} ${RING_CIRCUMFERENCE}`,
            dashOffset: -cumulativeOffset,
          };
          cumulativeOffset += dashLength;
          return arc;
        }).filter(Boolean)
      : [];

  return (
    <View style={styles.donutWrap}>
      <Svg width={RING_SIZE} height={RING_SIZE}>
        <G rotation="-90" origin={`${RING_CENTER}, ${RING_CENTER}`}>
          <Circle
            cx={RING_CENTER}
            cy={RING_CENTER}
            r={RING_RADIUS}
            stroke="#F1F5F9"
            strokeWidth={RING_STROKE}
            fill="none"
          />
          {arcs.map((arc) => (
            <Circle
              key={arc.key}
              cx={RING_CENTER}
              cy={RING_CENTER}
              r={RING_RADIUS}
              stroke={arc.color}
              strokeWidth={RING_STROKE}
              strokeDasharray={arc.dashArray}
              strokeDashoffset={arc.dashOffset}
              strokeLinecap="butt"
              fill="none"
            />
          ))}
        </G>
      </Svg>
      <View style={styles.donutCenter} pointerEvents="none">
        <Text style={styles.donutPct}>{resolutionPct}%</Text>
        <Text style={styles.donutSub}>resolved</Text>
      </View>
    </View>
  );
};

export const AdminOverviewView = ({
  selectedWard,
  onOpenWorklist,
  onSelectWardAndOpenWorklist,
  onOpenNoticeComposer,
}) => {
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const fetchStats = useCallback(async () => {
    try {
      const params = selectedWard?.id ? { areaId: selectedWard.id } : undefined;
      const data = await api.adminStats(params);
      setStats(data);
    } catch {
      // fail gracefully
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [selectedWard?.id]);

  useEffect(() => {
    setLoading(true);
    fetchStats();
  }, [fetchStats]);

  const onRefresh = () => {
    setRefreshing(true);
    fetchStats();
  };

  if (loading && !stats) {
    return (
      <View style={styles.centerContainer}>
        <ActivityIndicator size="small" color={ADMIN_COLORS.obsidian} />
        <Text style={styles.loadingText}>Loading summary…</Text>
      </View>
    );
  }

  const breakdown = stats?.breakdownByStatus || {};
  const totalPipeline = PIPELINE_LEGEND.reduce((sum, s) => sum + (breakdown[s.key] || 0), 0);
  const topWards = stats?.topWards || [];
  const maxWardCount = Math.max(...topWards.map((w) => w.openIssueCount || 0), 1);
  const queuedEsc = stats?.queuedEscalations ?? stats?.totalEscalations ?? 0;

  const railItems = [
    {
      id: 'urgent',
      label: 'Urgent',
      count: stats?.urgentCount ?? 0,
      dot: ADMIN_COLORS.danger,
      onPress: () => onOpenWorklist?.({ segment: 'reports', urgentOnly: true, status: '' }),
    },
    {
      id: 'sla',
      label: 'SLA Queued',
      count: queuedEsc,
      dot: ADMIN_COLORS.dotAmber,
      onPress: () => onOpenWorklist?.({ segment: 'escalations', escalationStatus: 'queued' }),
    },
    {
      id: 'boundary',
      label: 'Boundary',
      count: stats?.unassignedCount ?? 0,
      dot: ADMIN_COLORS.dotBlue,
      onPress: () =>
        onOpenWorklist?.({ segment: 'reports', assignmentStatus: 'unassigned', status: '' }),
    },
  ];

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
    >
      {/* 1. Resolution Donut Ring + Interactive Stage Legend */}
      <View style={styles.heroSection}>
        <ResolutionDonut breakdown={breakdown} totalPipeline={totalPipeline} />

        <View style={styles.heroRight}>
          <Text style={styles.heroTitle}>{stats?.totalOpen ?? 0} open</Text>
          <Text style={styles.heroSub}>
            {totalPipeline} total · {selectedWard ? selectedWard.name : 'All 155 wards'}
          </Text>

          <View style={styles.legendList}>
            {PIPELINE_LEGEND.map((stage) => (
              <TouchableOpacity
                key={stage.key}
                style={styles.legendRow}
                activeOpacity={0.7}
                onPress={() => onOpenWorklist?.({ segment: 'reports', status: stage.key })}
              >
                <View style={[styles.dot, { backgroundColor: stage.color }]} />
                <Text style={styles.legendLabel}>{stage.label}</Text>
                <Text style={styles.legendCount}>{breakdown[stage.key] ?? 0}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>
      </View>

      {/* 2. Unified Priority Rail (1 container, hairline dividers) */}
      <View style={styles.railSection}>
        <View style={styles.priorityRail}>
          {railItems.map((item, idx) => (
            <TouchableOpacity
              key={item.id}
              style={[
                styles.railCell,
                idx < railItems.length - 1 && styles.railCellBorder,
              ]}
              activeOpacity={0.7}
              onPress={item.onPress}
            >
              <View style={styles.railTop}>
                <View style={[styles.dot, { backgroundColor: item.dot }]} />
                <Text style={styles.railCount}>{item.count}</Text>
              </View>
              <Text style={styles.railLabel} numberOfLines={1}>
                {item.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      {/* 3. Proportional Ward Hotspot Bars */}
      <View style={styles.wardsSection}>
        <Text style={styles.sectionTitle}>Ward hotspots</Text>
        {topWards.length === 0 ? (
          <Text style={styles.emptyText}>No unresolved reports mapped to GHMC wards.</Text>
        ) : (
          <View style={styles.barsList}>
            {topWards.map((ward, idx) => {
              const count = ward.openIssueCount || 0;
              const pct = Math.max(6, Math.round((count / maxWardCount) * 100));
              return (
                <TouchableOpacity
                  key={ward.wardId || idx}
                  style={styles.barRow}
                  onPress={() => onSelectWardAndOpenWorklist?.(ward)}
                  activeOpacity={0.7}
                >
                  <View style={styles.barHeader}>
                    <View style={styles.barNameWrap}>
                      <Text style={styles.wardName} numberOfLines={1}>
                        {ward.wardName}
                      </Text>
                      {!!ward.zone && (
                        <Text style={styles.wardZone} numberOfLines={1}>
                          · {ward.zone}
                        </Text>
                      )}
                    </View>
                    <View style={styles.barCountWrap}>
                      <Text style={styles.wardCount}>{count} open</Text>
                      <Ionicons name="chevron-forward" size={14} color={ADMIN_COLORS.slateMuted} />
                    </View>
                  </View>

                  <View style={styles.barTrack}>
                    <View style={[styles.barFill, { width: `${pct}%` }]} />
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        )}
      </View>

      {/* 4. Bottom Action */}
      <View style={styles.footerAction}>
        <ActionButton
          title={selectedWard ? `Issue notice for ${selectedWard.name}` : 'Issue public notice'}
          variant="secondary"
          icon="megaphone-outline"
          onPress={() => onOpenNoticeComposer?.(selectedWard)}
        />
      </View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: ADMIN_COLORS.white,
  },
  content: {
    paddingBottom: 110,
  },
  centerContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 30,
    backgroundColor: ADMIN_COLORS.white,
  },
  loadingText: {
    marginTop: 8,
    fontSize: 12.5,
    color: ADMIN_COLORS.slateMuted,
  },
  heroSection: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 24,
    paddingBottom: 24,
    gap: 22,
  },
  donutWrap: {
    width: RING_SIZE,
    height: RING_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  donutCenter: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  donutPct: {
    fontSize: 22,
    fontWeight: '800',
    color: ADMIN_COLORS.slateDark,
    letterSpacing: -0.4,
  },
  donutSub: {
    fontSize: 11,
    fontWeight: '600',
    color: ADMIN_COLORS.slateMuted,
    marginTop: -1,
  },
  heroRight: {
    flex: 1,
  },
  heroTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: ADMIN_COLORS.slateDark,
    letterSpacing: -0.3,
  },
  heroSub: {
    fontSize: 12,
    color: ADMIN_COLORS.slateMuted,
    marginTop: 2,
    marginBottom: 12,
  },
  legendList: {
    gap: 4,
  },
  legendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 5,
    gap: 8,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  legendLabel: {
    flex: 1,
    fontSize: 13,
    color: ADMIN_COLORS.slateBody,
  },
  legendCount: {
    fontSize: 13,
    fontWeight: '700',
    color: ADMIN_COLORS.slateDark,
  },
  railSection: {
    paddingHorizontal: 20,
    paddingBottom: 28,
  },
  priorityRail: {
    flexDirection: 'row',
    backgroundColor: ADMIN_COLORS.slateBg,
    borderColor: ADMIN_COLORS.slateBorder,
    borderWidth: 1,
    borderRadius: 14,
  },
  railCell: {
    flex: 1,
    paddingVertical: 16,
    paddingHorizontal: 10,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 78,
  },
  railCellBorder: {
    borderRightWidth: StyleSheet.hairlineWidth,
    borderRightColor: ADMIN_COLORS.slateBorder,
  },
  railTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  railCount: {
    fontSize: 20,
    fontWeight: '800',
    color: ADMIN_COLORS.slateDark,
  },
  railLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: ADMIN_COLORS.slateMuted,
    marginTop: 4,
  },
  wardsSection: {
    paddingHorizontal: 20,
    paddingTop: 4,
    paddingBottom: 10,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: ADMIN_COLORS.slateDark,
    marginBottom: 16,
  },
  barsList: {
    gap: 18,
  },
  barRow: {
    gap: 8,
  },
  barHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  barNameWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    gap: 4,
  },
  wardName: {
    fontSize: 13.5,
    fontWeight: '600',
    color: ADMIN_COLORS.slateDark,
    flexShrink: 1,
  },
  wardZone: {
    fontSize: 12,
    color: ADMIN_COLORS.slateMuted,
    flexShrink: 1,
  },
  barCountWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  wardCount: {
    fontSize: 12.5,
    fontWeight: '700',
    color: ADMIN_COLORS.slateBody,
  },
  barTrack: {
    height: 7,
    borderRadius: 3.5,
    backgroundColor: '#F1F5F9',
    overflow: 'hidden',
  },
  barFill: {
    height: '100%',
    borderRadius: 3.5,
    backgroundColor: ADMIN_COLORS.obsidian,
  },
  emptyText: {
    fontSize: 12.5,
    color: ADMIN_COLORS.slateMuted,
  },
  footerAction: {
    paddingHorizontal: 20,
    paddingTop: 24,
  },
});
