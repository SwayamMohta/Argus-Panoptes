import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { api } from '../../lib/api';
import { formatDate, timeAgo } from '../../lib/format';
import {
  ADMIN_COLORS,
  AdminFilterSheet,
  AdminListHeader,
  AdminStatusBadge,
  AdminVerifiedBadge,
  FilterPill,
  formatRoleLabel,
} from './AdminComponents';
import { AdminUserDossierModal } from './AdminUserDossierModal';
import { AdminIssueDetailModal } from './AdminIssueDetailModal';

const ROLE_FILTERS = [
  { id: '', label: 'All Roles', deleted: false },
  { id: 'citizen', label: 'Citizens', deleted: false },
  { id: 'official', label: 'Officers', deleted: false },
  { id: 'admin', label: 'Admins', deleted: false },
  { id: 'suspended', label: 'Suspended', deleted: true },
];

const AUDIT_PREFIXES = [
  { id: '', label: 'All Actions' },
  { id: 'issue', label: 'Issues' },
  { id: 'sla', label: 'SLA' },
  { id: 'notice', label: 'Notices' },
  { id: 'user', label: 'Accounts' },
  { id: 'comment', label: 'Comments' },
];

const ACTION_LABELS = {
  'issue.hide': 'Hid issue from feed',
  'issue.unhide': 'Restored issue to feed',
  'comment.hide': 'Quashed comment',
  'comment.unhide': 'Restored comment',
  'user.role': 'Changed account role',
  'user.suspend': 'Suspended account',
  'user.unsuspend': 'Reactivated account',
  'sla.update': 'Updated SLA escalation',
  'notice.create': 'Published municipal notice',
  'notice.update': 'Edited municipal notice',
  'notice.delete': 'Retracted municipal notice',
  'moderation.view': 'Viewed moderation queue',
};

function describeAuditDetails(item) {
  const d = item.details || {};
  if (item.action === 'user.role' && d.from && d.to) {
    return `${formatRoleLabel(d.from)} → ${formatRoleLabel(d.to)}`;
  }
  if (item.action === 'sla.update' && d.from && d.to) return `${d.from} → ${d.to}`;
  if (item.action === 'issue.hide' && d.reason) return d.reason;
  if (item.action === 'notice.update' && Array.isArray(d.fields)) {
    return `Fields: ${d.fields.join(', ')}`;
  }
  if (item.action === 'moderation.view' && d.count !== undefined) {
    return `${d.count} reports loaded`;
  }
  return null;
}

