import React, { useState } from 'react';
import {
  Alert,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';

export const ADMIN_COLORS = {
  obsidian: '#1E2328',
  slateDark: '#0F172A',
  slateBody: '#334155',
  slateMuted: '#64748B',
  slateBorder: '#E2E8F0',
  slateBg: '#F8FAFC',
  white: '#FFFFFF',
  danger: '#DC2626',
  dangerBg: '#FEF2F2',
  dotGreen: '#10B981',
  dotBlue: '#3B82F6',
  dotAmber: '#F59E0B',
  dotSlate: '#94A3B8',
};

const STATUS_DOTS = {
  resolved: ADMIN_COLORS.dotGreen,
  closed: ADMIN_COLORS.dotGreen,
  active: ADMIN_COLORS.dotGreen,
  in_progress: ADMIN_COLORS.dotBlue,
  acknowledged: ADMIN_COLORS.dotBlue,
  official: ADMIN_COLORS.dotBlue,
  under_review: ADMIN_COLORS.dotAmber,
  queued: ADMIN_COLORS.dotAmber,
  admin: ADMIN_COLORS.obsidian,
  urgent: ADMIN_COLORS.danger,
  suspended: ADMIN_COLORS.danger,
  hidden: ADMIN_COLORS.slateMuted,
  expired: ADMIN_COLORS.slateMuted,
};

const ROLE_LABELS = {
  citizen: 'Citizen',
  official: 'Officer',
  admin: 'Admin',
};

/** Maps backend role keys to user-facing role labels. */
export function formatRoleLabel(role) {
  if (!role) return 'Citizen';
  return ROLE_LABELS[role] || role;
}

/** Cross-platform confirmation dialog for privileged or destructive admin actions. */
export function confirmAction({
  title,
  message,
  confirmLabel = 'Confirm',
  destructive = false,
  onConfirm,
}) {
  if (Platform.OS === 'web') {
    if (globalThis.confirm?.(`${title}\n\n${message}`)) {
      onConfirm?.();
    }
    return;
  }
  Alert.alert(title, message, [
    { text: 'Cancel', style: 'cancel' },
    {
      text: confirmLabel,
      style: destructive ? 'destructive' : 'default',
      onPress: onConfirm,
    },
  ]);
}

export const AdminStatusBadge = ({ status, label, dotColor }) => {
  const resolvedDot = dotColor || STATUS_DOTS[status] || ADMIN_COLORS.dotSlate;
  const display = label || (status ? status.replace(/_/g, ' ') : 'Unknown');

  return (
    <View style={styles.statusBadge}>
      <View style={[styles.statusDot, { backgroundColor: resolvedDot }]} />
      <Text style={styles.statusText}>{display}</Text>
    </View>
  );
};

export const AdminVerifiedBadge = ({ size = 16 }) => {
  return (
    <View style={[styles.verifiedCircle, { width: size, height: size, borderRadius: size / 2 }]}>
      <Ionicons name="checkmark-sharp" size={size * 0.65} color={ADMIN_COLORS.obsidian} />
    </View>
  );
};

export const SegmentedControl = ({ options = [], value, onChange, style }) => {
  return (
    <View style={[styles.segmentTrack, style]}>
      {options.map((opt) => {
        const active = opt.id === value;
        return (
          <TouchableOpacity
            key={opt.id}
            style={[styles.segmentItem, active && styles.segmentItemActive]}
            onPress={() => onChange?.(opt.id)}
            activeOpacity={0.8}
          >
            <Text style={[styles.segmentText, active && styles.segmentTextActive]} numberOfLines={1}>
              {opt.label}
              {opt.count !== undefined && opt.count !== null ? ` (${opt.count})` : ''}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
};

export const FilterPill = ({ label, active, onPress, count, icon }) => {
  return (
    <TouchableOpacity
      style={[styles.filterPill, active && styles.filterPillActive]}
      onPress={onPress}
      activeOpacity={0.75}
    >
      {icon && (
        <Ionicons
          name={icon}
          size={12}
          color={active ? ADMIN_COLORS.white : ADMIN_COLORS.slateBody}
          style={{ marginRight: 4 }}
        />
      )}
      <Text style={[styles.filterPillText, active && styles.filterPillTextActive]}>
        {label}
        {count !== undefined ? ` (${count})` : ''}
      </Text>
    </TouchableOpacity>
  );
};

/** Single compact 48px sub-header: underline tabs + expandable search + Filter button. */
export const AdminListHeader = ({
  tabs = [],
  activeTab,
  onTabChange,
  searchValue = '',
  onSearchChange,
  searchPlaceholder = 'Search…',
  filterCount = 0,
  onFilterPress,
  rightAction = null,
  activeFilterSummary = '',
  onClearFilters,
}) => {
  const [searchOpen, setSearchOpen] = useState(false);
  const showSearch = searchOpen || Boolean(searchValue);

  const handleCloseSearch = () => {
    onSearchChange?.('');
    setSearchOpen(false);
  };

  return (
    <View style={styles.listHeaderWrap}>
      <View style={styles.toolbarRow}>
        <View style={styles.underlineTabs}>
          {tabs.map((tab) => {
            const active = tab.id === activeTab;
            return (
              <TouchableOpacity
                key={tab.id}
                style={[styles.underlineTab, active && styles.underlineTabActive]}
                onPress={() => onTabChange?.(tab.id)}
                activeOpacity={0.75}
              >
                <Text style={[styles.underlineTabText, active && styles.underlineTabTextActive]}>
                  {tab.label}
                  {tab.count > 0 ? ` (${tab.count})` : ''}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <View style={styles.toolbarActions}>
          <TouchableOpacity
            style={[styles.iconActionBtn, showSearch && styles.iconActionBtnActive]}
            onPress={() => (showSearch ? handleCloseSearch() : setSearchOpen(true))}
            activeOpacity={0.75}
            accessibilityLabel="Toggle search"
          >
            <Ionicons
              name={showSearch ? 'close' : 'search-outline'}
              size={17}
              color={showSearch ? ADMIN_COLORS.white : ADMIN_COLORS.obsidian}
            />
          </TouchableOpacity>

          {onFilterPress && (
            <TouchableOpacity
              style={[styles.iconActionBtn, filterCount > 0 && styles.iconActionBtnActive]}
              onPress={onFilterPress}
              activeOpacity={0.75}
              accessibilityLabel="Filters"
            >
              <Ionicons
                name="options-outline"
                size={17}
                color={filterCount > 0 ? ADMIN_COLORS.white : ADMIN_COLORS.obsidian}
              />
              {filterCount > 0 && (
                <Text style={styles.filterCountText}>{filterCount}</Text>
              )}
            </TouchableOpacity>
          )}

          {rightAction}
        </View>
      </View>

      {showSearch && (
        <View style={styles.inlineSearchRow}>
          <View style={styles.searchBarWrapper}>
            <Ionicons name="search" size={15} color={ADMIN_COLORS.slateMuted} />
            <TextInput
              style={styles.searchInput}
              placeholder={searchPlaceholder}
              placeholderTextColor={ADMIN_COLORS.slateMuted}
              value={searchValue}
              onChangeText={onSearchChange}
              returnKeyType="search"
              autoFocus={searchOpen && !searchValue}
              autoCorrect={false}
            />
            {!!searchValue && (
              <TouchableOpacity
                onPress={() => onSearchChange?.('')}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Ionicons name="close-circle" size={16} color={ADMIN_COLORS.slateMuted} />
              </TouchableOpacity>
            )}
          </View>
        </View>
      )}

      {!!activeFilterSummary && (
        <View style={styles.activeSummaryBar}>
          <Text style={styles.activeSummaryText} numberOfLines={1}>
            {activeFilterSummary}
          </Text>
          {onClearFilters && (
            <TouchableOpacity onPress={onClearFilters} hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}>
              <Text style={styles.activeSummaryReset}>Reset</Text>
            </TouchableOpacity>
          )}
        </View>
      )}
    </View>
  );
};

/** Shared bottom-sheet modal used by all admin list filters. */
export const AdminFilterSheet = ({
  visible,
  title = 'Filters',
  onClose,
  onReset,
  children,
}) => {
  if (!visible) return null;
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.sheetBackdrop}>
        <TouchableOpacity style={StyleSheet.absoluteFill} activeOpacity={1} onPress={onClose} />
        <View style={styles.sheetCard}>
          <View style={styles.sheetHeader}>
            <Text style={styles.sheetTitle}>{title}</Text>
            {onReset && (
              <TouchableOpacity onPress={onReset}>
                <Text style={styles.sheetResetText}>Reset</Text>
              </TouchableOpacity>
            )}
          </View>
          <ScrollView style={{ maxHeight: 380 }} showsVerticalScrollIndicator={false}>
            {children}
          </ScrollView>
          <ActionButton
            title="Apply"
            variant="primary"
            onPress={onClose}
            style={{ marginTop: 16 }}
          />
        </View>
      </View>
    </Modal>
  );
};

export const ActionButton = ({
  title,
  onPress,
  variant = 'primary',
  icon,
  disabled,
  loading,
  size = 'medium',
  style,
}) => {
  const isPrimary = variant === 'primary';
  const isDanger = variant === 'danger';
  const isSecondary = variant === 'secondary';
  const isSmall = size === 'small';

  return (
    <TouchableOpacity
      style={[
        styles.actionBtn,
        isSmall && styles.actionBtnSmall,
        isPrimary && styles.actionBtnPrimary,
        isSecondary && styles.actionBtnSecondary,
        isDanger && styles.actionBtnDanger,
        disabled && styles.btnDisabled,
        style,
      ]}
      onPress={onPress}
      disabled={disabled || loading}
      activeOpacity={0.8}
    >
      {icon && (
        <Ionicons
          name={icon}
          size={isSmall ? 12 : 14}
          color={
            isPrimary ? ADMIN_COLORS.white : isDanger ? ADMIN_COLORS.danger : ADMIN_COLORS.obsidian
          }
          style={{ marginRight: isSmall ? 4 : 6 }}
        />
      )}
      <Text
        style={[
          styles.actionBtnText,
          isSmall && styles.actionBtnTextSmall,
          isPrimary && styles.actionBtnTextPrimary,
          isSecondary && styles.actionBtnTextSecondary,
          isDanger && styles.actionBtnTextDanger,
        ]}
      >
        {loading ? 'Processing…' : title}
      </Text>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: ADMIN_COLORS.slateBg,
    borderColor: ADMIN_COLORS.slateBorder,
    borderWidth: 1,
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 3,
    alignSelf: 'flex-start',
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginRight: 5,
  },
  statusText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: ADMIN_COLORS.slateBody,
    textTransform: 'capitalize',
  },
  verifiedCircle: {
    backgroundColor: ADMIN_COLORS.slateBg,
    borderColor: ADMIN_COLORS.slateBorder,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentTrack: {
    flexDirection: 'row',
    backgroundColor: '#F1F5F9',
    borderColor: ADMIN_COLORS.slateBorder,
    borderWidth: 1,
    borderRadius: 10,
    padding: 3,
    gap: 3,
  },
  segmentItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 7,
    paddingHorizontal: 8,
    borderRadius: 7,
  },
  segmentItemActive: {
    backgroundColor: ADMIN_COLORS.obsidian,
  },
  segmentText: {
    fontSize: 12,
    fontWeight: '600',
    color: ADMIN_COLORS.slateMuted,
  },
  segmentTextActive: {
    color: ADMIN_COLORS.white,
    fontWeight: '700',
  },
  listHeaderWrap: {
    backgroundColor: ADMIN_COLORS.white,
    borderBottomWidth: 1,
    borderBottomColor: ADMIN_COLORS.slateBorder,
  },
  toolbarRow: {
    height: 48,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  underlineTabs: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 18,
    height: '100%',
    flex: 1,
  },
  underlineTab: {
    height: '100%',
    justifyContent: 'center',
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  underlineTabActive: {
    borderBottomColor: ADMIN_COLORS.obsidian,
  },
  underlineTabText: {
    fontSize: 13.5,
    fontWeight: '600',
    color: ADMIN_COLORS.slateMuted,
  },
  underlineTabTextActive: {
    color: ADMIN_COLORS.slateDark,
    fontWeight: '700',
  },
  toolbarActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  iconActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 34,
    height: 34,
    paddingHorizontal: 8,
    borderRadius: 8,
    backgroundColor: ADMIN_COLORS.slateBg,
    borderWidth: 1,
    borderColor: ADMIN_COLORS.slateBorder,
    gap: 4,
  },
  iconActionBtnActive: {
    backgroundColor: ADMIN_COLORS.obsidian,
    borderColor: ADMIN_COLORS.obsidian,
  },
  filterCountText: {
    fontSize: 11,
    fontWeight: '800',
    color: ADMIN_COLORS.white,
  },
  inlineSearchRow: {
    paddingHorizontal: 16,
    paddingBottom: 10,
  },
  searchBarWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: ADMIN_COLORS.slateBg,
    borderWidth: 1,
    borderColor: ADMIN_COLORS.slateBorder,
    borderRadius: 10,
    height: 38,
    paddingHorizontal: 10,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
    color: ADMIN_COLORS.slateDark,
    paddingVertical: 0,
    height: '100%',
  },
  activeSummaryBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: ADMIN_COLORS.slateBg,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: ADMIN_COLORS.slateBorder,
    paddingHorizontal: 16,
    paddingVertical: 7,
  },
  activeSummaryText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: ADMIN_COLORS.slateBody,
    flex: 1,
    marginRight: 8,
  },
  activeSummaryReset: {
    fontSize: 12,
    fontWeight: '700',
    color: ADMIN_COLORS.obsidian,
  },
  sheetBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    justifyContent: 'flex-end',
  },
  sheetCard: {
    backgroundColor: ADMIN_COLORS.white,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    padding: 18,
    paddingBottom: 28,
  },
  sheetHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  sheetTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: ADMIN_COLORS.slateDark,
  },
  sheetResetText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: ADMIN_COLORS.obsidian,
  },
  filterPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 11,
    paddingVertical: 7,
    minHeight: 34,
    borderRadius: 8,
    backgroundColor: ADMIN_COLORS.slateBg,
    borderColor: ADMIN_COLORS.slateBorder,
    borderWidth: 1,
    marginRight: 6,
  },
  filterPillActive: {
    backgroundColor: ADMIN_COLORS.obsidian,
    borderColor: ADMIN_COLORS.obsidian,
  },
  filterPillText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: '#475569',
  },
  filterPillTextActive: {
    color: ADMIN_COLORS.white,
    fontWeight: '700',
  },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 9,
    paddingHorizontal: 12,
    borderRadius: 8,
  },
  actionBtnSmall: {
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 6,
  },
  actionBtnPrimary: {
    backgroundColor: ADMIN_COLORS.obsidian,
  },
  actionBtnSecondary: {
    backgroundColor: ADMIN_COLORS.slateBg,
    borderColor: ADMIN_COLORS.slateBorder,
    borderWidth: 1,
  },
  actionBtnDanger: {
    backgroundColor: ADMIN_COLORS.slateBg,
    borderColor: ADMIN_COLORS.slateBorder,
    borderWidth: 1,
  },
  actionBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  actionBtnTextSmall: {
    fontSize: 11,
  },
  actionBtnTextPrimary: {
    color: ADMIN_COLORS.white,
  },
  actionBtnTextSecondary: {
    color: ADMIN_COLORS.slateBody,
  },
  actionBtnTextDanger: {
    color: ADMIN_COLORS.danger,
  },
  btnDisabled: {
    opacity: 0.45,
  },
});
