import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { api } from '../../lib/api';
import { timeAgo } from '../../lib/format';
import { enrichIssueImages } from '../../lib/images';
import { CATEGORIES_DATA } from '../../constants/categoriesData';
import {
  ADMIN_COLORS,
  ActionButton,
  AdminFilterSheet,
  AdminListHeader,
  AdminStatusBadge,
  FilterPill,
} from './AdminComponents';
import { AdminIssueDetailModal } from './AdminIssueDetailModal';

const REPORT_VIEWS = [
  { id: 'open', label: 'Open' },
  { id: 'reported', label: 'Reported' },
  { id: 'under_review', label: 'Review' },
  { id: 'in_progress', label: 'In Progress' },
  { id: 'resolved', label: 'Resolved' },
];

const ESCALATION_STATUSES = [
  { id: '', label: 'All' },
  { id: 'queued', label: 'Queued' },
  { id: 'acknowledged', label: 'Acknowledged' },
  { id: 'closed', label: 'Closed' },
];

export const AdminWorklistView = ({
  selectedWard,
  initialFilter,
  onFilterConsumed,
  onCountsChanged,
  queuedEscalationsCount,
  onInspectUser,
}) => {
  const [segment, setSegment] = useState('reports');
  const [searchText, setSearchText] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');

  // Reports state
  const [reports, setReports] = useState([]);
  const [reportsTotal, setReportsTotal] = useState(0);
  const [reportsPage, setReportsPage] = useState(1);
  const [reportsLoading, setReportsLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);

  const [reportView, setReportView] = useState('open');
  const [filterCategory, setFilterCategory] = useState('');
  const [urgentOnly, setUrgentOnly] = useState(false);
  const [unassignedOnly, setUnassignedOnly] = useState(false);
  const [hiddenOnly, setHiddenOnly] = useState(false);
  const [showFilterModal, setShowFilterModal] = useState(false);

  // Escalations state
  const [escalations, setEscalations] = useState([]);
  const [escStatus, setEscStatus] = useState('queued');
  const [escLoading, setEscLoading] = useState(false);
  const [escActionId, setEscActionId] = useState(null);

  const [refreshing, setRefreshing] = useState(false);

  // Issue Dossier modal
  const [activeIssueId, setActiveIssueId] = useState(null);
  const [activeIssuePreview, setActiveIssuePreview] = useState(null);
  const [activeEscalation, setActiveEscalation] = useState(null);

  // Apply deep-linked filter from Overview
  useEffect(() => {
    if (!initialFilter) return;
    if (initialFilter.segment) setSegment(initialFilter.segment);
    if (initialFilter.segment === 'reports' || !initialFilter.segment) {
      setReportView(initialFilter.status || 'open');
      setUrgentOnly(Boolean(initialFilter.urgentOnly));
      setUnassignedOnly(initialFilter.assignmentStatus === 'unassigned');
      setHiddenOnly(Boolean(initialFilter.hiddenOnly));
      setFilterCategory(initialFilter.categoryId || '');
    }
    if (initialFilter.escalationStatus !== undefined) {
      setEscStatus(initialFilter.escalationStatus);
    }
    onFilterConsumed?.();
  }, [initialFilter, onFilterConsumed]);

  // Debounce search query
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(searchText.trim()), 250);
    return () => clearTimeout(timer);
  }, [searchText]);

  const fetchReports = useCallback(
    async (page = 1, append = false) => {
      if (!append) setReportsLoading(true);
      try {
        const params = { page, limit: 30 };
        if (reportView === 'open') {
          params.openOnly = true;
        } else if (reportView) {
          params.status = reportView;
        }
        if (filterCategory) params.categoryId = filterCategory;
        if (urgentOnly) params.urgent = true;
        if (unassignedOnly) params.assignmentStatus = 'unassigned';
        if (hiddenOnly) params.hidden = true;
        if (selectedWard?.id && !unassignedOnly) params.areaId = selectedWard.id;
        if (debouncedQuery) params.q = debouncedQuery;

        const data = await api.adminReports(params);
        const enriched = await enrichIssueImages(data.items || [], {
          resolution: false,
          enabled: true,
        });
        setReports((prev) => (append ? [...prev, ...enriched] : enriched));
        setReportsTotal(data.total || 0);
        setReportsPage(page);
      } catch {
        if (!append) setReports([]);
      } finally {
        setReportsLoading(false);
        setLoadingMore(false);
        setRefreshing(false);
      }
    },
    [
      reportView,
      filterCategory,
      urgentOnly,
      unassignedOnly,
      hiddenOnly,
      selectedWard?.id,
      debouncedQuery,
    ]
  );

  const fetchEscalations = useCallback(async () => {
    setEscLoading(true);
    try {
      const params = { limit: 50 };
      if (escStatus) params.status = escStatus;
      if (selectedWard?.id) params.areaId = selectedWard.id;
      if (debouncedQuery) params.q = debouncedQuery;
      const data = await api.adminSlaEscalations(params);
      setEscalations(data.items || []);
    } catch {
      setEscalations([]);
    } finally {
      setEscLoading(false);
      setRefreshing(false);
    }
  }, [escStatus, selectedWard?.id, debouncedQuery]);

  useEffect(() => {
    if (segment === 'reports') {
      fetchReports(1, false);
    } else {
      fetchEscalations();
    }
  }, [segment, fetchReports, fetchEscalations]);

  const handleRefresh = () => {
    setRefreshing(true);
    onCountsChanged?.();
    if (segment === 'reports') {
      fetchReports(1, false);
    } else {
      fetchEscalations();
    }
  };

  const handleLoadMoreReports = () => {
    if (reportsLoading || loadingMore || reports.length >= reportsTotal) return;
    setLoadingMore(true);
    fetchReports(reportsPage + 1, true);
  };

  const handleUpdateEscalation = async (id, nextStatus) => {
    setEscActionId(id);
    try {
      await api.adminUpdateSlaEscalation(id, nextStatus);
      onCountsChanged?.();
      fetchEscalations();
    } catch {
      // ignore
    } finally {
      setEscActionId(null);
    }
  };

  const reportFilterCount =
    (reportView !== 'open' ? 1 : 0) +
    (filterCategory ? 1 : 0) +
    (urgentOnly ? 1 : 0) +
    (unassignedOnly ? 1 : 0) +
    (hiddenOnly ? 1 : 0);

  const escFilterCount = escStatus !== 'queued' ? 1 : 0;
  const activeFilterCount = segment === 'reports' ? reportFilterCount : escFilterCount;

  const activeFilterSummary =
    segment === 'reports'
      ? [
          reportView !== 'open' &&
            (REPORT_VIEWS.find((v) => v.id === reportView)?.label || reportView),
          urgentOnly && 'Urgent',
          unassignedOnly && 'Boundary alerts',
          hiddenOnly && 'Hidden',
          filterCategory &&
            (CATEGORIES_DATA.find((c) => c.id === filterCategory)?.shortName || filterCategory),
        ]
          .filter(Boolean)
          .join(' · ')
      : escStatus !== 'queued'
        ? ESCALATION_STATUSES.find((s) => s.id === escStatus)?.label || 'All'
        : '';

  const clearFilters = () => {
    if (segment === 'reports') {
      setReportView('open');
      setFilterCategory('');
      setUrgentOnly(false);
      setUnassignedOnly(false);
      setHiddenOnly(false);
    } else {
      setEscStatus('queued');
    }
  };

  const renderReportItem = ({ item }) => {
    const isHidden = Boolean(item.hiddenAt);
    const isUrgent =
      item.isUrgentHazard || item.priority === 'urgent' || item.priority === 'safety_hazard';
    const category =
      CATEGORIES_DATA.find((c) => c.id === item.categoryId) || {
        shortName: item.categoryName || 'Civic',
      };
    const engagementParts = [
      item.confirmationsCount > 0 && `${item.confirmationsCount} conf`,
      item.upvotes > 0 && `${item.upvotes} votes`,
    ].filter(Boolean);

    return (
      <TouchableOpacity
        style={[styles.card, isHidden && styles.cardMuted]}
        activeOpacity={0.75}
        onPress={() => {
          setActiveEscalation(null);
          setActiveIssuePreview(item);
          setActiveIssueId(item.id);
        }}
      >
        {/* Tier 3 Header: Ref + Category on left, single Status badge on right */}
        <View style={styles.cardTopRow}>
          <Text style={styles.cardHeaderMeta} numberOfLines={1}>
            <Text style={styles.refCode}>{item.publicRef || `#${item.id.slice(0, 6)}`}</Text>
            {' · '}
            {category.shortName || category.name}
          </Text>
          <AdminStatusBadge
            status={isUrgent && item.status !== 'resolved' ? 'urgent' : item.status}
            label={
              isHidden
                ? 'Hidden'
                : isUrgent && item.status !== 'resolved'
                  ? 'Urgent'
                  : undefined
            }
          />
        </View>

        {/* Tier 1 Body: Title + optional 64px thumbnail */}
        <View style={styles.cardMainRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.cardTitle} numberOfLines={2}>
              {item.title}
            </Text>
          </View>
          {item.image && (
            <Image
              source={typeof item.image === 'string' ? { uri: item.image } : item.image}
              style={styles.thumbImage}
              resizeMode="cover"
            />
          )}
        </View>

        {/* Tier 3 Footer: Ward + time (engagement shown only when non-zero) */}
        <View style={styles.cardFooterRow}>
          <Text style={styles.metaLine} numberOfLines={1}>
            {item.areaName || 'Unmatched boundary'} · {timeAgo(item.createdAt)}
          </Text>
          {engagementParts.length > 0 && (
            <Text style={styles.metaRight}>{engagementParts.join(' · ')}</Text>
          )}
        </View>
      </TouchableOpacity>
    );
  };

  const renderEscalationItem = ({ item }) => {
    const isQueued = item.status === 'queued';
    const isAcknowledged = item.status === 'acknowledged';

    return (
      <View style={styles.card}>
        <View style={styles.cardTopRow}>
          <Text style={styles.escStandard} numberOfLines={1}>
            {item.serviceStandardTitle || item.serviceStandardId || 'Citizen Charter SLA'}
          </Text>
          <AdminStatusBadge status={item.status} />
        </View>

        {item.issueId && (
          <TouchableOpacity
            style={styles.targetIssueRow}
            activeOpacity={0.75}
            onPress={() => {
              setActiveEscalation(item);
              setActiveIssuePreview(null);
              setActiveIssueId(item.issueId);
            }}
          >
            <View style={{ flex: 1 }}>
              <Text style={styles.targetIssueRef} numberOfLines={1}>
                {item.issuePublicRef || 'Target Issue'}
                {item.issueTitle ? ` — ${item.issueTitle}` : ''}
              </Text>
              <Text style={styles.targetIssueSub} numberOfLines={1}>
                {item.areaName || 'GHMC Jurisdiction'} · Escalated by @{item.userHandle || 'citizen'} ·{' '}
                {timeAgo(item.createdAt)}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color={ADMIN_COLORS.slateMuted} />
          </TouchableOpacity>
        )}

        {!!item.note && (
          <Text style={styles.escNote} numberOfLines={2}>
            “{item.note}”
          </Text>
        )}

        {(isQueued || isAcknowledged) && (
          <View style={styles.escActions}>
            {isQueued && (
              <ActionButton
                title="Acknowledge SLA"
                variant="primary"
                size="small"
                icon="checkmark-outline"
                loading={escActionId === item.id}
                onPress={() => handleUpdateEscalation(item.id, 'acknowledged')}
              />
            )}
            {isAcknowledged && (
              <ActionButton
                title="Mark Closed"
                variant="secondary"
                size="small"
                icon="checkmark-done-outline"
                loading={escActionId === item.id}
                onPress={() => handleUpdateEscalation(item.id, 'closed')}
              />
            )}
          </View>
        )}
      </View>
    );
  };

  return (
    <View style={styles.container}>
      <AdminListHeader
        tabs={[
          { id: 'reports', label: 'Reports' },
          { id: 'escalations', label: 'Escalations', count: queuedEscalationsCount },
        ]}
        activeTab={segment}
        onTabChange={setSegment}
        searchValue={searchText}
        onSearchChange={setSearchText}
        searchPlaceholder={
          segment === 'reports'
            ? 'Search ref, title, location, or @handle…'
            : 'Search issue ref, SLA standard, or note…'
        }
        filterCount={activeFilterCount}
        onFilterPress={() => setShowFilterModal(true)}
        activeFilterSummary={activeFilterSummary}
        onClearFilters={clearFilters}
      />

      {/* List Content */}
      {segment === 'reports' ? (
        reportsLoading ? (
          <View style={styles.centerBox}>
            <ActivityIndicator size="small" color={ADMIN_COLORS.obsidian} />
          </View>
        ) : reports.length === 0 ? (
          <View style={styles.emptyBox}>
            <Ionicons name="file-tray-outline" size={34} color={ADMIN_COLORS.slateMuted} />
            <Text style={styles.emptyTitle}>No Matching Reports</Text>
            <Text style={styles.emptySub}>
              {selectedWard
                ? `No reports found in ${selectedWard.name} for these filters.`
                : 'Try adjusting your search or status filter.'}
            </Text>
          </View>
        ) : (
          <FlatList
            data={reports}
            keyExtractor={(item) => item.id}
            renderItem={renderReportItem}
            contentContainerStyle={styles.listContent}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />}
            onEndReached={handleLoadMoreReports}
            onEndReachedThreshold={0.4}
            ListFooterComponent={
              loadingMore ? (
                <View style={{ paddingVertical: 14, alignItems: 'center' }}>
                  <ActivityIndicator size="small" color={ADMIN_COLORS.obsidian} />
                </View>
              ) : null
            }
          />
        )
      ) : escLoading ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="small" color={ADMIN_COLORS.obsidian} />
        </View>
      ) : escalations.length === 0 ? (
        <View style={styles.emptyBox}>
          <Ionicons name="checkmark-circle-outline" size={34} color={ADMIN_COLORS.dotGreen} />
          <Text style={styles.emptyTitle}>No Escalations Found</Text>
          <Text style={styles.emptySub}>
            {selectedWard
              ? `No SLA escalations in ${selectedWard.name} for this status.`
              : 'All citizen charter escalations in this bucket are cleared.'}
          </Text>
        </View>
      ) : (
        <FlatList
          data={escalations}
          keyExtractor={(item) => item.id}
          renderItem={renderEscalationItem}
          contentContainerStyle={styles.listContent}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />}
        />
      )}

      {/* Unified Filter Bottom Sheet */}
      <AdminFilterSheet
        visible={showFilterModal}
        title={segment === 'reports' ? 'Filter reports' : 'Filter escalations'}
        onClose={() => setShowFilterModal(false)}
        onReset={clearFilters}
      >
        {segment === 'reports' ? (
          <>
            <Text style={[styles.sheetSectionLabel, { marginTop: 0 }]}>Status</Text>
            <View style={styles.chipWrap}>
              {REPORT_VIEWS.map((view) => (
                <FilterPill
                  key={view.id}
                  label={view.label}
                  active={reportView === view.id}
                  onPress={() => setReportView(view.id)}
                />
              ))}
            </View>

            <Text style={styles.sheetSectionLabel}>Flags</Text>
            <View style={styles.chipWrap}>
              <FilterPill
                label="Urgent hazards"
                icon="alert-circle-outline"
                active={urgentOnly}
                onPress={() => setUrgentOnly((v) => !v)}
              />
              <FilterPill
                label="Boundary alerts"
                icon="locate-outline"
                active={unassignedOnly}
                onPress={() => setUnassignedOnly((v) => !v)}
              />
              <FilterPill
                label="Hidden"
                icon="eye-off-outline"
                active={hiddenOnly}
                onPress={() => setHiddenOnly((v) => !v)}
              />
            </View>

            <Text style={styles.sheetSectionLabel}>Category</Text>
            <View style={styles.chipWrap}>
              <FilterPill
                label="All Categories"
                active={!filterCategory}
                onPress={() => setFilterCategory('')}
              />
              {CATEGORIES_DATA.map((cat) => (
                <FilterPill
                  key={cat.id}
                  label={cat.shortName || cat.name}
                  icon={cat.icon}
                  active={filterCategory === cat.id}
                  onPress={() => setFilterCategory((prev) => (prev === cat.id ? '' : cat.id))}
                />
              ))}
            </View>
          </>
        ) : (
          <>
            <Text style={[styles.sheetSectionLabel, { marginTop: 0 }]}>Status</Text>
            <View style={styles.chipWrap}>
              {ESCALATION_STATUSES.map((st) => (
                <FilterPill
                  key={st.id || 'all'}
                  label={st.label}
                  active={escStatus === st.id}
                  onPress={() => setEscStatus(st.id)}
                />
              ))}
            </View>
          </>
        )}
      </AdminFilterSheet>

      {/* Issue Dossier Sheet */}
      <AdminIssueDetailModal
        visible={Boolean(activeIssueId)}
        issueId={activeIssueId}
        initialIssue={activeIssuePreview}
        linkedEscalation={activeEscalation}
        onClose={() => {
          setActiveIssueId(null);
          setActiveIssuePreview(null);
          setActiveEscalation(null);
        }}
        onUpdated={() => {
          onCountsChanged?.();
          if (segment === 'reports') fetchReports(1, false);
          else fetchEscalations();
        }}
        onInspectUser={onInspectUser}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: ADMIN_COLORS.slateBg,
  },
  listContent: {
    paddingTop: 14,
    paddingBottom: 110,
  },
  card: {
    backgroundColor: ADMIN_COLORS.white,
    borderWidth: 1,
    borderColor: ADMIN_COLORS.slateBorder,
    borderRadius: 14,
    marginHorizontal: 16,
    marginBottom: 12,
    padding: 16,
  },
  cardMuted: {
    backgroundColor: ADMIN_COLORS.slateBg,
    opacity: 0.78,
  },
  cardTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
    gap: 8,
  },
  cardHeaderMeta: {
    fontSize: 12,
    fontWeight: '500',
    color: ADMIN_COLORS.slateMuted,
    flex: 1,
  },
  refCode: {
    fontSize: 12,
    fontWeight: '700',
    fontFamily: 'monospace',
    color: ADMIN_COLORS.obsidian,
  },
  cardMainRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 14,
  },
  cardTitle: {
    fontSize: 15.5,
    fontWeight: '700',
    color: ADMIN_COLORS.slateDark,
    lineHeight: 22,
  },
  thumbImage: {
    width: 64,
    height: 64,
    borderRadius: 10,
    backgroundColor: '#E2E8F0',
  },
  cardFooterRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 12,
    gap: 10,
  },
  metaLine: {
    fontSize: 12,
    color: ADMIN_COLORS.slateMuted,
    flex: 1,
  },
  metaRight: {
    fontSize: 12,
    fontWeight: '600',
    color: ADMIN_COLORS.slateBody,
  },
  escStandard: {
    fontSize: 15,
    fontWeight: '700',
    color: ADMIN_COLORS.slateDark,
    flex: 1,
  },
  targetIssueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: '#F1F5F9',
    marginTop: 2,
    marginBottom: 10,
    gap: 8,
  },
  targetIssueRef: {
    fontSize: 13,
    fontWeight: '600',
    color: ADMIN_COLORS.obsidian,
  },
  targetIssueSub: {
    fontSize: 12,
    color: ADMIN_COLORS.slateMuted,
    marginTop: 3,
  },
  escNote: {
    fontSize: 13,
    color: ADMIN_COLORS.slateBody,
    lineHeight: 19,
    marginBottom: 12,
  },
  escActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
  },
  centerBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
  },
  emptyTitle: {
    fontSize: 14.5,
    fontWeight: '700',
    color: ADMIN_COLORS.slateDark,
    marginTop: 10,
  },
  emptySub: {
    fontSize: 12,
    color: ADMIN_COLORS.slateMuted,
    textAlign: 'center',
    marginTop: 4,
    lineHeight: 17,
  },
  sheetSectionLabel: {
    fontSize: 12.5,
    fontWeight: '700',
    color: ADMIN_COLORS.slateDark,
    marginTop: 12,
    marginBottom: 8,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
});