export const AdminDirectoryView = ({ onCountsChanged }) => {
  const [segment, setSegment] = useState('accounts');
  const [searchText, setSearchText] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');

  // Accounts state
  const [users, setUsers] = useState([]);
  const [usersLoading, setUsersLoading] = useState(true);
  const [roleFilter, setRoleFilter] = useState('');
  const [selectedUser, setSelectedUser] = useState(null);

  // Audit state
  const [logs, setLogs] = useState([]);
  const [logsLoading, setLogsLoading] = useState(false);
  const [actionPrefix, setActionPrefix] = useState('');
  const [showReads, setShowReads] = useState(false);
  const [expandedLogIds, setExpandedLogIds] = useState(new Set());

  // Cross-links from Audit Log
  const [inspectIssueId, setInspectIssueId] = useState(null);
  const [inspectUserId, setInspectUserId] = useState(null);

  const [refreshing, setRefreshing] = useState(false);
  const [showFilterModal, setShowFilterModal] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(searchText.trim()), 250);
    return () => clearTimeout(timer);
  }, [searchText]);

  const fetchUsers = useCallback(async () => {
    setUsersLoading(true);
    try {
      const params = { limit: 50 };
      if (debouncedQuery) params.q = debouncedQuery;
      if (roleFilter === 'suspended') {
        params.deleted = true;
      } else if (roleFilter) {
        params.role = roleFilter;
      }
      const data = await api.adminUsers(params);
      setUsers(data.items || []);
    } catch {
      setUsers([]);
    } finally {
      setUsersLoading(false);
      setRefreshing(false);
    }
  }, [debouncedQuery, roleFilter]);

  const fetchLogs = useCallback(async () => {
    setLogsLoading(true);
    try {
      const params = { limit: 50, excludeReads: !showReads };
      if (actionPrefix) params.actionPrefix = actionPrefix;
      if (debouncedQuery) params.q = debouncedQuery;
      const data = await api.adminAuditLog(params);
      setLogs(data.items || []);
    } catch {
      setLogs([]);
    } finally {
      setLogsLoading(false);
      setRefreshing(false);
    }
  }, [showReads, actionPrefix, debouncedQuery]);

  useEffect(() => {
    if (segment === 'accounts') fetchUsers();
    else fetchLogs();
  }, [segment, fetchUsers, fetchLogs]);

  const handleRefresh = () => {
    setRefreshing(true);
    if (segment === 'accounts') fetchUsers();
    else fetchLogs();
  };

  const togglePayload = (id) => {
    setExpandedLogIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const renderUser = ({ item }) => {
    const isSuspended = Boolean(item.deletedAt);
    return (
      <TouchableOpacity
        style={[styles.rowCard, isSuspended && styles.rowMuted]}
        activeOpacity={0.75}
        onPress={() => setSelectedUser(item)}
      >
        <View style={styles.rowTop}>
          <View style={styles.nameCluster}>
            <Text style={styles.displayName} numberOfLines={1}>
              {item.displayName}
            </Text>
            {item.digilockerVerified && <AdminVerifiedBadge size={15} />}
          </View>
          <AdminStatusBadge
            status={isSuspended ? 'suspended' : item.role}
            label={isSuspended ? 'Suspended' : formatRoleLabel(item.role)}
          />
        </View>
        <Text style={styles.subLine} numberOfLines={1}>
          @{item.handle}
        </Text>
        <View style={styles.cardFooterRow}>
          <Text style={styles.metaLine}>
            Civic score {Math.round(item.scorePercentage ?? 100)}%
          </Text>
          <Text style={styles.metaLine}>Joined {formatDate(item.createdAt)}</Text>
        </View>
      </TouchableOpacity>
    );
  };

  const renderLog = ({ item }) => {
    const isExpanded = expandedLogIds.has(item.id);
    const summary = describeAuditDetails(item);
    const canOpenIssue = item.entityType === 'issue' && item.entityId && item.entityId !== 'list';
    const canOpenProfile = item.entityType === 'profile' && item.entityId;
    const hasDetails = item.details && Object.keys(item.details).length > 0;
    const actorText = item.actorHandle ? `@${item.actorHandle}` : 'System';

    return (
      <View style={styles.rowCard}>
        <View style={styles.rowTop}>
          <Text style={styles.auditActionTitle} numberOfLines={1}>
            {ACTION_LABELS[item.action] || item.action}
          </Text>
          <Text style={styles.metaLine}>{timeAgo(item.createdAt)}</Text>
        </View>

        <Text style={styles.subLine} numberOfLines={2}>
          {actorText}
          {summary ? ` · ${summary}` : ''}
        </Text>

        {(canOpenIssue || canOpenProfile || hasDetails) && (
          <View style={styles.auditFooterRow}>
            {canOpenIssue && (
              <TouchableOpacity
                style={styles.auditLinkBtn}
                onPress={() => setInspectIssueId(item.entityId)}
              >
                <Text style={styles.auditLinkText}>Open Issue</Text>
                <Ionicons name="chevron-forward" size={12} color={ADMIN_COLORS.obsidian} />
              </TouchableOpacity>
            )}
            {canOpenProfile && (
              <TouchableOpacity
                style={styles.auditLinkBtn}
                onPress={() => setInspectUserId(item.entityId)}
              >
                <Text style={styles.auditLinkText}>Open Account</Text>
                <Ionicons name="chevron-forward" size={12} color={ADMIN_COLORS.obsidian} />
              </TouchableOpacity>
            )}
            <View style={{ flex: 1 }} />
            {hasDetails && (
              <TouchableOpacity onPress={() => togglePayload(item.id)}>
                <Text style={styles.payloadToggle}>
                  {isExpanded ? 'Hide details' : 'Details'}
                </Text>
              </TouchableOpacity>
            )}
          </View>
        )}

        {isExpanded && hasDetails && (
          <View style={styles.payloadBox}>
            {Object.entries(item.details).map(([key, val]) => (
              <View key={key} style={styles.payloadRow}>
                <Text style={styles.payloadKey}>{key}</Text>
                <Text style={styles.payloadVal} numberOfLines={2}>
                  {Array.isArray(val) ? val.join(', ') : String(val ?? '—')}
                </Text>
              </View>
            ))}
          </View>
        )}
      </View>
    );
  };

  const filterCount =
    segment === 'accounts'
      ? roleFilter
        ? 1
        : 0
      : (actionPrefix ? 1 : 0) + (showReads ? 1 : 0);

  const activeFilterSummary =
    segment === 'accounts'
      ? roleFilter
        ? ROLE_FILTERS.find((r) => r.id === roleFilter)?.label || roleFilter
        : ''
      : [
          actionPrefix &&
            (AUDIT_PREFIXES.find((a) => a.id === actionPrefix)?.label || actionPrefix),
          showReads && 'Including queue reads',
        ]
          .filter(Boolean)
          .join(' · ');

  const clearFilters = () => {
    if (segment === 'accounts') {
      setRoleFilter('');
    } else {
      setActionPrefix('');
      setShowReads(false);
    }
  };

  return (
    <View style={styles.container}>
      <AdminListHeader
        tabs={[
          { id: 'accounts', label: 'Accounts' },
          { id: 'audit', label: 'Audit' },
        ]}
        activeTab={segment}
        onTabChange={(val) => {
          setSegment(val);
          setSearchText('');
        }}
        searchValue={searchText}
        onSearchChange={setSearchText}
        searchPlaceholder={
          segment === 'accounts'
            ? 'Search by @handle, name, or email…'
            : 'Search action, @actor, or entity ID…'
        }
        filterCount={filterCount}
        onFilterPress={() => setShowFilterModal(true)}
        activeFilterSummary={activeFilterSummary}
        onClearFilters={clearFilters}
      />

      {segment === 'accounts' ? (
        usersLoading ? (
          <View style={styles.centerBox}>
            <ActivityIndicator size="small" color={ADMIN_COLORS.obsidian} />
          </View>
        ) : users.length === 0 ? (
          <View style={styles.emptyBox}>
            <Ionicons name="people-outline" size={34} color={ADMIN_COLORS.slateMuted} />
            <Text style={styles.emptyTitle}>No Accounts Found</Text>
            <Text style={styles.emptySub}>Try clearing the search or role filter.</Text>
          </View>
        ) : (
          <FlatList
            data={users}
            keyExtractor={(item) => item.id}
            renderItem={renderUser}
            contentContainerStyle={styles.listContent}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />}
          />
        )
      ) : logsLoading ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="small" color={ADMIN_COLORS.obsidian} />
        </View>
      ) : logs.length === 0 ? (
        <View style={styles.emptyBox}>
          <Ionicons name="documents-outline" size={34} color={ADMIN_COLORS.slateMuted} />
          <Text style={styles.emptyTitle}>No Audit Events</Text>
          <Text style={styles.emptySub}>
            Administrative mutations appear here chronologically.
          </Text>
        </View>
      ) : (
        <FlatList
          data={logs}
          keyExtractor={(item) => String(item.id)}
          renderItem={renderLog}
          contentContainerStyle={styles.listContent}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />}
        />
      )}

      <AdminUserDossierModal
        visible={Boolean(selectedUser || inspectUserId)}
        user={selectedUser}
        userId={inspectUserId}
        onClose={() => {
          setSelectedUser(null);
          setInspectUserId(null);
        }}
        onUpdated={() => {
          fetchUsers();
          onCountsChanged?.();
        }}
      />

      <AdminIssueDetailModal
        visible={Boolean(inspectIssueId)}
        issueId={inspectIssueId}
        onClose={() => setInspectIssueId(null)}
        onUpdated={() => {
          fetchLogs();
          onCountsChanged?.();
        }}
        onInspectUser={(uid) => {
          setInspectIssueId(null);
          setInspectUserId(uid);
        }}
      />

      <AdminFilterSheet
        visible={showFilterModal}
        title={segment === 'accounts' ? 'Filter accounts' : 'Filter audit log'}
        onClose={() => setShowFilterModal(false)}
        onReset={clearFilters}
      >
        {segment === 'accounts' ? (
          <>
            <Text style={styles.sheetSectionLabel}>Role</Text>
            <View style={styles.chipWrap}>
              {ROLE_FILTERS.map((rf) => (
                <FilterPill
                  key={rf.id || 'all'}
                  label={rf.label}
                  active={roleFilter === rf.id}
                  onPress={() => setRoleFilter(rf.id)}
                />
              ))}
            </View>
          </>
        ) : (
          <>
            <Text style={styles.sheetSectionLabel}>Action type</Text>
            <View style={styles.chipWrap}>
              {AUDIT_PREFIXES.map((ap) => (
                <FilterPill
                  key={ap.id || 'all'}
                  label={ap.label}
                  active={actionPrefix === ap.id}
                  onPress={() => setActionPrefix(ap.id)}
                />
              ))}
            </View>

            <Text style={[styles.sheetSectionLabel, { marginTop: 14 }]}>Logs</Text>
            <View style={styles.chipWrap}>
              <FilterPill
                label="Show queue reads"
                active={showReads}
                onPress={() => setShowReads((v) => !v)}
              />
            </View>
          </>
        )}
      </AdminFilterSheet>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: ADMIN_COLORS.slateBg,
  },
  sheetSectionLabel: {
    fontSize: 12.5,
    fontWeight: '700',
    color: ADMIN_COLORS.slateDark,
    marginBottom: 8,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  listContent: {
    paddingTop: 14,
    paddingBottom: 110,
  },
  rowCard: {
    backgroundColor: ADMIN_COLORS.white,
    borderWidth: 1,
    borderColor: ADMIN_COLORS.slateBorder,
    borderRadius: 14,
    marginHorizontal: 16,
    marginBottom: 10,
    padding: 16,
  },
  rowMuted: {
    backgroundColor: ADMIN_COLORS.slateBg,
    opacity: 0.78,
  },
  rowTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
  },
  nameCluster: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
  },
  displayName: {
    fontSize: 15.5,
    fontWeight: '700',
    color: ADMIN_COLORS.slateDark,
    flexShrink: 1,
  },
  subLine: {
    fontSize: 13,
    color: ADMIN_COLORS.slateBody,
    marginTop: 4,
    lineHeight: 19,
  },
  cardFooterRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 12,
  },
  metaLine: {
    fontSize: 12,
    color: ADMIN_COLORS.slateMuted,
  },
  auditActionTitle: {
    fontSize: 14.5,
    fontWeight: '700',
    color: ADMIN_COLORS.slateDark,
    flex: 1,
  },
  auditFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 12,
  },
  auditLinkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  auditLinkText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: ADMIN_COLORS.obsidian,
  },
  payloadToggle: {
    fontSize: 11.5,
    fontWeight: '600',
    color: ADMIN_COLORS.slateMuted,
  },
  payloadBox: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: ADMIN_COLORS.slateBorder,
    paddingTop: 8,
    marginTop: 8,
    gap: 4,
  },
  payloadRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 10,
  },
  payloadKey: {
    fontSize: 11.5,
    color: ADMIN_COLORS.slateMuted,
  },
  payloadVal: {
    fontSize: 11.5,
    fontWeight: '600',
    color: ADMIN_COLORS.slateDark,
    flex: 1,
    textAlign: 'right',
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
  },
});
