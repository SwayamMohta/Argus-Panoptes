import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  Dimensions,
  Platform,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Circle, Line, Path } from 'react-native-svg';
import { api } from '../../lib/api';
import { adaptWard } from '../../lib/format';
import { LocalityPickerModal } from '../../components/home/LocalityPickerModal';
import { CurvedBottomBar } from '../../components/navigation/CurvedBottomBar';
import { ADMIN_COLORS } from './AdminComponents';
import { AdminOverviewView } from './AdminOverviewView';
import { AdminWorklistView } from './AdminWorklistView';
import { AdminNoticesView } from './AdminNoticesView';
import { AdminDirectoryView } from './AdminDirectoryView';
import { AdminUserDossierModal } from './AdminUserDossierModal';
import { AdminSettingsModal } from './AdminSettingsModal';

const TABS = [
  { id: 'overview', code: '01', label: 'Overview', icon: 'pulse-outline', activeIcon: 'pulse' },
  { id: 'worklist', code: '02', label: 'Worklist', icon: 'layers-outline', activeIcon: 'layers' },
  { id: 'notices', code: '03', label: 'Notices', icon: 'megaphone-outline', activeIcon: 'megaphone' },
  { id: 'directory', code: '04', label: 'Directory', icon: 'people-outline', activeIcon: 'people' },
];

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const HEADER_HEIGHT = Platform.OS === 'android' ? 66 : 62;
const BAR_WIDTH = Math.min(SCREEN_WIDTH - 24, 420);
const CIRCLE_SIZE = 46;
const EDGE_PAD = 52;
const TAB_SPACING = (BAR_WIDTH - 2 * EDGE_PAD) / (TABS.length - 1);
const getTabCx = (index) => EDGE_PAD + index * TAB_SPACING;

const GRID_X = [24, 48, 72, 96, 120, 144, 168, 192, 216, 240, 264, 288, 312, 336, 360, 384];
const GRID_Y = [16, 32, 48];

const AdminHeaderBackdrop = () => (
  <View style={styles.headerBackdrop} pointerEvents="none">
    <Svg
      width={SCREEN_WIDTH}
      height={HEADER_HEIGHT}
      viewBox={`0 0 400 ${HEADER_HEIGHT}`}
      preserveAspectRatio="xMidYMid slice"
    >
      {GRID_X.map((x) => (
        <Line
          key={`gx-${x}`}
          x1={x}
          y1="0"
          x2={x}
          y2={HEADER_HEIGHT}
          stroke="#CBD5E1"
          strokeWidth="0.8"
          strokeOpacity="0.55"
        />
      ))}
      {GRID_Y.map((y) => (
        <Line
          key={`gy-${y}`}
          x1="0"
          y1={y}
          x2="400"
          y2={y}
          stroke="#CBD5E1"
          strokeWidth="0.8"
          strokeOpacity="0.55"
        />
      ))}
      <Circle cx="356" cy="12" r="42" fill="none" stroke="#94A3B8" strokeWidth="0.8" strokeOpacity="0.35" />
      <Circle cx="356" cy="12" r="66" fill="none" stroke="#94A3B8" strokeWidth="0.7" strokeOpacity="0.25" />
      <Path
        d="M 0 50 Q 110 24 220 42 T 400 28"
        fill="none"
        stroke="#94A3B8"
        strokeWidth="0.85"
        strokeOpacity="0.32"
      />
    </Svg>
  </View>
);

