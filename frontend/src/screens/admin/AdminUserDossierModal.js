import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { api } from '../../lib/api';
import { formatDate } from '../../lib/format';
import {
  ADMIN_COLORS,
  ActionButton,
  AdminStatusBadge,
  AdminVerifiedBadge,
  confirmAction,
  formatRoleLabel,
} from './AdminComponents';

export const AdminUserDossierModal = ({
  visible,
  user,
  userId,
  onClose,
  onUpdated,
}) => {
  const targetId = user?.id || userId;
  const [dossier, setDossier] = useState(null);
  const [loading, setLoading] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [error, setError] = useState('');

  const loadDossier = useCallback(async () => {
    if (!targetId) return;
    setLoading(true);
    setError('');
    try {
      const details = await api.adminUserDossier(targetId);
      setDossier(details);
    } catch (err) {
      setError(err.message || 'Could not load account details');
    } finally {
      setLoading(false);
    }
  }, [targetId]);

  useEffect(() => {
    if (visible && targetId) {
      setDossier(null);
      loadDossier();
    }
  }, [visible, targetId, loadDossier]);

  const subject = dossier || user;
  const isSuspended = Boolean(subject?.deletedAt);

  const handleUpdateRole = (targetRole) => {
    if (!subject) return;
    const execute = async () => {
      setActionLoading(true);
      setError('');
      try {
        await api.adminUpdateUserRole(subject.id, targetRole);
        setDossier((prev) => (prev ? { ...prev, role: targetRole } : prev));
        onUpdated?.();
      } catch (err) {
        setError(err.message || 'Failed to update role');
      } finally {
        setActionLoading(false);
      }
    };

    if (targetRole === 'admin' || subject.role === 'admin') {
      confirmAction({
        title: 'Change role',
        message: `Change @${subject.handle}'s role from "${formatRoleLabel(subject.role)}" to "${formatRoleLabel(targetRole)}"?`,
        confirmLabel: 'Confirm',
        destructive: targetRole !== 'admin',
        onConfirm: execute,
      });
      return;
    }
    execute();
  };

  const handleToggleSuspend = () => {
    if (!subject) return;
    confirmAction({
      title: isSuspended ? 'Reactivate account' : 'Suspend account',
      message: isSuspended
        ? `Restore access for @${subject.handle}?`
        : `Suspend @${subject.handle}? They will not be able to post reports or comments.`,
      confirmLabel: isSuspended ? 'Reactivate' : 'Suspend',
      destructive: !isSuspended,
      onConfirm: async () => {
        setActionLoading(true);
        setError('');
        try {
          await api.adminSuspendUser(subject.id, !isSuspended);
          setDossier((prev) =>
            prev
              ? { ...prev, deletedAt: isSuspended ? null : new Date().toISOString() }
              : prev
          );
          onUpdated?.();
        } catch (err) {
          setError(err.message || 'Failed to update account status');
        } finally {
          setActionLoading(false);
        }
      },
    });
  };

  if (!visible) return null;

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <View style={styles.headerRow}>
            <Text style={styles.title}>Account details</Text>
            <TouchableOpacity onPress={onClose} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <Ionicons name="close" size={22} color={ADMIN_COLORS.slateDark} />
            </TouchableOpacity>
          </View>

          {loading && !subject ? (
            <View style={styles.loadingBox}>
              <ActivityIndicator color={ADMIN_COLORS.obsidian} />
            </View>
          ) : (
            <ScrollView style={{ maxHeight: 460 }} showsVerticalScrollIndicator={false}>
              <View style={styles.overviewRow}>
                <View style={{ flex: 1 }}>
                  <View style={styles.nameRow}>
                    <Text style={styles.displayName}>{subject?.displayName || 'Citizen'}</Text>
                    {subject?.digilockerVerified && (
                      <View style={{ marginLeft: 6 }}>
                        <AdminVerifiedBadge size={16} />
                      </View>
                    )}
                  </View>
                  <Text style={styles.handle}>@{subject?.handle || 'unknown'}</Text>
                </View>
                <AdminStatusBadge
                  status={isSuspended ? 'suspended' : subject?.role}
                  label={isSuspended ? 'Suspended' : formatRoleLabel(subject?.role)}
                />
              </View>

              {/* Single clean summary line instead of 3 nested boxes */}
              <View style={styles.statsStrip}>
                <Text style={styles.statText}>
                  <Text style={styles.statStrong}>{dossier?.reportsCount ?? '—'}</Text> reports
                </Text>
                <Text style={styles.statDivider}>·</Text>
                <Text style={styles.statText}>
                  <Text style={styles.statStrong}>{dossier?.commentsCount ?? '—'}</Text> comments
                </Text>
                <Text style={styles.statDivider}>·</Text>
                <Text style={styles.statText}>
                  <Text style={styles.statStrong}>
                    {subject?.scorePercentage !== undefined
                      ? `${Math.round(subject.scorePercentage)}%`
                      : '—'}
                  </Text>{' '}
                  civic score
                </Text>
              </View>

              <View style={styles.detailList}>
                <View style={styles.detailRow}>
                  <Text style={styles.detailKey}>Email</Text>
                  <Text style={styles.detailVal}>{subject?.email || 'Not verified'}</Text>
                </View>
                <View style={styles.detailRow}>
                  <Text style={styles.detailKey}>Phone</Text>
                  <Text style={styles.detailVal}>{subject?.phone || 'Not linked'}</Text>
                </View>
                <View style={styles.detailRow}>
                  <Text style={styles.detailKey}>Locality</Text>
                  <Text style={styles.detailVal}>{dossier?.area || 'Unassigned'}</Text>
                </View>
                <View style={styles.detailRow}>
                  <Text style={styles.detailKey}>DigiLocker</Text>
                  <Text style={styles.detailVal}>
                    {subject?.digilockerVerified ? 'Verified' : 'Unverified'}
                  </Text>
                </View>
                <View style={[styles.detailRow, { borderBottomWidth: 0 }]}>
                  <Text style={styles.detailKey}>Joined</Text>
                  <Text style={styles.detailVal}>{formatDate(subject?.createdAt) || '—'}</Text>
                </View>
              </View>

              <Text style={styles.sectionHeader}>Role</Text>
              <View style={styles.roleBtnRow}>
                {[
                  { id: 'citizen', label: 'Citizen' },
                  { id: 'official', label: 'Officer' },
                  { id: 'admin', label: 'Admin' },
                ].map((roleOpt) => (
                  <ActionButton
                    key={roleOpt.id}
                    title={roleOpt.label}
                    variant={subject?.role === roleOpt.id ? 'primary' : 'secondary'}
                    disabled={subject?.role === roleOpt.id || actionLoading}
                    onPress={() => handleUpdateRole(roleOpt.id)}
                    style={{ flex: 1 }}
                  />
                ))}
              </View>

              <Text style={styles.sectionHeader}>Account access</Text>
              <ActionButton
                title={isSuspended ? 'Reactivate account' : 'Suspend account'}
                variant={isSuspended ? 'secondary' : 'danger'}
                icon={isSuspended ? 'refresh-outline' : 'ban-outline'}
                loading={actionLoading}
                onPress={handleToggleSuspend}
              />

              {!!error && <Text style={styles.errorText}>{error}</Text>}
            </ScrollView>
          )}
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 18,
  },
  card: {
    width: '100%',
    maxWidth: 440,
    backgroundColor: ADMIN_COLORS.white,
    borderRadius: 14,
    padding: 20,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  title: {
    fontSize: 16,
    fontWeight: '700',
    color: ADMIN_COLORS.slateDark,
  },
  loadingBox: {
    padding: 28,
    alignItems: 'center',
  },
  overviewRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    marginBottom: 12,
    gap: 8,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  displayName: {
    fontSize: 16,
    fontWeight: '700',
    color: ADMIN_COLORS.slateDark,
  },
  handle: {
    fontSize: 12.5,
    color: ADMIN_COLORS.slateMuted,
    marginTop: 2,
  },
  statsStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: ADMIN_COLORS.slateBorder,
    marginBottom: 12,
    gap: 8,
  },
  statText: {
    fontSize: 12.5,
    color: ADMIN_COLORS.slateMuted,
  },
  statStrong: {
    fontWeight: '700',
    color: ADMIN_COLORS.slateDark,
  },
  statDivider: {
    color: ADMIN_COLORS.slateMuted,
  },
  detailList: {
    marginBottom: 14,
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 7,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#F1F5F9',
    gap: 12,
  },
  detailKey: {
    fontSize: 12,
    color: ADMIN_COLORS.slateMuted,
  },
  detailVal: {
    fontSize: 12,
    fontWeight: '600',
    color: ADMIN_COLORS.slateDark,
    textAlign: 'right',
    flex: 1,
  },
  sectionHeader: {
    fontSize: 12,
    fontWeight: '700',
    color: ADMIN_COLORS.slateDark,
    marginBottom: 8,
  },
  roleBtnRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 16,
  },
  errorText: {
    color: ADMIN_COLORS.danger,
    fontSize: 12,
    marginTop: 10,
  },
});
