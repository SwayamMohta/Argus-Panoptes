import React, { useState } from 'react';
import {
  Modal,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../context/AuthContext';
import {
  ADMIN_COLORS,
  ActionButton,
  AdminStatusBadge,
  FilterPill,
  confirmAction,
  formatRoleLabel,
} from './AdminComponents';

const LOCK_TIMEOUTS = [
  { id: 'immediate', label: 'Immediate' },
  { id: '1m', label: '1 min' },
  { id: '5m', label: '5 min' },
  { id: '15m', label: '15 min' },
];

export const AdminSettingsModal = ({ visible, onClose }) => {
  const {
    user,
    signOut,
    notificationsEnabled,
    setNotificationsEnabled,
    isAppLockEnabled,
    setIsAppLockEnabled,
    lockTimeout,
    setLockTimeout,
    autoSyncWifi,
    setAutoSyncWifi,
    autoClearCache,
    setAutoClearCache,
  } = useAuth();

  const [error, setError] = useState('');

  const updatePref = async (fn, value) => {
    setError('');
    try {
      await fn(value);
    } catch (err) {
      setError(err.message || 'Could not save preference.');
    }
  };

  const handleSignOut = () => {
    confirmAction({
      title: 'Sign Out',
      message: 'Sign out of your admin account?',
      confirmLabel: 'Sign Out',
      destructive: true,
      onConfirm: () => {
        onClose?.();
        signOut();
      },
    });
  };

  if (!visible) return null;

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <Text style={styles.title}>Admin settings</Text>
            <TouchableOpacity onPress={onClose} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <Ionicons name="close" size={22} color={ADMIN_COLORS.obsidian} />
            </TouchableOpacity>
          </View>

          <ScrollView style={styles.body} showsVerticalScrollIndicator={false}>
            {/* Account Summary */}
            <View style={styles.accountRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.accountName}>{user?.displayName || 'Administrator'}</Text>
                <Text style={styles.accountMeta}>
                  @{user?.handle || 'admin'}
                  {user?.email ? ` · ${user.email}` : ''}
                </Text>
              </View>
              <AdminStatusBadge status={user?.role || 'admin'} label={formatRoleLabel(user?.role || 'admin')} />
            </View>

            {!!error && <Text style={styles.errorText}>{error}</Text>}

            {/* Notifications & Sync */}
            <Text style={styles.sectionTitle}>Alerts & data</Text>
            <View style={styles.row}>
              <View style={styles.rowText}>
                <Text style={styles.rowLabel}>Push alerts</Text>
                <Text style={styles.rowSub}>Urgent hazards and SLA escalations</Text>
              </View>
              <Switch
                value={notificationsEnabled}
                onValueChange={(v) => updatePref(setNotificationsEnabled, v)}
                trackColor={{ false: '#CBD5E1', true: ADMIN_COLORS.obsidian }}
                thumbColor={ADMIN_COLORS.white}
              />
            </View>

            <View style={styles.row}>
              <View style={styles.rowText}>
                <Text style={styles.rowLabel}>Sync media on Wi-Fi only</Text>
                <Text style={styles.rowSub}>Defer high-res evidence uploads on cellular</Text>
              </View>
              <Switch
                value={autoSyncWifi}
                onValueChange={(v) => updatePref(setAutoSyncWifi, v)}
                trackColor={{ false: '#CBD5E1', true: ADMIN_COLORS.obsidian }}
                thumbColor={ADMIN_COLORS.white}
              />
            </View>

            <View style={styles.row}>
              <View style={styles.rowText}>
                <Text style={styles.rowLabel}>Auto-clear image cache</Text>
                <Text style={styles.rowSub}>Remove temporary evidence thumbnails on exit</Text>
              </View>
              <Switch
                value={autoClearCache}
                onValueChange={(v) => updatePref(setAutoClearCache, v)}
                trackColor={{ false: '#CBD5E1', true: ADMIN_COLORS.obsidian }}
                thumbColor={ADMIN_COLORS.white}
              />
            </View>

            {/* Security */}
            <Text style={styles.sectionTitle}>Security</Text>
            <View style={styles.row}>
              <View style={styles.rowText}>
                <Text style={styles.rowLabel}>App lock</Text>
                <Text style={styles.rowSub}>Require device authentication on resume</Text>
              </View>
              <Switch
                value={isAppLockEnabled}
                onValueChange={(v) => updatePref(setIsAppLockEnabled, v)}
                trackColor={{ false: '#CBD5E1', true: ADMIN_COLORS.obsidian }}
                thumbColor={ADMIN_COLORS.white}
              />
            </View>

            {isAppLockEnabled && (
              <View style={styles.chipsBlock}>
                <Text style={styles.chipsLabel}>Lock timeout</Text>
                <View style={styles.chipsRow}>
                  {LOCK_TIMEOUTS.map((opt) => (
                    <FilterPill
                      key={opt.id}
                      label={opt.label}
                      active={lockTimeout === opt.id}
                      onPress={() => updatePref(setLockTimeout, opt.id)}
                    />
                  ))}
                </View>
              </View>
            )}

            <View style={styles.footer}>
              <ActionButton
                title="Sign out"
                variant="danger"
                icon="log-out-outline"
                onPress={handleSignOut}
              />
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: ADMIN_COLORS.white,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    maxHeight: '88%',
    paddingBottom: 24,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: ADMIN_COLORS.slateBorder,
  },
  title: {
    fontSize: 16,
    fontWeight: '700',
    color: ADMIN_COLORS.slateDark,
  },
  body: {
    paddingHorizontal: 16,
  },
  accountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: ADMIN_COLORS.slateBorder,
    gap: 10,
  },
  accountName: {
    fontSize: 15,
    fontWeight: '700',
    color: ADMIN_COLORS.slateDark,
  },
  accountMeta: {
    fontSize: 12,
    color: ADMIN_COLORS.slateMuted,
    marginTop: 2,
  },
  errorText: {
    fontSize: 12,
    color: ADMIN_COLORS.danger,
    marginTop: 10,
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: ADMIN_COLORS.slateDark,
    marginTop: 18,
    marginBottom: 6,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#F1F5F9',
    gap: 12,
  },
  rowText: {
    flex: 1,
  },
  rowLabel: {
    fontSize: 13.5,
    fontWeight: '600',
    color: ADMIN_COLORS.slateDark,
  },
  rowSub: {
    fontSize: 11.5,
    color: ADMIN_COLORS.slateMuted,
    marginTop: 1,
  },
  chipsBlock: {
    paddingTop: 8,
    paddingBottom: 4,
  },
  chipsLabel: {
    fontSize: 12,
    color: ADMIN_COLORS.slateMuted,
    marginBottom: 8,
  },
  chipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    paddingTop: 4,
  },
  footer: {
    marginTop: 22,
    marginBottom: 12,
  },
});