export const AdminDashboardScreen = () => {
  const [activeTab, setActiveTab] = useState('overview');
  const [wards, setWards] = useState([]);
  const [selectedWard, setSelectedWard] = useState(null);
  const [showWardPicker, setShowWardPicker] = useState(false);
  const [showSettings, setShowSettings] = useState(false);

  const [attentionCount, setAttentionCount] = useState(0);
  const [queuedEscalations, setQueuedEscalations] = useState(0);

  // Cross-tab workflow intents
  const [worklistFilter, setWorklistFilter] = useState(null);
  const [noticeComposeIntent, setNoticeComposeIntent] = useState(null);
  const [inspectedUserId, setInspectedUserId] = useState(null);

  const initialCx = getTabCx(0);
  const circleTranslateX = useRef(new Animated.Value(initialCx - CIRCLE_SIZE / 2)).current;
  const circleScale = useRef(new Animated.Value(1)).current;
  const [currentNotchCx, setCurrentNotchCx] = useState(initialCx);

  const switchTab = useCallback(
    (tabId, index) => {
      if (tabId === activeTab) return;
      const tabIndex = typeof index === 'number' ? index : TABS.findIndex((t) => t.id === tabId);
      const targetCx = getTabCx(tabIndex >= 0 ? tabIndex : 0);
      setCurrentNotchCx(targetCx);
      setActiveTab(tabId);
      Animated.parallel([
        Animated.spring(circleTranslateX, {
          toValue: targetCx - CIRCLE_SIZE / 2,
          friction: 7,
          tension: 65,
          useNativeDriver: true,
        }),
        Animated.sequence([
          Animated.timing(circleScale, { toValue: 0.88, duration: 90, useNativeDriver: true }),
          Animated.spring(circleScale, {
            toValue: 1,
            friction: 5,
            tension: 100,
            useNativeDriver: true,
          }),
        ]),
      ]).start();
    },
    [activeTab, circleTranslateX, circleScale]
  );

  useEffect(() => {
    let mounted = true;
    api
      .wards()
      .then((rows) => {
        if (mounted) setWards((rows || []).map(adaptWard));
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  const refreshCounts = useCallback(() => {
    const params = selectedWard?.id ? { areaId: selectedWard.id } : undefined;
    api
      .adminStats(params)
      .then((stats) => {
        if (!stats) return;
        const queued = stats.queuedEscalations ?? 0;
        const urgent = stats.urgentCount ?? 0;
        setQueuedEscalations(queued);
        setAttentionCount(urgent + queued);
      })
      .catch(() => {});
  }, [selectedWard?.id]);

  useEffect(() => {
    refreshCounts();
  }, [refreshCounts]);

  const handleOpenWorklist = useCallback(
    (filter) => {
      setWorklistFilter({ ...filter, _nonce: Date.now() });
      switchTab('worklist');
    },
    [switchTab]
  );

  const handleSelectWardAndOpenWorklist = useCallback(
    (wardRow) => {
      const match = wards.find(
        (w) =>
          (wardRow.wardId && w.id === wardRow.wardId) ||
          (w.wardName || '').toLowerCase() === (wardRow.wardName || '').toLowerCase() ||
          (w.name || '').toLowerCase() === (wardRow.wardName || '').toLowerCase()
      );
      setSelectedWard(
        match || adaptWard({ id: wardRow.wardId, name: wardRow.wardName, zone: wardRow.zone, circle: wardRow.circle })
      );
      setWorklistFilter({ segment: 'reports', status: 'open', _nonce: Date.now() });
      switchTab('worklist');
    },
    [wards, switchTab]
  );

  const handleOpenNoticeComposer = useCallback(
    (ward) => {
      setNoticeComposeIntent({ ward: ward || null, _nonce: Date.now() });
      switchTab('notices');
    },
    [switchTab]
  );

  const isGlobalTab = activeTab === 'directory';
  const currentTabMeta = TABS.find((t) => t.id === activeTab) || TABS[0];

  const renderActiveView = () => {
    switch (activeTab) {
      case 'overview':
        return (
          <AdminOverviewView
            selectedWard={selectedWard}
            onOpenWorklist={handleOpenWorklist}
            onSelectWardAndOpenWorklist={handleSelectWardAndOpenWorklist}
            onOpenNoticeComposer={handleOpenNoticeComposer}
          />
        );
      case 'worklist':
        return (
          <AdminWorklistView
            selectedWard={selectedWard}
            initialFilter={worklistFilter}
            onFilterConsumed={() => setWorklistFilter(null)}
            onCountsChanged={refreshCounts}
            queuedEscalationsCount={queuedEscalations}
            onInspectUser={(uid) => setInspectedUserId(uid)}
          />
        );
      case 'notices':
        return (
          <AdminNoticesView
            selectedWard={selectedWard}
            wards={wards}
            composeIntent={noticeComposeIntent}
            onComposeIntentConsumed={() => setNoticeComposeIntent(null)}
          />
        );
      case 'directory':
      default:
        return <AdminDirectoryView onCountsChanged={refreshCounts} />;
    }
  };

  return (
    <View style={styles.root}>
      <StatusBar barStyle="dark-content" backgroundColor={ADMIN_COLORS.white} />

      {/* Light SVG Survey-Grid Masthead + Framed Title Plaque */}
      <View style={styles.header}>
        <AdminHeaderBackdrop />

        <View style={styles.headerForeground}>
          <View style={styles.titlePlaque}>
            <View style={styles.titleCodeChip}>
              <Text style={styles.titleCodeText}>{currentTabMeta.code}</Text>
            </View>
            <Text style={styles.pageTitle} numberOfLines={1}>
              {currentTabMeta.label}
            </Text>
          </View>

          <View style={styles.headerRight}>
            {!isGlobalTab && (
              <TouchableOpacity
                style={styles.wardPill}
                onPress={() => setShowWardPicker(true)}
                activeOpacity={0.75}
              >
                <Ionicons name="location-sharp" size={13} color={ADMIN_COLORS.obsidian} />
                <Text style={styles.wardPillText} numberOfLines={1}>
                  {selectedWard ? selectedWard.name : 'All Wards'}
                </Text>
                {selectedWard ? (
                  <TouchableOpacity
                    style={styles.clearWardBtn}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    onPress={(e) => {
                      e.stopPropagation?.();
                      setSelectedWard(null);
                    }}
                  >
                    <Ionicons name="close-circle" size={14} color={ADMIN_COLORS.slateMuted} />
                  </TouchableOpacity>
                ) : (
                  <Ionicons name="chevron-down" size={13} color={ADMIN_COLORS.slateMuted} />
                )}
              </TouchableOpacity>
            )}

            <TouchableOpacity
              style={styles.headerIconBtn}
              onPress={() => setShowSettings(true)}
              activeOpacity={0.75}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityLabel="Admin Settings"
            >
              <Ionicons name="settings-outline" size={19} color={ADMIN_COLORS.obsidian} />
            </TouchableOpacity>
          </View>
        </View>
      </View>

      {/* Main Content */}
      <View style={styles.viewBody}>{renderActiveView()}</View>

      {/* Citizen-style Floating Curved Bottom Navigation */}
      <CurvedBottomBar
        barWidth={BAR_WIDTH}
        activeTab={activeTab}
        onTabPress={switchTab}
        circleTranslateX={circleTranslateX}
        circleScale={circleScale}
        currentNotchCx={currentNotchCx}
        getTabCx={getTabCx}
        tabs={TABS}
        badges={attentionCount > 0 ? { worklist: attentionCount } : {}}
        bottomOffset={0}
      />

      <LocalityPickerModal
        visible={showWardPicker}
        currentLocality={selectedWard}
        wards={wards}
        onSelectLocality={(ward) => setSelectedWard(ward)}
        onClose={() => setShowWardPicker(false)}
      />

      <AdminUserDossierModal
        visible={Boolean(inspectedUserId)}
        userId={inspectedUserId}
        onClose={() => setInspectedUserId(null)}
        onUpdated={refreshCounts}
      />

      <AdminSettingsModal
        visible={showSettings}
        onClose={() => setShowSettings(false)}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: ADMIN_COLORS.slateBg,
  },
  header: {
    height: HEADER_HEIGHT,
    flexShrink: 0,
    backgroundColor: ADMIN_COLORS.slateBg,
    borderBottomWidth: 1,
    borderBottomColor: ADMIN_COLORS.slateBorder,
    overflow: 'hidden',
    position: 'relative',
  },
  headerBackdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 0,
  },
  headerForeground: {
    flex: 1,
    zIndex: 10,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  titlePlaque: {
    zIndex: 2,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: ADMIN_COLORS.white,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 11,
    paddingLeft: 5,
    paddingRight: 12,
    paddingVertical: 5,
    gap: 8,
    flexShrink: 1,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 3,
    elevation: 1,
  },
  titleCodeChip: {
    backgroundColor: ADMIN_COLORS.obsidian,
    borderRadius: 7,
    paddingHorizontal: 6,
    paddingVertical: 3,
  },
  titleCodeText: {
    fontSize: 10.5,
    fontWeight: '800',
    fontFamily: 'monospace',
    color: ADMIN_COLORS.white,
  },
  pageTitle: {
    fontSize: 15.5,
    fontWeight: '800',
    color: ADMIN_COLORS.slateDark,
    letterSpacing: -0.3,
    flexShrink: 1,
  },
  headerRight: {
    zIndex: 2,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 0,
  },
  wardPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: ADMIN_COLORS.white,
    borderColor: '#CBD5E1',
    borderWidth: 1,
    borderRadius: 16,
    paddingVertical: 6,
    paddingHorizontal: 10,
    maxWidth: 140,
    gap: 5,
  },
  wardPillText: {
    fontSize: 12,
    fontWeight: '600',
    color: ADMIN_COLORS.slateDark,
    flexShrink: 1,
  },
  clearWardBtn: {
    marginLeft: 1,
  },
  headerIconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: ADMIN_COLORS.white,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    alignItems: 'center',
    justifyContent: 'center',
  },
  viewBody: {
    flex: 1,
  },
});
