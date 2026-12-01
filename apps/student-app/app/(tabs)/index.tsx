import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  RefreshControl,
  Image,
  Dimensions,
} from 'react-native';

const LIVE_CARD_WIDTH = Dimensions.get('window').width - 36;
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useAuthStore } from '../../src/store/useAuthStore';
import { CoachingHeader } from '../../src/components/CoachingHeader';
import { DataService } from '../../src/services/dataService';
import { supabase, isSupabaseConfigured } from '../../src/lib/supabase';
import { academicService, getResolvedThumbnailUrl, allInitialCourses } from '../../src/services/academicService';
import { Course, LiveClass } from '@icc/shared-types';
import {
  Play,
  Radio,
  FileText,
  CheckSquare,
  MessageSquareQuote,
  ClipboardList,
  Sparkles,
  ChevronRight,
  ShieldCheck,
  Plus,
  Users,
  CreditCard,
  BookOpen,
  Bot,
  Download,
} from 'lucide-react-native';
import { DirectorAiModal } from '../../src/components/DirectorAiModal';
import { useAppTheme } from '../../src/hooks/useAppTheme';
import { useAppUpdateStore } from '../../src/services/appUpdateService';

const thumbMap: Record<string, any> = {
  'c0000000-0000-0000-0000-000000000010': require('../../assets/thumbnails/batch-b3-class10.jpg'),
  'c0000000-0000-0000-0000-000000000009': require('../../assets/thumbnails/batch-b4-class9.jpg'),
  'c0000000-0000-0000-0000-000000000008': require('../../assets/thumbnails/batch-b1-class8.jpg'),
  'c0000000-0000-0000-0000-000000000007': require('../../assets/thumbnails/batch-b2-class7.jpg'),
  'cr000000-0000-0000-0000-000000000001': require('../../assets/thumbnails/batch-b3-class10.jpg'),
  'cr000000-0000-0000-0000-000000000002': require('../../assets/thumbnails/batch-b4-class9.jpg'),
  'cr000000-0000-0000-0000-000000000003': require('../../assets/thumbnails/batch-b1-class8.jpg'),
  'cr000000-0000-0000-0000-000000000004': require('../../assets/thumbnails/batch-b2-class7.jpg'),
  '10000000-0000-0000-0000-000000000001': require('../../assets/thumbnails/batch-b3-class10.jpg'),
  '10000000-0000-0000-0000-000000000002': require('../../assets/thumbnails/batch-b4-class9.jpg'),
  '10000000-0000-0000-0000-000000000003': require('../../assets/thumbnails/batch-b1-class8.jpg'),
  'batch-b3-class10': require('../../assets/thumbnails/batch-b3-class10.jpg'),
  'batch-b4-class9': require('../../assets/thumbnails/batch-b4-class9.jpg'),
  'batch-b1-class8': require('../../assets/thumbnails/batch-b1-class8.jpg'),
  'batch-b2-class7': require('../../assets/thumbnails/batch-b2-class7.jpg'),
};

export default function StudentHomeScreen() {
  const router = useRouter();
  const { user } = useAuthStore();
  const theme = useAppTheme();
  const isDark = theme.isDark;
  const { hasUpdate, latestVersion, titleHi } = useAppUpdateStore();

  const isAdmin =
    user?.role === 'admin' ||
    user?.role === 'super_admin' ||
    user?.email === 'icckeguruji@gmail.com' ||
    user?.mobile_number === '9771350910' ||
    user?.username === 'badesir';

  const [courses, setCourses] = useState<Course[]>([]);
  const [liveClasses, setLiveClasses] = useState<LiveClass[]>([]);
  const [approvedCourseIds, setApprovedCourseIds] = useState<string[]>([]);
  const [pendingApprovalsCount, setPendingApprovalsCount] = useState<number>(0);
  const [activeStudentsCount, setActiveStudentsCount] = useState<number>(0);
  const [isSyncing, setIsSyncing] = useState(false);
  const [isAiModalOpen, setIsAiModalOpen] = useState(false);
  const liveScrollRef = useRef<ScrollView>(null);
  const liveSlideIndexRef = useRef(0);

  const loadCachedData = useCallback(async () => {
    try {
      const [fetchedCourses, fetchedLive, pays, studs] = await Promise.all([
        academicService.getCourses(),
        academicService.getLiveClasses(),
        academicService.getPayments(),
        academicService.getStudents(),
      ]);
      if (Array.isArray(fetchedCourses)) {
        setCourses(fetchedCourses);
      }
      setLiveClasses(fetchedLive);
      setApprovedCourseIds(
        pays
          .filter((p: any) => p.status === 'approved' && (!user?.id || p.student_id === user.id || p.user_id === user.id))
          .map((p: any) => p.course_id)
          .filter(Boolean)
      );
      setPendingApprovalsCount(pays.filter((p: any) => p.status === 'pending').length);
      setActiveStudentsCount(studs.filter((s: any) => s.is_active).length);
    } catch {
      // Graceful fallback
    }
  }, []);

  const handleRefresh = useCallback(async () => {
    setIsSyncing(true);
    try {
      await academicService.syncFromCloud();
      await loadCachedData();
    } catch {
      // Graceful fallback
    } finally {
      setIsSyncing(false);
    }
  }, [loadCachedData]);

  useEffect(() => {
    loadCachedData();
    academicService.syncFromCloud().catch(() => {});
    const unsub = academicService.subscribe(() => {
      loadCachedData();
    });
    return () => {
      unsub();
    };
  }, [loadCachedData]);

  const enrolledCourses = courses.length > 0
    ? (user?.role === 'admin'
        ? courses.slice(0, 3)
        : (courses.filter((c) => {
            const cClass = (c.class_name || c.title || '').toLowerCase();
            return cClass.includes('10') || c.id === 'ae78ea58-19aa-4ed4-86c8-336bd42c45ef';
          }).length > 0
            ? courses.filter((c) => {
                const cClass = (c.class_name || c.title || '').toLowerCase();
                return cClass.includes('10') || c.id === 'ae78ea58-19aa-4ed4-86c8-336bd42c45ef';
              })
            : courses.slice(0, 1)))
    : [];

  const studentRelevantCourseIds = new Set([
    ...approvedCourseIds,
    ...courses.filter((c) => c.is_free).map((c) => c.id),
    ...enrolledCourses.map((c) => c.id),
  ]);

  const upcomingOrLive = liveClasses.filter((l) => l.status === 'live' || l.status === 'scheduled');
  const filteredStudentLives = (upcomingOrLive.length > 0 ? upcomingOrLive : liveClasses).filter(
    (l) => isAdmin || !l.course_id || studentRelevantCourseIds.size === 0 || studentRelevantCourseIds.has(l.course_id)
  );
  const displayLiveList = filteredStudentLives.length > 0 ? filteredStudentLives : upcomingOrLive.slice(0, 3);

  // Auto-slide live/scheduled classes horizontally every 4 seconds
  useEffect(() => {
    if (displayLiveList.length <= 1) return;
    const timer = setInterval(() => {
      const nextIdx = (liveSlideIndexRef.current + 1) % displayLiveList.length;
      liveSlideIndexRef.current = nextIdx;
      liveScrollRef.current?.scrollTo({
        x: nextIdx * (LIVE_CARD_WIDTH + 12),
        animated: true,
      });
    }, 4000);
    return () => clearInterval(timer);
  }, [displayLiveList.length]);

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.bg }]} edges={['top', 'left', 'right']}>
      {/* Branded Coaching Header with Logo, Name & Live Sync */}
      <CoachingHeader
        showStudentGreeting={true}
        onRefresh={handleRefresh}
        isSyncing={isSyncing}
      />

      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl
            refreshing={isSyncing}
            onRefresh={handleRefresh}
            colors={['#2563EB']}
            tintColor={isDark ? '#FFFFFF' : '#2563EB'}
          />
        }
      >
        {/* App Update Available Notification Bar */}
        {hasUpdate && (
          <TouchableOpacity
            style={[
              styles.updateBanner,
              {
                backgroundColor: isDark ? '#1E1B4B' : '#EEF2FF',
                borderColor: isDark ? '#3730A3' : '#C7D2FE',
              },
            ]}
            onPress={() => useAppUpdateStore.setState({ dismissed: false })}
            activeOpacity={0.85}
          >
            <View style={styles.updateBannerLeft}>
              <View style={styles.updateIconCircle}>
                <Download size={18} color="#4F46E5" />
              </View>
              <View style={{ flex: 1 }}>
                <View style={styles.updateBadgeRow}>
                  <Text style={styles.updateBadgeText}>NEW UPDATE</Text>
                  <Text style={[styles.updateVersionText, { color: isDark ? '#A5B4FC' : '#4338CA' }]}>
                    v{latestVersion}
                  </Text>
                </View>
                <Text
                  style={[styles.updateTitleText, { color: isDark ? '#FFFFFF' : '#1E1B4B' }]}
                  numberOfLines={1}
                >
                  {titleHi || 'New update available — Tap to update'}
                </Text>
              </View>
            </View>
            <View style={styles.updateActionBtn}>
              <Text style={styles.updateActionBtnText}>Update</Text>
            </View>
          </TouchableOpacity>
        )}

        {/* Live Class Horizontal Slider (One spot, swipeable one after another) */}
        {displayLiveList.length > 0 ? (
          <ScrollView
            ref={liveScrollRef}
            horizontal
            showsHorizontalScrollIndicator={false}
            pagingEnabled
            decelerationRate="fast"
            snapToInterval={LIVE_CARD_WIDTH + 12}
            snapToAlignment="start"
            onMomentumScrollEnd={(e) => {
              const x = e.nativeEvent.contentOffset.x;
              liveSlideIndexRef.current = Math.round(x / (LIVE_CARD_WIDTH + 12));
            }}
            contentContainerStyle={{ gap: 12, paddingRight: 4 }}
          >
            {displayLiveList.map((liveItem, idx) => (
              <View
                key={liveItem.id}
                style={[
                  styles.liveCard,
                  {
                    width: LIVE_CARD_WIDTH,
                    backgroundColor: theme.surfaceCard,
                    borderColor: theme.cardBorder,
                    borderWidth: 1,
                  },
                ]}
              >
                <View style={styles.liveBadgeRow}>
                  <View style={styles.liveDot} />
                  <Text style={styles.liveBadgeText}>
                    {liveItem.status === 'live' ? 'STREAMING NOW' : 'NEXT LIVE CLASS'}
                  </Text>
                  {displayLiveList.length > 1 && (
                    <Text style={{ color: theme.textSecondary, fontSize: 10, fontWeight: '700' }}>
                      {idx + 1} / {displayLiveList.length}
                    </Text>
                  )}
                  <View style={styles.drmBadge}>
                    <ShieldCheck size={11} color={isDark ? '#34D399' : '#059669'} />
                    <Text style={[styles.drmBadgeText, { color: isDark ? '#34D399' : '#059669' }]}>Secure In-App</Text>
                  </View>
                </View>

                {liveItem.youtube_video_id ? (
                  <View style={{ width: '100%', aspectRatio: 16 / 9, borderRadius: 12, overflow: 'hidden', marginVertical: 10, backgroundColor: isDark ? '#020617' : '#F1F5F9', borderWidth: 1, borderColor: theme.cardBorder }}>
                    <Image
                      source={{
                        uri:
                          (liveItem as any).thumbnail_url ||
                          `https://img.youtube.com/vi/${liveItem.youtube_video_id}/mqdefault.jpg`,
                      }}
                      style={{ width: '100%', height: '100%' }}
                      resizeMode="contain"
                    />
                  </View>
                ) : null}

                <Text style={[styles.liveTitle, { color: theme.text }]} numberOfLines={2}>
                  {liveItem.title || 'Live Masterclass Session'}
                </Text>
                <Text style={[styles.liveTeacher, { color: theme.textSecondary }]}>
                  By: BADE SIR & Expert Faculty{liveItem.scheduled_at ? ` • ${new Date(liveItem.scheduled_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}` : ''}
                </Text>

                <TouchableOpacity
                  style={styles.joinLiveBtn}
                  onPress={() => router.push(`/lecture/${liveItem.id}` as any)}
                  activeOpacity={0.85}
                >
                  <Radio size={16} color="#FFFFFF" />
                  <Text style={styles.joinLiveBtnText}>
                    {liveItem.status === 'live' ? 'Watch Live Inside App' : 'Open Class Player'}
                  </Text>
                </TouchableOpacity>
              </View>
            ))}
          </ScrollView>
        ) : (
          <View
            style={[
              styles.liveCard,
              {
                backgroundColor: theme.surfaceCard,
                borderColor: theme.cardBorder,
                borderWidth: 1,
              },
            ]}
          >
            <View style={styles.liveBadgeRow}>
              <View style={styles.liveDot} />
              <Text style={styles.liveBadgeText}>NEXT LIVE CLASS</Text>
              <View style={styles.drmBadge}>
                <ShieldCheck size={11} color={isDark ? '#34D399' : '#059669'} />
                <Text style={[styles.drmBadgeText, { color: isDark ? '#34D399' : '#059669' }]}>Secure In-App</Text>
              </View>
            </View>
            <Text style={[styles.liveTitle, { color: theme.text }]}>Daily Board Masterclasses</Text>
            <Text style={[styles.liveTeacher, { color: theme.textSecondary }]}>By: BADE SIR & Expert Faculty</Text>
            <TouchableOpacity
              style={styles.joinLiveBtn}
              onPress={() => router.push('/(tabs)/live')}
              activeOpacity={0.85}
            >
              <Radio size={16} color="#FFFFFF" />
              <Text style={styles.joinLiveBtnText}>Go to Live Classes</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Quick Service Grid with Lucide Icons */}
        <View style={styles.gridRow}>
          <TouchableOpacity
            style={[styles.gridItem, { backgroundColor: theme.surfaceCard, borderColor: theme.cardBorder }]}
            onPress={() => router.push('/(tabs)/courses')}
            activeOpacity={0.7}
          >
            <View style={[styles.iconBox, { backgroundColor: isDark ? '#14291E' : '#F0FDF4' }]}>
              <BookOpen size={20} color="#16A34A" />
            </View>
            <Text style={[styles.gridText, { color: theme.text }]}>Courses</Text>
            <Text style={[styles.gridSub, { color: theme.textSecondary }]}>All Batches</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.gridItem, { backgroundColor: theme.surfaceCard, borderColor: theme.cardBorder }]}
            onPress={() => router.push('/(tabs)/notes')}
            activeOpacity={0.7}
          >
            <View style={[styles.iconBox, { backgroundColor: isDark ? '#172554' : '#EFF6FF' }]}>
              <FileText size={20} color="#2563EB" />
            </View>
            <Text style={[styles.gridText, { color: theme.text }]}>Notes</Text>
            <Text style={[styles.gridSub, { color: theme.textSecondary }]}>PDF Notes</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.gridItem, { backgroundColor: theme.surfaceCard, borderColor: theme.cardBorder }]}
            onPress={() => router.push('/(tabs)/tests')}
            activeOpacity={0.7}
          >
            <View style={[styles.iconBox, { backgroundColor: isDark ? '#26134D' : '#F5F3FF' }]}>
              <CheckSquare size={20} color="#7C3AED" />
            </View>
            <Text style={[styles.gridText, { color: theme.text }]}>AI Quiz</Text>
            <Text style={[styles.gridSub, { color: theme.textSecondary }]}>30s Practice</Text>
          </TouchableOpacity>
        </View>

        {/* Enrolled Courses Section */}
        <View style={styles.section}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <Text style={[styles.sectionTitle, { color: theme.text }]}>
              Your Enrolled Courses
            </Text>
            <TouchableOpacity onPress={() => router.push('/(tabs)/courses')}>
              <Text style={styles.seeAllText}>
                View All
              </Text>
            </TouchableOpacity>
          </View>

          {enrolledCourses.length === 0 && isSyncing ? (
            <View style={[styles.courseCard, { backgroundColor: theme.surfaceCard, borderColor: theme.cardBorder, padding: 16, gap: 10 }]}>
              <View style={{ height: 120, borderRadius: 12, backgroundColor: isDark ? '#1E293B' : '#E2E8F0' }} />
              <View style={{ height: 16, width: '70%', borderRadius: 6, backgroundColor: isDark ? '#1E293B' : '#E2E8F0' }} />
              <View style={{ height: 12, width: '90%', borderRadius: 6, backgroundColor: isDark ? '#1E293B' : '#F1F5F9' }} />
            </View>
          ) : enrolledCourses.length === 0 ? (
            <View style={styles.emptyCoursesBox}>
              <BookOpen size={36} color="#94A3B8" />
              <Text style={styles.emptyCoursesTitle}>No Active Courses Enrolled</Text>
              <Text style={styles.emptyCoursesSub}>
                Explore full syllabus courses and enroll to start watching masterclasses.
              </Text>
              <TouchableOpacity
                style={styles.browseCoursesBtn}
                onPress={() => router.push('/(tabs)/courses')}
              >
                <Text style={styles.browseCoursesBtnText}>Browse Course Catalog</Text>
              </TouchableOpacity>
            </View>
          ) : (
            enrolledCourses.map((c) => (
              <TouchableOpacity
                key={c.id}
                style={[styles.courseCard, { backgroundColor: theme.surfaceCard, borderColor: theme.cardBorder }]}
                onPress={() => router.push(`/course/${c.id}`)}
                activeOpacity={0.8}
              >
                <View style={styles.courseImageBox}>
                  <Image
                    source={thumbMap[c.id] || { uri: getResolvedThumbnailUrl(c.thumbnail_url) }}
                    style={styles.courseThumbnail}
                    resizeMode="contain"
                  />
                  <View style={styles.courseTagBadge}>
                    <Text style={styles.courseTagBadgeText}>
                      Board Course 2027
                    </Text>
                  </View>
                </View>

                <View style={styles.courseCardContent}>
                  <Text style={[styles.courseTitle, { color: theme.text }]}>
                    {c.title}
                  </Text>
                  <Text style={[styles.courseDesc, { color: theme.textSecondary }]} numberOfLines={2}>
                    {c.description}
                  </Text>
                  <View style={styles.courseMetaRow}>
                    <Text style={styles.courseMeta}>
                      {c.lecture_count ?? 0} In-App Lectures
                    </Text>
                    <Text style={styles.courseMeta}>
                      {c.material_count ?? 0} PDF Notes
                    </Text>
                    <Text style={styles.courseActiveStatus}>
                      Active
                    </Text>
                  </View>
                </View>
              </TouchableOpacity>
            ))
          )}
        </View>
      </ScrollView>

      {/* Director AI Copilot Assistant Modal */}
      <DirectorAiModal
        visible={isAiModalOpen}
        onClose={() => {
          setIsAiModalOpen(false);
          loadCachedData();
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  scroll: {
    padding: 18,
    paddingBottom: 36,
  },
  adminQuickPanel: {
    backgroundColor: '#FFFBEB',
    borderWidth: 1.5,
    borderColor: '#F59E0B',
    borderRadius: 14,
    padding: 14,
    marginBottom: 16,
  },
  adminQuickHeader: {
    marginBottom: 10,
  },
  adminQuickBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  adminQuickBadgeText: {
    fontSize: 13,
    fontWeight: '800',
    color: '#92400E',
  },
  adminQuickSub: {
    fontSize: 11,
    color: '#B45309',
    marginTop: 2,
  },
  adminAiBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#BFDBFE',
    borderRadius: 10,
    padding: 10,
    marginBottom: 10,
    gap: 10,
  },
  adminAiIconBox: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#DBEAFE',
  },
  adminAiBannerTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: '#1E3A8A',
  },
  aiLiveBadge: {
    backgroundColor: '#2563EB',
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
  },
  aiLiveBadgeText: {
    fontSize: 8,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  adminAiBannerSub: {
    fontSize: 10.5,
    color: '#475569',
    marginTop: 2,
    lineHeight: 14,
  },
  metricsRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 10,
  },
  metricCard: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: 8,
    padding: 8,
    borderWidth: 1,
    borderColor: '#FDE68A',
    alignItems: 'center',
  },
  metricNumber: {
    fontSize: 12,
    fontWeight: '800',
    color: '#0F172A',
    marginTop: 4,
  },
  metricLabel: {
    fontSize: 9,
    color: '#64748B',
    fontWeight: '600',
    marginTop: 1,
    textAlign: 'center',
  },
  adminActionShortcuts: {
    flexDirection: 'row',
    gap: 8,
  },
  adminActionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 7,
    borderRadius: 6,
    gap: 4,
  },
  adminActionBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  directorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FEF3C7',
    borderWidth: 1.5,
    borderColor: '#F59E0B',
    borderRadius: 14,
    padding: 12,
    marginBottom: 16,
  },
  directorBannerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  directorBannerTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: '#92400E',
  },
  directorBannerSub: {
    fontSize: 11,
    color: '#B45309',
    marginTop: 1,
  },
  liveCard: {
    backgroundColor: '#0F172A',
    borderRadius: 18,
    padding: 16,
    marginBottom: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 10,
    elevation: 4,
  },
  liveBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
  },
  liveDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#EF4444',
  },
  liveBadgeText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#EF4444',
    letterSpacing: 0.5,
  },
  drmBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(16, 185, 129, 0.15)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  drmBadgeText: {
    fontSize: 9,
    fontWeight: '700',
    color: '#34D399',
  },
  liveTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#FFFFFF',
    lineHeight: 22,
  },
  liveTeacher: {
    fontSize: 12,
    color: '#94A3B8',
    marginTop: 4,
  },
  joinLiveBtn: {
    backgroundColor: '#EF4444',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 10,
    borderRadius: 10,
    marginTop: 14,
  },
  joinLiveBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  homeQuizCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
  homeQuizLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
  },
  homeQuizIconBox: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: '#FEF3C7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  homeQuizTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: '#0F172A',
  },
  quizPtsBadge: {
    backgroundColor: '#DCFCE7',
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 4,
  },
  quizPtsBadgeText: {
    fontSize: 9,
    fontWeight: '800',
    color: '#15803D',
  },
  homeQuizSub: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 2,
  },
  section: {
    marginBottom: 22,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0F172A',
    letterSpacing: -0.2,
  },
  seeAllText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#2563EB',
  },
  resumeCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 13,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginTop: 10,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
  resumeThumb: {
    width: 44,
    height: 44,
    borderRadius: 10,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  resumeTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0F172A',
  },
  resumeSub: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 2,
    marginBottom: 6,
  },
  progressBarBg: {
    height: 4,
    backgroundColor: '#E2E8F0',
    borderRadius: 2,
    overflow: 'hidden',
  },
  progressBarFill: {
    height: 4,
    backgroundColor: '#2563EB',
    borderRadius: 2,
  },
  gridRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 22,
    gap: 8,
  },
  gridItem: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    paddingVertical: 14,
    paddingHorizontal: 6,
    borderRadius: 16,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 5,
    elevation: 2,
  },
  iconBox: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  gridText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#0F172A',
    textAlign: 'center',
  },
  gridSub: {
    fontSize: 9,
    color: '#94A3B8',
    marginTop: 2,
  },
  courseCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 14,
    overflow: 'hidden',
  },
  courseImageBox: {
    width: '100%',
    aspectRatio: 16 / 9,
    backgroundColor: '#0F172A',
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  courseThumbnail: {
    width: '100%',
    height: '100%',
  },
  courseTagBadge: {
    position: 'absolute',
    top: 8,
    left: 8,
    backgroundColor: '#0F172A',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#334155',
  },
  courseTagBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#38BDF8',
  },
  courseCardContent: {
    padding: 14,
  },
  courseTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#0F172A',
    lineHeight: 20,
  },
  courseDesc: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 4,
    lineHeight: 18,
  },
  courseMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  courseMeta: {
    fontSize: 11,
    color: '#64748B',
    fontWeight: '500',
  },
  courseActiveStatus: {
    fontSize: 11,
    fontWeight: '700',
    color: '#059669',
  },
  emptyCoursesBox: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderStyle: 'dashed',
    marginTop: 4,
  },
  emptyCoursesTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#334155',
    marginTop: 10,
  },
  emptyCoursesSub: {
    fontSize: 12,
    color: '#64748B',
    textAlign: 'center',
    marginTop: 4,
    lineHeight: 18,
    marginBottom: 16,
  },
  browseCoursesBtn: {
    backgroundColor: '#0F2B48',
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 10,
  },
  browseCoursesBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  updateBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 14,
    gap: 10,
  },
  updateBannerLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  updateIconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#E0E7FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  updateBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 2,
  },
  updateBadgeText: {
    fontSize: 9,
    fontWeight: '900',
    color: '#4F46E5',
    backgroundColor: '#E0E7FF',
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
  },
  updateVersionText: {
    fontSize: 10,
    fontWeight: '700',
  },
  updateTitleText: {
    fontSize: 12,
    fontWeight: '700',
  },
  updateActionBtn: {
    backgroundColor: '#4F46E5',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
  },
  updateActionBtnText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
  },
});
