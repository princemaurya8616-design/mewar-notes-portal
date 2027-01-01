import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  BookMarked,
  BookOpen,
  CalendarDays,
  ChevronRight,
  Clock,
  Download,
  ExternalLink,
  Eye,
  FileSpreadsheet,
  FileText,
  Flower2,
  GraduationCap,
  Search,
  User,
  UserCheck,
  X,
} from 'lucide-react';
import DashboardHeader from '../components/DashboardHeader.jsx';
import DashboardSkeleton from '../components/DashboardSkeleton.jsx';
import NoteViewerModal from '../components/NoteViewerModal.jsx';
import NoticeBanner from '../components/NoticeBanner.jsx';
import NotificationChatBoard from '../components/NotificationChatBoard.jsx';
import StaffAvatar from '../components/StaffAvatar.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useRealtimeMessages } from '../hooks/useRealtimeMessages.js';
import { apiRequest } from '../services/api.js';
import { subscribePortalRealtime } from '../services/realtimeSocket.js';
import { downloadFileDirect } from '../utils/fileDownload.js';

const DASH_CACHE_TTL_MS = 3 * 60 * 1000;

function getNotifSeenKey(murId) {
  return `mu_student_notif_seen_${murId || 'guest'}`;
}

function readNotifSeenTs(murId) {
  try {
    const raw = localStorage.getItem(getNotifSeenKey(murId));
    const parsed = Number(raw);
    if (Number.isFinite(parsed) && parsed > 0) {
      return parsed;
    }
  } catch {
    // Ignore storage errors
  }
  return Date.now() - 24 * 60 * 60 * 1000;
}

function writeNotifSeenTs(murId, ts) {
  try {
    localStorage.setItem(getNotifSeenKey(murId), String(ts));
  } catch {
    // Ignore storage errors
  }
}

function getCacheKey(murId) {
  return `mu_student_dash_v2_${murId || 'active'}`;
}

function readCachedDashboard(murId) {
  for (const store of [
    typeof sessionStorage !== 'undefined' ? sessionStorage : null,
    typeof localStorage !== 'undefined' ? localStorage : null,
  ]) {
    if (!store) continue;
    try {
      const raw = store.getItem(getCacheKey(murId));
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      if (parsed && parsed.student && Array.isArray(parsed.notes)) {
        return parsed;
      }
    } catch {
      // Ignore storage errors
    }
  }
  return null;
}

function writeCachedDashboard(murId, payload) {
  let serialized = '';
  try {
    serialized = JSON.stringify({ ...payload, _cachedAt: Date.now() });
  } catch {
    return;
  }
  for (const store of [
    typeof sessionStorage !== 'undefined' ? sessionStorage : null,
    typeof localStorage !== 'undefined' ? localStorage : null,
  ]) {
    if (!store) continue;
    try {
      if (payload?.student?.murId) {
        store.setItem(getCacheKey(payload.student.murId), serialized);
      }
      if (murId) {
        store.setItem(getCacheKey(murId), serialized);
      }
    } catch {
      // Ignore storage errors
    }
  }
}

function getOrdinalYear(yearNum) {
  if (yearNum === 1) return '1st Year';
  if (yearNum === 2) return '2nd Year';
  if (yearNum === 3) return '3rd Year';
  return `${yearNum}th Year`;
}

function getFileExtensionBadge(url) {
  if (!url) return 'FILE';
  try {
    const pathname = new URL(url, window.location.origin).pathname;
    const dot = pathname.lastIndexOf('.');
    return dot >= 0 ? pathname.slice(dot + 1).toUpperCase().slice(0, 6) : 'FILE';
  } catch {
    return 'FILE';
  }
}

function parseTermFromLabel(label, precomputed) {
  if (precomputed && (precomputed.termYear || precomputed.isAllYears)) {
    return {
      year: precomputed.termYear || null,
      sem: precomputed.termSemester || null,
      isAllYears: Boolean(precomputed.isAllYears),
      normalized: String(label || 'ALL').trim().toUpperCase(),
    };
  }
  const normalized = String(label || 'ALL')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, ' ');
  if (!normalized || normalized === 'ALL') {
    return { year: null, sem: null, isAllYears: true, normalized: 'ALL' };
  }
  const semMatch = normalized.match(/^(\d+)\s*SEM\b/i);
  if (semMatch) {
    const sem = parseInt(semMatch[1], 10);
    return {
      year: sem >= 1 ? Math.ceil(sem / 2) : null,
      sem: sem >= 1 ? sem : null,
      isAllYears: false,
      normalized,
    };
  }
  const yearMatch = normalized.match(/^(\d+)\s*YEAR\b/i);
  if (yearMatch) {
    const year = parseInt(yearMatch[1], 10);
    return {
      year: year >= 1 ? year : null,
      sem: null,
      isAllYears: false,
      normalized,
    };
  }
  return { year: null, sem: null, isAllYears: false, normalized };
}

function parseUnitNumber(unitLabel) {
  const str = String(unitLabel || '').trim();
  if (!str) return 999;
  const match = str.match(/(\d+)/);
  return match ? parseInt(match[1], 10) : 999;
}

function normalizeUnitLabel(unitLabel) {
  const str = String(unitLabel || '').trim();
  if (!str) return '';
  const unitMatch = str.match(/^unit[\s\-_]*(\d+)$/i);
  if (unitMatch) return `Unit ${parseInt(unitMatch[1], 10)}`;
  return str;
}

function formatCompactTermBadge(term, rawSemester) {
  if (term.isAllYears) return 'General';
  if (term.sem) return `Sem ${term.sem}`;
  if (term.year) return getOrdinalYear(term.year);
  return rawSemester || 'General';
}

function sortNotesRecentFirst(notes) {
  return [...notes].sort((a, b) => {
    const timeA = a.created_at ? new Date(a.created_at).getTime() : 0;
    const timeB = b.created_at ? new Date(b.created_at).getTime() : 0;
    if (timeA !== timeB) return timeB - timeA;
    const ua = parseUnitNumber(a.unit_label);
    const ub = parseUnitNumber(b.unit_label);
    if (ua !== ub) return ub - ua;
    return String(a.title || '').localeCompare(String(b.title || ''));
  });
}

// Typo-tolerant Fuzzy Search Helpers
function normalizeSearchText(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function buildAcronym(str) {
  const words = normalizeSearchText(str).split(' ').filter(Boolean);
  if (words.length < 2) return '';
  return words.map((w) => w[0]).join('');
}

function levenshteinDistance(a, b) {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  if (Math.abs(m - n) > 4) return Math.abs(m - n);

  const prev = new Array(n + 1);
  const curr = new Array(n + 1);
  for (let j = 0; j <= n; j += 1) prev[j] = j;

  for (let i = 1; i <= m; i += 1) {
    curr[0] = i;
    for (let j = 1; j <= n; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= n; j += 1) prev[j] = curr[j];
  }
  return prev[n];
}

function bigramDiceSimilarity(a, b) {
  if (a.length < 2 || b.length < 2) return 0;
  const setA = new Map();
  for (let i = 0; i < a.length - 1; i += 1) {
    const bg = a.slice(i, i + 2);
    setA.set(bg, (setA.get(bg) || 0) + 1);
  }
  let overlap = 0;
  for (let i = 0; i < b.length - 1; i += 1) {
    const bg = b.slice(i, i + 2);
    const count = setA.get(bg) || 0;
    if (count > 0) {
      overlap += 1;
      setA.set(bg, count - 1);
    }
  }
  return (2 * overlap) / (a.length - 1 + (b.length - 1));
}

function scoreFieldMatch(queryNorm, queryTokens, text, weight = 1) {
  const clean = normalizeSearchText(text);
  if (!clean) return 0;
  if (clean === queryNorm) return 120 * weight;
  if (clean.includes(queryNorm)) return 85 * weight;

  const acronym = buildAcronym(clean);
  if (acronym && acronym === queryNorm.replace(/\s+/g, '')) {
    return 95 * weight;
  }
  if (acronym && acronym.includes(queryNorm.replace(/\s+/g, '')) && queryNorm.length >= 2) {
    return 70 * weight;
  }

  const targetWords = clean.split(' ').filter(Boolean);
  let totalScore = 0;

  for (const qt of queryTokens) {
    if (!qt) continue;
    let bestTokenScore = 0;

    if (clean.includes(qt)) {
      bestTokenScore = Math.max(bestTokenScore, 55);
    }

    for (const tw of targetWords) {
      if (tw === qt) {
        bestTokenScore = Math.max(bestTokenScore, 75);
        break;
      }
      if (tw.startsWith(qt) && qt.length >= 2) {
        bestTokenScore = Math.max(bestTokenScore, 62);
        continue;
      }
      const maxDist = qt.length <= 4 ? 1 : 2;
      const dist = levenshteinDistance(qt, tw);
      if (dist <= maxDist) {
        bestTokenScore = Math.max(bestTokenScore, 50 - dist * 14);
        continue;
      }
      // Partial prefix typo check when word lengths differ
      if (tw.length > qt.length + 1 && qt.length >= 3) {
        const prefixSlice = tw.slice(0, qt.length + 1);
        const pDist = levenshteinDistance(qt, prefixSlice);
        if (pDist <= maxDist) {
          bestTokenScore = Math.max(bestTokenScore, 42 - pDist * 10);
        }
      }
      const dice = bigramDiceSimilarity(qt, tw);
      if (dice >= 0.45) {
        bestTokenScore = Math.max(bestTokenScore, Math.round(dice * 45));
      }
    }

    totalScore += bestTokenScore;
  }

  // Whole-phrase Dice fallback for joined words like "cloudcomputing"
  const compactQuery = queryNorm.replace(/\s+/g, '');
  const compactTarget = clean.replace(/\s+/g, '');
  if (compactQuery.length >= 3 && compactTarget.length >= 3) {
    const wholeDice = bigramDiceSimilarity(compactQuery, compactTarget);
    if (wholeDice >= 0.42) {
      totalScore = Math.max(totalScore, Math.round(wholeDice * 60));
    }
  }

  return totalScore * weight;
}

function buildSubjectCardsFromList(allSubjects) {
  return allSubjects
    .map((sub) => {
      const sortedNotes = sortNotesRecentFirst(sub.notes || []);
      const teachers = new Set(
        sortedNotes.map((n) => n.uploaded_by_name).filter(Boolean)
      );
      if (teachers.size === 0) {
        for (const tn of sub.teacherNames || []) teachers.add(tn);
      }

      const unitMap = new Map();
      for (const n of sortedNotes) {
        const norm = normalizeUnitLabel(n.unit_label);
        if (norm && !unitMap.has(norm)) {
          unitMap.set(norm, {
            label: norm,
            order: parseUnitNumber(norm),
          });
        }
      }
      const unitLabels = Array.from(unitMap.values())
        .sort((a, b) =>
          a.order !== b.order ? a.order - b.order : a.label.localeCompare(b.label)
        )
        .map((u) => u.label);

      const latestTime = sortedNotes[0]?.created_at
        ? new Date(sortedNotes[0].created_at).getTime()
        : 0;

      // Determine best matching year & semester for navigation from search
      const firstNote = sortedNotes[0];
      const parsedTerm = firstNote
        ? parseTermFromLabel(firstNote.semester, firstNote)
        : parseTermFromLabel((sub.targetTerms || [])[0] || 'ALL');

      const primaryAvatarUrl =
        sortedNotes.find((n) => n.uploaded_by_avatar_url)?.uploaded_by_avatar_url ||
        sub.primaryAvatarUrl ||
        null;

      return {
        subjectName: sub.subjectName,
        teacherNames: Array.from(teachers),
        primaryAvatarUrl,
        notes: sortedNotes,
        unitLabels,
        latestTime,
        targetYear: parsedTerm.year,
        targetSem: parsedTerm.sem,
      };
    })
    .filter((s) => s.notes.length > 0 || s.teacherNames.length > 0)
    .sort((a, b) => b.latestTime - a.latestTime);
}

function fuzzySearchDashboard(query, allNotes, allSubjects) {
  const queryNorm = normalizeSearchText(query);
  const queryTokens = queryNorm.split(' ').filter(Boolean);
  const allSubjectCards = buildSubjectCardsFromList(allSubjects);
  const recentNotes = sortNotesRecentFirst(allNotes);

  if (!queryNorm) {
    return {
      subjects: allSubjectCards,
      notes: recentNotes,
      isFuzzyFallback: false,
      hasExactMatches: true,
    };
  }

  const scoredSubjects = allSubjectCards
    .map((sub) => {
      const nameScore = scoreFieldMatch(queryNorm, queryTokens, sub.subjectName, 1.5);
      const teacherScore = Math.max(
        0,
        ...sub.teacherNames.map((t) => scoreFieldMatch(queryNorm, queryTokens, t, 1.25))
      );
      const noteTitleScore = Math.max(
        0,
        ...sub.notes.map((n) => scoreFieldMatch(queryNorm, queryTokens, n.title, 0.9))
      );
      const score = Math.max(nameScore, teacherScore, noteTitleScore);
      return { item: sub, score };
    })
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return b.item.latestTime - a.item.latestTime;
    });

  const scoredNotes = recentNotes
    .map((note) => {
      const titleScore = scoreFieldMatch(queryNorm, queryTokens, note.title, 1.45);
      const subjectScore = scoreFieldMatch(
        queryNorm,
        queryTokens,
        note.subject_name,
        1.25
      );
      const teacherScore = scoreFieldMatch(
        queryNorm,
        queryTokens,
        note.uploaded_by_name,
        1.15
      );
      const unitScore = scoreFieldMatch(queryNorm, queryTokens, note.unit_label, 1.0);
      const semScore = scoreFieldMatch(queryNorm, queryTokens, note.semester, 0.95);
      const summaryScore = scoreFieldMatch(queryNorm, queryTokens, note.summary, 0.8);
      const score = Math.max(
        titleScore,
        subjectScore,
        teacherScore,
        unitScore,
        semScore,
        summaryScore
      );
      return { item: note, score };
    })
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      const tA = a.item.created_at ? new Date(a.item.created_at).getTime() : 0;
      const tB = b.item.created_at ? new Date(b.item.created_at).getTime() : 0;
      return tB - tA;
    });

  const matchedSubjects = scoredSubjects
    .filter((entry) => entry.score >= 22)
    .map((entry) => entry.item);
  const matchedNotes = scoredNotes
    .filter((entry) => entry.score >= 20)
    .map((entry) => entry.item);

  const hasExactMatches = matchedSubjects.length > 0 || matchedNotes.length > 0;

  if (hasExactMatches) {
    return {
      subjects: matchedSubjects,
      notes: matchedNotes,
      isFuzzyFallback: false,
      hasExactMatches: true,
    };
  }

  // Graceful related fallback for heavy typos so user always gets relevant content
  return {
    subjects: scoredSubjects.slice(0, 4).map((e) => e.item),
    notes: scoredNotes.slice(0, 6).map((e) => e.item),
    isFuzzyFallback: true,
    hasExactMatches: false,
  };
}

// Predefined falling flower particles for smooth GPU-only animation inside Profile Card
const HERO_FLOWERS = [
  { id: 1, left: '6%', size: 15, delay: '-1.2s', duration: '6.8s', drift: '18px' },
  { id: 2, left: '16%', size: 12, delay: '-4.4s', duration: '8.2s', drift: '-14px' },
  { id: 3, left: '28%', size: 17, delay: '-2.6s', duration: '7.4s', drift: '22px' },
  { id: 4, left: '39%', size: 13, delay: '-5.8s', duration: '6.4s', drift: '-18px' },
  { id: 5, left: '51%', size: 16, delay: '-0.8s', duration: '7.9s', drift: '16px' },
  { id: 6, left: '63%', size: 12, delay: '-3.5s', duration: '6.9s', drift: '-20px' },
  { id: 7, left: '74%', size: 18, delay: '-6.1s', duration: '8.6s', drift: '14px' },
  { id: 8, left: '84%', size: 14, delay: '-2.1s', duration: '7.1s', drift: '-15px' },
  { id: 9, left: '93%', size: 15, delay: '-4.9s', duration: '6.6s', drift: '-22px' },
  { id: 10, left: '44%', size: 11, delay: '-7.3s', duration: '9.1s', drift: '20px' },
];

export default function StudentDashboard() {
  const { user: authUser, logout } = useAuth();
  const navigate = useNavigate();

  const [data, setData] = useState(() => readCachedDashboard(authUser?.murId));
  const [loading, setLoading] = useState(() => !readCachedDashboard(authUser?.murId));
  const [error, setError] = useState('');

  // Independent Page Navigation States:
  // Recent/Home: selectedYear=null, selectedSem=null, selectedSubject=null, isSearchPage=false
  // Search Page: isSearchPage=true
  // Year Page: selectedYear=1..N, selectedSem=null
  // Semester Subjects Page: selectedYear=1..N, selectedSem=1..2N, selectedSubject=null
  // Subject Units Page: selectedSubject='...'
  const [selectedYear, setSelectedYear] = useState(null);
  const [selectedSem, setSelectedSem] = useState(null);
  const [selectedSubject, setSelectedSubject] = useState(null);
  const [selectedUnit, setSelectedUnit] = useState('ALL');
  const [isSearchPage, setIsSearchPage] = useState(false);
  const [isNotificationsPage, setIsNotificationsPage] = useState(false);
  const [isSyllabusPage, setIsSyllabusPage] = useState(false);
  const [selectedSyllabusYear, setSelectedSyllabusYear] = useState(null);
  const [selectedSyllabusSem, setSelectedSyllabusSem] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedNote, setSelectedNote] = useState(null);

  const realtime = useRealtimeMessages();
  const [lastSeenNotifTs, setLastSeenNotifTs] = useState(() =>
    readNotifSeenTs(authUser?.murId)
  );

  const searchInputRef = useRef(null);
  const contentScrollRef = useRef(null);
  const dataRef = useRef(data);
  dataRef.current = data;

  useEffect(() => {
    setLastSeenNotifTs(readNotifSeenTs(authUser?.murId));
  }, [authUser?.murId]);

  const scrollToTop = useCallback(() => {
    contentScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const loadDashboard = useCallback(
    async ({ silent = false } = {}) => {
      if (!silent && !dataRef.current) {
        setLoading(true);
      }
      try {
        const res = await apiRequest('/student/dashboard');
        setData(res);
        setError('');
        writeCachedDashboard(authUser?.murId, res);
      } catch (err) {
        if (err?.status === 401) {
          for (const store of [
            typeof sessionStorage !== 'undefined' ? sessionStorage : null,
            typeof localStorage !== 'undefined' ? localStorage : null,
          ]) {
            if (!store) continue;
            try {
              Object.keys(store)
                .filter((k) => k.startsWith('mu_student_dash_'))
                .forEach((k) => store.removeItem(k));
            } catch {
              // Ignore storage errors
            }
          }
          await logout();
          navigate('/', { replace: true });
          return;
        }
        if (!dataRef.current) {
          setError(err.message || 'Unable to load academic notes.');
        }
      } finally {
        setLoading(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [authUser?.murId]
  );

  useEffect(() => {
    const cached = readCachedDashboard(authUser?.murId);
    if (cached) {
      setData((prev) => prev || cached);
      setLoading(false);
    }
    const isFresh =
      cached?._cachedAt && Date.now() - cached._cachedAt < DASH_CACHE_TTL_MS;
    if (!isFresh) {
      loadDashboard({ silent: Boolean(cached || data) });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authUser?.murId]);

  useEffect(() => {
    let refreshTimer = null;
    const scheduleRefresh = () => {
      if (refreshTimer) clearTimeout(refreshTimer);
      refreshTimer = setTimeout(() => {
        loadDashboard({ silent: true });
      }, 150);
    };

    const unsubscribe = subscribePortalRealtime({
      onEvent: (payload) => {
        if (!payload?.type) return;
        if (
          payload.type.startsWith('note_') ||
          payload.type.startsWith('subject_') ||
          payload.type.startsWith('syllabus_') ||
          payload.type.startsWith('notice_')
        ) {
          scheduleRefresh();
        }
      },
    });

    return () => {
      if (refreshTimer) clearTimeout(refreshTimer);
      unsubscribe();
    };
  }, [loadDashboard]);

  useEffect(() => {
    if (isSearchPage && searchInputRef.current) {
      const activeTag = document.activeElement?.tagName;
      if (activeTag !== 'INPUT') {
        const timer = setTimeout(() => {
          searchInputRef.current?.focus();
        }, 60);
        return () => clearTimeout(timer);
      }
    }
    return undefined;
  }, [isSearchPage]);

  const courseInfo = data?.courseInfo;
  const durationYears = Math.max(
    courseInfo?.durationYears || 3,
    courseInfo?.currentYear || 1
  );
  const currentYear = courseInfo?.currentYear || 1;
  const currentSem = useMemo(() => {
    if (courseInfo?.currentSem) return Number(courseInfo.currentSem);
    const semMatch = String(courseInfo?.semester || '').match(/(\d+)/);
    if (semMatch) return parseInt(semMatch[1], 10);
    return currentYear ? currentYear * 2 - 1 : 1;
  }, [courseInfo, currentYear]);

  const allNotes = useMemo(() => data?.notes || [], [data]);
  const allSyllabi = useMemo(() => data?.syllabi || [], [data]);
  const allSubjects = useMemo(() => data?.subjects || [], [data]);

  const noteMatchesYearSem = useCallback((note, targetYear, targetSem) => {
    const term = parseTermFromLabel(note.semester, note);
    if (term.isAllYears) return true;
    if (targetSem) {
      if (term.sem === targetSem) return true;
      if (term.year === targetYear && !term.sem) return true;
      return false;
    }
    if (targetYear) {
      return term.year === targetYear;
    }
    return true;
  }, []);

  // Build Subject + Teacher directory cards sorted recent-first
  const getSubjectsForYearSem = useCallback(
    (targetYear, targetSem) => {
      const map = new Map();

      for (const sub of allSubjects) {
        const matchingNotes = sub.notes.filter((n) =>
          noteMatchesYearSem(n, targetYear, targetSem)
        );
        const targetsThisTerm = (sub.targetTerms || []).some((tLabel) => {
          const t = parseTermFromLabel(tLabel);
          if (t.isAllYears) return true;
          if (targetSem) {
            return t.sem === targetSem || (t.year === targetYear && !t.sem);
          }
          return t.year === targetYear;
        });

        if (matchingNotes.length === 0 && !targetsThisTerm) continue;

        const teachers = new Set(
          matchingNotes.map((n) => n.uploaded_by_name).filter(Boolean)
        );
        if (teachers.size === 0) {
          for (const tn of sub.teacherNames || []) teachers.add(tn);
        }

        const sortedNotes = sortNotesRecentFirst(matchingNotes);
        const unitMap = new Map();
        for (const n of sortedNotes) {
          const norm = normalizeUnitLabel(n.unit_label);
          if (norm && !unitMap.has(norm)) {
            unitMap.set(norm, {
              label: norm,
              order: parseUnitNumber(norm),
            });
          }
        }
        const unitLabels = Array.from(unitMap.values())
          .sort((a, b) =>
            a.order !== b.order ? a.order - b.order : a.label.localeCompare(b.label)
          )
          .map((u) => u.label);

        const latestTime = sortedNotes[0]?.created_at
          ? new Date(sortedNotes[0].created_at).getTime()
          : 0;

        const primaryAvatarUrl =
          sortedNotes.find((n) => n.uploaded_by_avatar_url)?.uploaded_by_avatar_url ||
          sub.primaryAvatarUrl ||
          null;

        map.set(sub.subjectName, {
          subjectName: sub.subjectName,
          teacherNames: Array.from(teachers),
          primaryAvatarUrl,
          notes: sortedNotes,
          unitLabels,
          latestTime,
        });
      }

      return Array.from(map.values())
        .filter((item) => item.notes.length > 0 || item.teacherNames.length > 0)
        .sort((a, b) => {
          if (b.latestTime !== a.latestTime) {
            return b.latestTime - a.latestTime;
          }
          if (b.notes.length !== a.notes.length) {
            return b.notes.length - a.notes.length;
          }
          return a.subjectName.localeCompare(b.subjectName);
        });
    },
    [allSubjects, noteMatchesYearSem]
  );

  // Recent semester subject list for Recent/Home Page
  const homeSemInfo = useMemo(() => {
    const activeSubjects = getSubjectsForYearSem(currentYear, currentSem);
    if (activeSubjects.some((s) => s.notes.length > 0)) {
      return { year: currentYear, sem: currentSem };
    }
    const recent = sortNotesRecentFirst(allNotes)[0];
    if (recent) {
      const t = parseTermFromLabel(recent.semester, recent);
      return {
        year: t.year || currentYear,
        sem: t.sem || currentSem,
      };
    }
    return { year: currentYear, sem: currentSem };
  }, [allNotes, currentYear, currentSem, getSubjectsForYearSem]);

  const homeSubjectList = useMemo(
    () => getSubjectsForYearSem(homeSemInfo.year, homeSemInfo.sem),
    [homeSemInfo, getSubjectsForYearSem]
  );

  // Dedicated Global Typo-Tolerant Search Results
  const globalSearchResult = useMemo(
    () => fuzzySearchDashboard(searchQuery, allNotes, allSubjects),
    [searchQuery, allNotes, allSubjects]
  );

  const yearButtons = useMemo(() => {
    const list = [];
    for (let y = 1; y <= durationYears; y += 1) {
      list.push({ year: y, label: getOrdinalYear(y) });
    }
    return list;
  }, [durationYears]);

  const yearSemesterCards = useMemo(() => {
    if (!selectedYear) return [];
    const s1 = selectedYear * 2 - 1;
    const s2 = selectedYear * 2;
    return [s1, s2].map((semNum) => {
      const subs = getSubjectsForYearSem(selectedYear, semNum);
      const noteCount = subs.reduce((acc, s) => acc + s.notes.length, 0);
      return {
        sem: semNum,
        label: `Semester ${semNum}`,
        subjectCount: subs.length,
        noteCount,
        isCurrent: semNum === currentSem,
      };
    });
  }, [selectedYear, currentSem, getSubjectsForYearSem]);

  const semesterSubjectList = useMemo(() => {
    if (!selectedYear || !selectedSem) return [];
    return getSubjectsForYearSem(selectedYear, selectedSem);
  }, [selectedYear, selectedSem, getSubjectsForYearSem]);

  const selectedSubjectAllNotes = useMemo(() => {
    if (!selectedSubject || !selectedYear || !selectedSem) return [];
    const matched = allNotes.filter(
      (n) =>
        n.subject_name === selectedSubject &&
        noteMatchesYearSem(n, selectedYear, selectedSem)
    );
    return sortNotesRecentFirst(matched);
  }, [allNotes, selectedSubject, selectedYear, selectedSem, noteMatchesYearSem]);

  const selectedSubjectTeachers = useMemo(() => {
    const fromNotes = Array.from(
      new Set(selectedSubjectAllNotes.map((n) => n.uploaded_by_name).filter(Boolean))
    );
    if (fromNotes.length > 0) return fromNotes;
    const subEntry = allSubjects.find((s) => s.subjectName === selectedSubject);
    return subEntry?.teacherNames || [];
  }, [selectedSubjectAllNotes, allSubjects, selectedSubject]);

  const selectedSubjectPrimaryAvatar = useMemo(() => {
    const fromNote = selectedSubjectAllNotes.find(
      (n) => n.uploaded_by_avatar_url
    )?.uploaded_by_avatar_url;
    if (fromNote) return fromNote;
    const subEntry = allSubjects.find((s) => s.subjectName === selectedSubject);
    return subEntry?.primaryAvatarUrl || null;
  }, [selectedSubjectAllNotes, allSubjects, selectedSubject]);

  const unitButtons = useMemo(() => {
    if (!selectedSubject) return [];
    const unitMap = new Map();
    for (const n of selectedSubjectAllNotes) {
      const norm = normalizeUnitLabel(n.unit_label) || 'Notes';
      if (!unitMap.has(norm)) {
        unitMap.set(norm, {
          key: norm,
          label: norm,
          order: parseUnitNumber(norm),
          count: 0,
        });
      }
      unitMap.get(norm).count += 1;
    }
    return Array.from(unitMap.values()).sort((a, b) =>
      a.order !== b.order ? a.order - b.order : a.label.localeCompare(b.label)
    );
  }, [selectedSubject, selectedSubjectAllNotes]);

  const selectedSubjectVisibleNotes = useMemo(() => {
    return selectedSubjectAllNotes.filter((n) => {
      if (selectedUnit === 'ALL') return true;
      const norm = normalizeUnitLabel(n.unit_label) || 'Notes';
      return norm === selectedUnit;
    });
  }, [selectedSubjectAllNotes, selectedUnit]);

  const syllabusYearCards = useMemo(() => {
    const cards = [];
    for (let y = 1; y <= durationYears; y += 1) {
      const count = allSyllabi.filter((syl) => {
        const term = parseTermFromLabel(syl.semester, syl);
        return term.isAllYears || term.year === y;
      }).length;
      cards.push({
        yearKey: y,
        label: getOrdinalYear(y),
        count,
        isCurrent: y === currentYear,
      });
    }

    const generalCount = allSyllabi.filter(
      (syl) => parseTermFromLabel(syl.semester, syl).isAllYears
    ).length;
    if (generalCount > 0) {
      cards.push({
        yearKey: 'ALL',
        label: 'All Years Syllabus',
        count: generalCount,
        isCurrent: false,
      });
    }
    return cards;
  }, [allSyllabi, durationYears, currentYear]);

  const syllabusSemesterCards = useMemo(() => {
    if (typeof selectedSyllabusYear !== 'number') return [];
    const s1 = selectedSyllabusYear * 2 - 1;
    const s2 = selectedSyllabusYear * 2;
    return [s1, s2].map((semNum) => {
      const count = allSyllabi.filter((syl) => {
        const term = parseTermFromLabel(syl.semester, syl);
        return (
          term.isAllYears ||
          term.sem === semNum ||
          (term.year === selectedSyllabusYear && !term.sem)
        );
      }).length;
      return {
        sem: semNum,
        label: `Semester ${semNum}`,
        count,
        isCurrent: semNum === currentSem,
      };
    });
  }, [allSyllabi, selectedSyllabusYear, currentSem]);

  const selectedYearSyllabi = useMemo(() => {
    if (selectedSyllabusYear === null) return [];
    const matched = allSyllabi.filter((syl) => {
      const term = parseTermFromLabel(syl.semester, syl);
      if (selectedSyllabusYear === 'ALL') return term.isAllYears;
      if (selectedSyllabusSem !== null) {
        return (
          term.isAllYears ||
          term.sem === selectedSyllabusSem ||
          (term.year === selectedSyllabusYear && !term.sem)
        );
      }
      return term.isAllYears || term.year === selectedSyllabusYear;
    });
    return sortNotesRecentFirst(matched);
  }, [allSyllabi, selectedSyllabusYear, selectedSyllabusSem]);

  // Navigation Handlers
  const handleGoRecent = () => {
    setIsSearchPage(false);
    setIsNotificationsPage(false);
    setIsSyllabusPage(false);
    setSelectedSyllabusYear(null);
    setSelectedSyllabusSem(null);
    setSelectedYear(null);
    setSelectedSem(null);
    setSelectedSubject(null);
    setSelectedUnit('ALL');
    scrollToTop();
  };

  const handleOpenSearchPage = () => {
    setIsNotificationsPage(false);
    setIsSyllabusPage(false);
    setSelectedSyllabusYear(null);
    setSelectedSyllabusSem(null);
    setIsSearchPage((prev) => (prev && !searchQuery.trim() ? false : true));
    scrollToTop();
  };

  const handleOpenNotificationsPage = () => {
    const nowTs = Date.now();
    setLastSeenNotifTs(nowTs);
    writeNotifSeenTs(authUser?.murId, nowTs);
    realtime.markAllSeen?.();
    setIsSearchPage(false);
    setIsSyllabusPage(false);
    setSelectedSyllabusYear(null);
    setSelectedSyllabusSem(null);
    setSelectedYear(null);
    setSelectedSem(null);
    setSelectedSubject(null);
    setSelectedUnit('ALL');
    setIsNotificationsPage(true);
    scrollToTop();
  };

  const handleOpenSyllabusPage = () => {
    setIsSearchPage(false);
    setIsNotificationsPage(false);
    setSelectedYear(null);
    setSelectedSem(null);
    setSelectedSubject(null);
    setSelectedUnit('ALL');
    setIsSyllabusPage(true);
    setSelectedSyllabusYear(null);
    setSelectedSyllabusSem(null);
    scrollToTop();
  };

  const handleSelectSyllabusYear = (yearKey) => {
    setIsSearchPage(false);
    setIsNotificationsPage(false);
    setIsSyllabusPage(true);
    setSelectedSyllabusYear(yearKey);
    setSelectedSyllabusSem(null);
    scrollToTop();
  };

  const handleSelectSyllabusSem = (semNum) => {
    setIsSearchPage(false);
    setIsNotificationsPage(false);
    setIsSyllabusPage(true);
    setSelectedSyllabusSem(semNum);
    scrollToTop();
  };

  const handleSelectYear = (year) => {
    setIsSearchPage(false);
    setIsNotificationsPage(false);
    setIsSyllabusPage(false);
    setSelectedSyllabusYear(null);
    setSelectedSyllabusSem(null);
    setSelectedYear(year);
    setSelectedSem(null);
    setSelectedSubject(null);
    setSelectedUnit('ALL');
    scrollToTop();
  };

  const handleSelectSem = (sem) => {
    setIsSearchPage(false);
    setIsNotificationsPage(false);
    setIsSyllabusPage(false);
    setSelectedSyllabusYear(null);
    setSelectedSyllabusSem(null);
    setSelectedSem(sem);
    setSelectedSubject(null);
    setSelectedUnit('ALL');
    scrollToTop();
  };

  const handleSelectSubject = (subjectName, yearOverride = null, semOverride = null) => {
    setIsSearchPage(false);
    setIsNotificationsPage(false);
    setIsSyllabusPage(false);
    setSelectedSyllabusYear(null);
    setSelectedSyllabusSem(null);
    if (yearOverride) setSelectedYear(yearOverride);
    if (semOverride) setSelectedSem(semOverride);
    setSelectedSubject(subjectName);
    setSelectedUnit('ALL');
    scrollToTop();
  };

  const handleBackStep = () => {
    if (isNotificationsPage) {
      setIsNotificationsPage(false);
      scrollToTop();
      return;
    }
    if (isSyllabusPage) {
      if (selectedSyllabusSem !== null) {
        setSelectedSyllabusSem(null);
        scrollToTop();
        return;
      }
      if (selectedSyllabusYear !== null) {
        setSelectedSyllabusYear(null);
        scrollToTop();
        return;
      }
      setIsSyllabusPage(false);
      scrollToTop();
      return;
    }
    if (isSearchPage) {
      setIsSearchPage(false);
      scrollToTop();
      return;
    }
    if (selectedSubject) {
      setSelectedSubject(null);
      setSelectedUnit('ALL');
      scrollToTop();
      return;
    }
    if (selectedSem) {
      setSelectedSem(null);
      scrollToTop();
      return;
    }
    if (selectedYear) {
      setSelectedYear(null);
      scrollToTop();
    }
  };

  const student = data?.student || authUser;
  const department = data?.department;
  const studentDeptCode = student?.departmentCode || '';

  const mergedActiveNotices = useMemo(() => {
    const map = new Map();
    const nowMs = Date.now();
    const studentDeptNorm = String(studentDeptCode || '').trim().toUpperCase();
    const pushNotice = (n) => {
      if (!n || !n.id) return;
      if (n.expires_at && new Date(n.expires_at).getTime() <= nowMs) return;
      const noticeDeptNorm = String(n.department_code || '').trim().toUpperCase();
      if (studentDeptNorm && noticeDeptNorm && noticeDeptNorm !== studentDeptNorm) {
        return;
      }
      map.set(n.id, n);
    };
    (data?.notices || []).forEach(pushNotice);
    (realtime.notices || []).forEach(pushNotice);
    return Array.from(map.values());
  }, [data?.notices, realtime.notices, studentDeptCode]);

  const unreadMessageCount = isNotificationsPage ? 0 : realtime.unreadCount || 0;

  const rtMessageTotal = realtime.messages?.length || 0;
  const rtNoticeTotal = mergedActiveNotices.length;
  useEffect(() => {
    if (!isNotificationsPage) return;
    const nowTs = Date.now();
    setLastSeenNotifTs((prev) => {
      const next = Math.max(prev, nowTs);
      writeNotifSeenTs(authUser?.murId, next);
      return next;
    });
    realtime.markAllSeen?.();
  }, [isNotificationsPage, rtMessageTotal, rtNoticeTotal, authUser?.murId, realtime.markAllSeen]);

  if (loading && !data) {
    return (
      <div className="mu-dash-shell mu-student-float-shell">
        <DashboardHeader subtitle="Student Academic Portal" isStudentDashboard />
        <DashboardSkeleton variant="student" />
      </div>
    );
  }

  const isHomePage =
    !isSearchPage &&
    !isNotificationsPage &&
    !isSyllabusPage &&
    !selectedYear &&
    !selectedSem &&
    !selectedSubject;
  const isYearPage = Boolean(
    !isSearchPage &&
      !isNotificationsPage &&
      !isSyllabusPage &&
      selectedYear &&
      !selectedSem &&
      !selectedSubject
  );
  const isSemesterPage = Boolean(
    !isSearchPage &&
      !isNotificationsPage &&
      !isSyllabusPage &&
      selectedYear &&
      selectedSem &&
      !selectedSubject
  );
  const isSubjectUnitsPage = Boolean(
    !isSearchPage &&
      !isNotificationsPage &&
      !isSyllabusPage &&
      selectedSubject
  );

  const dockLevelKey = isSyllabusPage
    ? `syllabus-${selectedSyllabusYear ?? 'years'}-${selectedSyllabusSem ?? 'sems'}`
    : isNotificationsPage
      ? 'notifications-mode'
      : isSearchPage
        ? 'search-mode'
        : isSubjectUnitsPage
          ? `units-${selectedSubject}`
          : selectedYear
            ? `sem-${selectedYear}`
            : 'home-years';

  // Subject + Teacher Card with minimalistic outline icon matching teacher icon style
  const renderSubjectCard = (sub, onClick) => (
    <button
      key={sub.subjectName}
      type="button"
      className="mu-subject-dir-card"
      onClick={onClick}
    >
      <div className="mu-subject-dir-head">
        <span className={`mu-subject-dot ${sub.primaryAvatarUrl ? 'has-avatar' : ''}`}>
          <StaffAvatar
            src={sub.primaryAvatarUrl}
            name={sub.teacherNames?.[0] || sub.subjectName}
            fallbackIcon={BookOpen}
            iconSize={17}
            iconStrokeWidth={2}
          />
        </span>
        <div className="mu-subject-dir-title-wrap">
          <h4 className="mu-subject-name">{sub.subjectName}</h4>
        </div>
        <span className="mu-unit-total-tag">
          {sub.notes.length} {sub.notes.length === 1 ? 'Note' : 'Notes'}
        </span>
      </div>

      <div className="mu-subject-dir-body">
        <div className="mu-subject-units-preview">
          {sub.unitLabels && sub.unitLabels.length > 0 ? (
            sub.unitLabels.map((uLabel) => (
              <span key={uLabel} className="mu-subject-unit-chip">
                {uLabel}
              </span>
            ))
          ) : (
            <span className="mu-subject-unit-empty">No units uploaded yet</span>
          )}
        </div>

        <div className="mu-subject-dir-foot">
          <div className="mu-subject-dir-teacher">
            <span className={`mu-teacher-badge-icon ${sub.primaryAvatarUrl ? 'has-avatar' : ''}`}>
              <StaffAvatar
                src={sub.primaryAvatarUrl}
                name={sub.teacherNames?.[0] || 'Faculty'}
                fallbackIcon={UserCheck}
                iconSize={14}
                iconStrokeWidth={2.1}
              />
            </span>
            <span>
              {sub.teacherNames.length > 0
                ? sub.teacherNames.join(', ')
                : 'Department Faculty'}
            </span>
          </div>
          <span className="mu-subject-dir-cta">
            <span>View Units</span>
            <ChevronRight size={15} strokeWidth={2.2} />
          </span>
        </div>
      </div>
    </button>
  );

  // Full-Size Unit Note Card with minimalistic outline BookMarked & Teacher icons
  const renderFullUnitCard = (note, idx, showSubjectContext = false) => {
    const term = parseTermFromLabel(note.semester, note);
    const unitNum = parseUnitNumber(note.unit_label);
    const unitLabel = normalizeUnitLabel(note.unit_label) || `Unit ${idx + 1}`;
    const shortCode = unitNum < 999 ? `U${unitNum}` : 'DOC';

    return (
      <article
        key={note.id}
        className="mu-unit-full-card"
        onClick={() => setSelectedNote(note)}
      >
        <div className="mu-unit-full-head">
          <div className="mu-unit-full-top-row">
            <span className="mu-unit-full-pill">
              <BookMarked size={14} strokeWidth={2.1} />
              <span className="mu-unit-full-code">{shortCode}</span>
              <span>{unitLabel}</span>
            </span>
            <div className="mu-unit-full-badges">
              <span className="mu-unit-total-tag">
                {formatCompactTermBadge(term, note.semester)}
              </span>
              {note.resource_url && (
                <span className="mu-unit-ext-badge" title="External resource">
                  <ExternalLink size={12} strokeWidth={2.1} />
                </span>
              )}
            </div>
          </div>

          <h4 className="mu-unit-full-title">{note.title}</h4>
          {note.subject_name && (showSubjectContext || note.uploaded_by_avatar_url) && (
            <div className="mu-unit-full-subject-sub">
              <span
                className={`mu-note-sub-avatar is-on-dark ${
                  note.uploaded_by_avatar_url ? 'has-avatar' : ''
                }`}
              >
                <StaffAvatar
                  src={note.uploaded_by_avatar_url}
                  name={note.uploaded_by_name || note.subject_name}
                  fallbackIcon={BookOpen}
                  iconSize={12}
                  iconStrokeWidth={2}
                />
              </span>
              <span>{note.subject_name}</span>
            </div>
          )}
        </div>

        <div className="mu-unit-full-body">
          {note.summary && <p className="mu-unit-full-summary">{note.summary}</p>}

          <div className="mu-unit-full-foot">
            <div className="mu-subject-dir-teacher">
              <span className={`mu-teacher-badge-icon ${note.uploaded_by_avatar_url ? 'has-avatar' : ''}`}>
                <StaffAvatar
                  src={note.uploaded_by_avatar_url}
                  name={note.uploaded_by_name || 'Faculty'}
                  fallbackIcon={UserCheck}
                  iconSize={14}
                  iconStrokeWidth={2.1}
                />
              </span>
              <span>{note.uploaded_by_name || 'Faculty'}</span>
            </div>
            <span className="mu-unit-full-open-cta">
              <FileText size={13} strokeWidth={2.1} />
              <span>Open Note</span>
              <ChevronRight size={14} strokeWidth={2.2} />
            </span>
          </div>
        </div>
      </article>
    );
  };

  const sidebarSectionTitle = isSyllabusPage
    ? typeof selectedSyllabusYear === 'number'
      ? 'Syllabus Semesters'
      : 'Syllabus Years'
    : isNotificationsPage
      ? 'Department Updates'
      : isSearchPage
        ? 'Quick Browse'
        : isSubjectUnitsPage
          ? 'Units'
          : selectedYear
            ? 'Semesters'
            : 'Academic Years';

  return (
    <div
      className={`mu-dash-shell mu-student-shell ${
        isNotificationsPage ? 'is-fullscreen-chat is-wa-fullscreen' : ''
      }`}
    >
      <DashboardHeader
        subtitle="Student Academic Notes Dashboard"
        onOpenSearch={handleOpenSearchPage}
        isSearchActive={isSearchPage}
        searchValue={searchQuery}
        onSearchChange={(val) => {
          setSearchQuery(val);
          setIsNotificationsPage(false);
          setIsSyllabusPage(false);
          if (!isSearchPage) setIsSearchPage(true);
        }}
        onSearchFocus={() => {
          setIsNotificationsPage(false);
          setIsSyllabusPage(false);
          if (!isSearchPage) setIsSearchPage(true);
        }}
        onOpenNotifications={handleOpenNotificationsPage}
        isNotificationsActive={isNotificationsPage}
        notificationCount={unreadMessageCount}
      />

      <main
        className={`mu-dash-container mu-student-float-main ${
          isNotificationsPage ? 'is-fullscreen-chat' : ''
        }`}
      >
        {isNotificationsPage ? (
          <NotificationChatBoard
            departmentCode={student?.departmentCode}
            departmentName={department?.name}
            fullScreen
            onBack={handleBackStep}
            realtimeState={realtime}
          />
        ) : (
        <div className="mu-student-desktop-grid">
          {/* Desktop-Only Left Sidebar (Replaces Bottom Dock on Desktop) */}
          <aside
            className="mu-student-sidebar mu-desktop-only"
            aria-label="Desktop Course Navigation"
          >
            <div className="mu-sidebar-card">
              <div className="mu-sidebar-head">
                <span className="mu-sidebar-kicker">Navigation</span>
                <span className="mu-sidebar-context">{sidebarSectionTitle}</span>
              </div>

              <nav className="mu-sidebar-nav">
                {(!isHomePage || isSearchPage || isNotificationsPage || isSyllabusPage) && (
                  <button
                    type="button"
                    className="mu-sidebar-btn mu-sidebar-back-btn"
                    onClick={handleBackStep}
                  >
                    <ArrowLeft size={15} strokeWidth={2.2} />
                    <span>Back</span>
                  </button>
                )}

                <button
                  type="button"
                  className={`mu-sidebar-btn ${isHomePage ? 'active' : ''}`}
                  onClick={handleGoRecent}
                >
                  <Clock size={15} strokeWidth={2.1} />
                  <span>Recent</span>
                </button>

                <button
                  type="button"
                  className={`mu-sidebar-btn ${isSyllabusPage ? 'active' : ''}`}
                  onClick={handleOpenSyllabusPage}
                >
                  <FileSpreadsheet size={15} strokeWidth={2.1} />
                  <span>Syllabus</span>
                  {allSyllabi.length > 0 && (
                    <span className="mu-sidebar-count">{allSyllabi.length}</span>
                  )}
                </button>

                <div className="mu-sidebar-divider" />
                <div className="mu-sidebar-group-label">{sidebarSectionTitle}</div>

                {isSyllabusPage &&
                  selectedSyllabusYear === null &&
                  syllabusYearCards.map((sy) => (
                    <button
                      key={sy.yearKey}
                      type="button"
                      className={`mu-sidebar-btn ${
                        selectedSyllabusYear === sy.yearKey ? 'active' : ''
                      } ${sy.isCurrent && selectedSyllabusYear !== sy.yearKey ? 'is-suggested' : ''}`}
                      onClick={() => handleSelectSyllabusYear(sy.yearKey)}
                    >
                      <CalendarDays size={15} strokeWidth={2} />
                      <span>{sy.label}</span>
                      <span className="mu-sidebar-count">{sy.count}</span>
                    </button>
                  ))}

                {isSyllabusPage &&
                  typeof selectedSyllabusYear === 'number' &&
                  syllabusSemesterCards.map((sc) => (
                    <button
                      key={sc.sem}
                      type="button"
                      className={`mu-sidebar-btn ${
                        selectedSyllabusSem === sc.sem ? 'active' : ''
                      } ${sc.isCurrent && selectedSyllabusSem !== sc.sem ? 'is-suggested' : ''}`}
                      onClick={() => handleSelectSyllabusSem(sc.sem)}
                    >
                      <CalendarDays size={15} strokeWidth={2} />
                      <span>{sc.label}</span>
                      <span className="mu-sidebar-count">{sc.count}</span>
                    </button>
                  ))}

                {(isHomePage || isSearchPage || isNotificationsPage) &&
                  yearButtons.map((yb) => (
                    <button
                      key={yb.year}
                      type="button"
                      className={`mu-sidebar-btn ${
                        yb.year === currentYear ? 'is-suggested' : ''
                      }`}
                      onClick={() => handleSelectYear(yb.year)}
                    >
                      <CalendarDays size={15} strokeWidth={2} />
                      <span>{yb.label}</span>
                      {yb.year === currentYear && (
                        <span className="mu-sidebar-tag">Current</span>
                      )}
                    </button>
                  ))}

                {!isSearchPage &&
                  selectedYear &&
                  !isSubjectUnitsPage &&
                  yearSemesterCards.map((sb) => (
                    <button
                      key={sb.sem}
                      type="button"
                      className={`mu-sidebar-btn ${
                        selectedSem === sb.sem ? 'active' : ''
                      }`}
                      onClick={() => handleSelectSem(sb.sem)}
                    >
                      <CalendarDays size={15} strokeWidth={2} />
                      <span>{sb.label}</span>
                      {sb.isCurrent && (
                        <span className="mu-sidebar-tag">Recent</span>
                      )}
                    </button>
                  ))}

                {isSubjectUnitsPage && (
                  <>
                    <button
                      type="button"
                      className={`mu-sidebar-btn ${
                        selectedUnit === 'ALL' ? 'active' : ''
                      }`}
                      onClick={() => setSelectedUnit('ALL')}
                    >
                      <BookOpen size={15} strokeWidth={2} />
                      <span>All Units</span>
                    </button>
                    {unitButtons.map((u) => (
                      <button
                        key={u.key}
                        type="button"
                        className={`mu-sidebar-btn ${
                          selectedUnit === u.key ? 'active' : ''
                        }`}
                        onClick={() => setSelectedUnit(u.key)}
                      >
                        <BookMarked size={15} strokeWidth={2} />
                        <span>{u.label}</span>
                        <span className="mu-sidebar-count">{u.count}</span>
                      </button>
                    ))}
                  </>
                )}
              </nav>
            </div>
          </aside>

          <div className="mu-student-content-col" ref={contentScrollRef}>
            <div className="mu-student-content-inner">
              {error && (
              <div className="mu-alert mu-alert-error" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <AlertCircle size={18} />
                  <span>{error}</span>
                </div>
                <button
                  type="button"
                  className="mu-btn mu-btn-secondary mu-btn-sm"
                  onClick={() => loadDashboard()}
                >
                  Retry
                </button>
              </div>
            )}

            {/* DEDICATED COURSE SYLLABUS PAGE (DYNAMIC DURATION YEARS + SEMESTER PICKER + MULTI-FILE DOWNLOADS) */}
        {isSyllabusPage && (
          <div
            key={`page-syllabus-${selectedSyllabusYear ?? 'years'}-${selectedSyllabusSem ?? 'sems'}`}
            className="mu-page-view"
          >
            <div className="mu-page-hero-strip mu-slim-head-card">
              <div className="mu-slim-head-top">
                <button
                  type="button"
                  className="mu-page-back-pill"
                  onClick={handleBackStep}
                  aria-label="Back"
                >
                  <ArrowLeft size={16} strokeWidth={2.3} />
                </button>
                <div className="mu-slim-head-title-wrap">
                  <h2>
                    {selectedSyllabusYear === null
                      ? 'Course Syllabus'
                      : selectedSyllabusYear === 'ALL'
                        ? 'All Years Syllabus'
                        : selectedSyllabusSem !== null
                          ? `Semester ${selectedSyllabusSem} Syllabus`
                          : `${getOrdinalYear(selectedSyllabusYear)} Syllabus`}
                  </h2>
                </div>
                <span className="mu-slim-head-term">
                  {selectedSyllabusSem !== null
                    ? `${getOrdinalYear(selectedSyllabusYear)} • Sem ${selectedSyllabusSem}`
                    : `${courseInfo?.program || 'Course'} • ${durationYears} Yr Program`}
                </span>
              </div>
              <div className="mu-slim-head-bottom">
                <span className="mu-slim-teacher-chip">
                  <FileSpreadsheet size={13} strokeWidth={2.1} />
                  <span>
                    {selectedSyllabusYear === null
                      ? `${allSyllabi.length} Syllabus ${allSyllabi.length === 1 ? 'File' : 'Files'} Uploaded`
                      : typeof selectedSyllabusYear === 'number' && selectedSyllabusSem === null
                        ? `Choose Semester (${syllabusSemesterCards.map((s) => `Sem ${s.sem}`).join(' / ')})`
                        : `${selectedYearSyllabi.length} ${selectedYearSyllabi.length === 1 ? 'File' : 'Files'} Available`}
                  </span>
                </span>
              </div>
            </div>

            {selectedSyllabusYear === null ? (
              <div className="mu-semester-pick-grid">
                {syllabusYearCards.map((sy) => (
                  <button
                    key={sy.yearKey}
                    type="button"
                    className="mu-subject-dir-card mu-semester-pick-card"
                    onClick={() => handleSelectSyllabusYear(sy.yearKey)}
                  >
                    <div className="mu-subject-dir-head">
                      <span className="mu-subject-dot">
                        <FileSpreadsheet size={17} strokeWidth={2} />
                      </span>
                      <div className="mu-subject-dir-title-wrap">
                        <h4 className="mu-subject-name">{sy.label}</h4>
                      </div>
                      {sy.isCurrent && (
                        <span className="mu-current-pill-tag">Current</span>
                      )}
                    </div>
                    <div className="mu-subject-dir-body">
                      <div className="mu-subject-dir-foot">
                        <div className="mu-subject-dir-teacher">
                          <span className="mu-teacher-badge-icon">
                            <BookMarked size={14} strokeWidth={2.1} />
                          </span>
                          <span>
                            {sy.count} Syllabus {sy.count === 1 ? 'File' : 'Files'}
                          </span>
                        </div>
                        <span className="mu-subject-dir-cta">
                          <span>Open</span>
                          <ChevronRight size={15} strokeWidth={2.2} />
                        </span>
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            ) : typeof selectedSyllabusYear === 'number' && selectedSyllabusSem === null ? (
              <div className="mu-semester-pick-grid">
                {syllabusSemesterCards.map((sc) => (
                  <button
                    key={sc.sem}
                    type="button"
                    className="mu-subject-dir-card mu-semester-pick-card"
                    onClick={() => handleSelectSyllabusSem(sc.sem)}
                  >
                    <div className="mu-subject-dir-head">
                      <span className="mu-subject-dot">
                        <CalendarDays size={17} strokeWidth={2} />
                      </span>
                      <div className="mu-subject-dir-title-wrap">
                        <h4 className="mu-subject-name">{sc.label}</h4>
                      </div>
                      {sc.isCurrent && (
                        <span className="mu-current-pill-tag">Current</span>
                      )}
                    </div>
                    <div className="mu-subject-dir-body">
                      <div className="mu-subject-dir-foot">
                        <div className="mu-subject-dir-teacher">
                          <span className="mu-teacher-badge-icon">
                            <FileSpreadsheet size={14} strokeWidth={2.1} />
                          </span>
                          <span>
                            {sc.count} Syllabus {sc.count === 1 ? 'File' : 'Files'}
                          </span>
                        </div>
                        <span className="mu-subject-dir-cta">
                          <span>Open</span>
                          <ChevronRight size={15} strokeWidth={2.2} />
                        </span>
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            ) : selectedYearSyllabi.length === 0 ? (
              <div className="mu-empty-state">
                <FileSpreadsheet size={26} strokeWidth={1.8} />
                <h4>
                  No syllabus uploaded yet for{' '}
                  {selectedSyllabusSem !== null
                    ? `Semester ${selectedSyllabusSem}`
                    : 'this year'}
                </h4>
                <p>
                  When faculty or your HOD uploads the syllabus for{' '}
                  {selectedSyllabusSem !== null
                    ? `${getOrdinalYear(selectedSyllabusYear)} • Semester ${selectedSyllabusSem}`
                    : selectedSyllabusYear === 'ALL'
                      ? 'All Years'
                      : getOrdinalYear(selectedSyllabusYear)}
                  , it will appear here in real time.
                </p>
              </div>
            ) : (
              <div className="mu-unit-cards-grid">
                {selectedYearSyllabi.map((syl) => {
                  const extBadge = getFileExtensionBadge(syl.resource_url);
                  return (
                    <article key={syl.id} className="mu-unit-full-card mu-syllabus-student-card">
                      <div className="mu-unit-full-head">
                        <div className="mu-unit-full-top-row">
                          <span className="mu-unit-full-pill">
                            <FileSpreadsheet size={14} strokeWidth={2.1} />
                            <span className="mu-unit-full-code">{extBadge}</span>
                            <span>Syllabus</span>
                          </span>
                          <div className="mu-unit-full-badges">
                            <span className="mu-unit-total-tag">
                              {syl.semester || 'ALL'}
                            </span>
                          </div>
                        </div>

                        <h4 className="mu-unit-full-title">{syl.title}</h4>
                        <div className="mu-unit-full-subject-sub">
                          <span
                            className={`mu-note-sub-avatar is-on-dark ${
                              syl.uploaded_by_avatar_url ? 'has-avatar' : ''
                            }`}
                          >
                            <StaffAvatar
                              src={syl.uploaded_by_avatar_url}
                              name={syl.uploaded_by_name || 'Department'}
                              fallbackIcon={BookOpen}
                              iconSize={12}
                              iconStrokeWidth={2}
                            />
                          </span>
                          <span>
                            {syl.course_filter} • {syl.department_code}
                          </span>
                        </div>
                      </div>

                      <div className="mu-unit-full-body">
                        {syl.summary && (
                          <p className="mu-unit-full-summary">{syl.summary}</p>
                        )}
                        <div className="mu-unit-full-foot mu-syllabus-card-foot">
                          <div className="mu-subject-dir-teacher">
                            <span
                              className={`mu-teacher-badge-icon ${
                                syl.uploaded_by_avatar_url ? 'has-avatar' : ''
                              }`}
                            >
                              <StaffAvatar
                                src={syl.uploaded_by_avatar_url}
                                name={syl.uploaded_by_name || 'Department'}
                                fallbackIcon={UserCheck}
                                iconSize={14}
                                iconStrokeWidth={2.1}
                              />
                            </span>
                            <span>{syl.uploaded_by_name || 'Department'}</span>
                          </div>
                          <div className="mu-card-action-pair">
                            <button
                              type="button"
                              className="mu-btn mu-btn-primary mu-btn-sm"
                              onClick={() => setSelectedNote(syl)}
                            >
                              <Eye size={13} />
                              <span>View</span>
                            </button>
                            {syl.resource_url && (
                              <button
                                type="button"
                                className="mu-btn mu-btn-secondary mu-btn-sm"
                                onClick={() =>
                                  downloadFileDirect(
                                    syl.resource_url,
                                    syl.title || 'syllabus'
                                  ).catch(() => {})
                                }
                              >
                                <Download size={13} />
                                <span>Download</span>
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        )}

            {/* DEDICATED FULL-SCREEN SEARCH PAGE */}
        {isSearchPage && (
          <div key="page-search" className="mu-page-view mu-search-page">
            <div className="mu-search-page-bar mu-mobile-only">
              <button
                type="button"
                className="mu-crumb-back-btn"
                onClick={handleBackStep}
                aria-label="Close search"
              >
                <ArrowLeft size={16} strokeWidth={2.3} />
              </button>
              <div className="mu-search-page-input-wrap">
                <Search size={17} strokeWidth={2.1} className="mu-search-page-icon" />
                <input
                  ref={searchInputRef}
                  type="search"
                  className="mu-search-page-input"
                  placeholder="Search any subject, note, unit, or teacher..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
                {searchQuery && (
                  <button
                    type="button"
                    className="mu-search-clear-btn"
                    aria-label="Clear search"
                    onClick={() => {
                      setSearchQuery('');
                      searchInputRef.current?.focus();
                    }}
                  >
                    <X size={15} strokeWidth={2.2} />
                  </button>
                )}
              </div>
            </div>

            {searchQuery.trim() && globalSearchResult.isFuzzyFallback && (
              <div className="mu-search-hint-tag">
                Showing closest related subjects and notes for "{searchQuery.trim()}"
              </div>
            )}

            {globalSearchResult.subjects.length === 0 &&
            globalSearchResult.notes.length === 0 ? (
              <div className="mu-empty-state">
                <BookOpen size={26} strokeWidth={1.8} />
                <h4>No notes available yet</h4>
                <p>No published subjects or notes were found in your course.</p>
              </div>
            ) : (
              <div className="mu-search-results-stack">
                {globalSearchResult.subjects.length > 0 && (
                  <section className="mu-page-section">
                    <div className="mu-term-section-head">
                      <span className="mu-term-section-title is-current">
                        {searchQuery.trim() ? 'Matching Subjects' : 'All Course Subjects'}
                      </span>
                      <span className="mu-term-section-line" />
                      <span className="mu-term-section-badge">
                        {globalSearchResult.subjects.length}{' '}
                        {globalSearchResult.subjects.length === 1 ? 'Subject' : 'Subjects'}
                      </span>
                    </div>

                    <div className="mu-subject-dir-grid">
                      {globalSearchResult.subjects.map((sub) =>
                        renderSubjectCard(sub, () =>
                          handleSelectSubject(
                            sub.subjectName,
                            sub.targetYear || currentYear,
                            sub.targetSem || currentSem
                          )
                        )
                      )}
                    </div>
                  </section>
                )}

                {globalSearchResult.notes.length > 0 && (
                  <section className="mu-page-section">
                    <div className="mu-term-section-head">
                      <span className="mu-term-section-title">
                        {searchQuery.trim() ? 'Related Notes' : 'Recent Notes'}
                      </span>
                      <span className="mu-term-section-line" />
                      <span className="mu-term-section-badge">
                        {globalSearchResult.notes.length}{' '}
                        {globalSearchResult.notes.length === 1 ? 'Note' : 'Notes'}
                      </span>
                    </div>

                    <div className="mu-unit-cards-grid">
                      {globalSearchResult.notes.map((note, idx) =>
                        renderFullUnitCard(note, idx, true)
                      )}
                    </div>
                  </section>
                )}
              </div>
            )}
          </div>
        )}

        {/* PAGE 1: RECENT / HOME PAGE */}
        {isHomePage && (
          <div key="page-home" className="mu-page-view">
            <NoticeBanner notices={mergedActiveNotices} />

            {student && (
              <section className="mu-hero-banner">
                <div className="mu-flower-rain" aria-hidden="true">
                  {HERO_FLOWERS.map((fl) => (
                    <span
                      key={fl.id}
                      className="mu-flower-item"
                      style={{
                        left: fl.left,
                        animationDelay: fl.delay,
                        animationDuration: fl.duration,
                        '--mu-drift': fl.drift,
                      }}
                    >
                      <Flower2 size={fl.size} />
                    </span>
                  ))}
                </div>

                <div className="mu-hero-left">
                  <div className="mu-hero-eyebrow">Student Academic Profile</div>
                  <h2>{student.fullName}</h2>
                  <div className="mu-hero-meta">
                    <span className="mu-hero-chip">
                      <User size={12} strokeWidth={2.2} />
                      {student.murId}
                    </span>
                    {student.rollNo && (
                      <span className="mu-hero-chip">Roll: {student.rollNo}</span>
                    )}
                    {student.courseBranchSemYear && (
                      <span className="mu-hero-chip">
                        <GraduationCap size={13} strokeWidth={2.1} />
                        {student.courseBranchSemYear}
                      </span>
                    )}
                  </div>
                </div>

                <div className="mu-hero-dept-card">
                  <div className="mu-hero-dept-program">
                    {courseInfo?.program || 'Program'} •{' '}
                    {courseInfo?.year || courseInfo?.semester || 'Current Term'}
                  </div>
                  {department?.facultyName && (
                    <div className="mu-hero-dept-faculty">
                      {department.facultyName}
                    </div>
                  )}
                  <div className="mu-hero-dept-name">
                    {department?.name || student.departmentCode}
                  </div>
                </div>
              </section>
            )}

            <div className="mu-page-section">
              <div className="mu-term-section-head">
                <span className="mu-term-section-title is-current">
                  {getOrdinalYear(homeSemInfo.year)} • Semester {homeSemInfo.sem} • Recent
                </span>
                <span className="mu-term-section-line" />
                <span className="mu-term-section-badge">
                  {homeSubjectList.length}{' '}
                  {homeSubjectList.length === 1 ? 'Subject' : 'Subjects'}
                </span>
              </div>

              {homeSubjectList.length === 0 ? (
                <div className="mu-empty-state">
                  <BookOpen size={26} strokeWidth={1.8} />
                  <h4>No recent subjects yet</h4>
                  <p>Choose your Year below to browse all semesters and subjects.</p>
                </div>
              ) : (
                <div className="mu-subject-dir-grid">
                  {homeSubjectList.map((sub) =>
                    renderSubjectCard(sub, () =>
                      handleSelectSubject(
                        sub.subjectName,
                        homeSemInfo.year,
                        homeSemInfo.sem
                      )
                    )
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* PAGE 2: INDEPENDENT YEAR PAGE */}
        {isYearPage && (
          <div key={`page-year-${selectedYear}`} className="mu-page-view">
            <div className="mu-page-hero-strip mu-slim-head-card">
              <div className="mu-slim-head-top">
                <button
                  type="button"
                  className="mu-page-back-pill"
                  onClick={handleBackStep}
                  aria-label="Back to Recent"
                >
                  <ArrowLeft size={16} strokeWidth={2.3} />
                </button>
                <div className="mu-slim-head-title-wrap">
                  <h2>{getOrdinalYear(selectedYear)}</h2>
                </div>
                <span className="mu-slim-head-term">
                  {courseInfo?.program || 'Course'}
                </span>
              </div>
            </div>

            <div className="mu-semester-pick-grid">
              {yearSemesterCards.map((sc) => (
                <button
                  key={sc.sem}
                  type="button"
                  className="mu-subject-dir-card mu-semester-pick-card"
                  onClick={() => handleSelectSem(sc.sem)}
                >
                  <div className="mu-subject-dir-head">
                    <span className="mu-subject-dot">
                      <CalendarDays size={17} strokeWidth={2} />
                    </span>
                    <div className="mu-subject-dir-title-wrap">
                      <h4 className="mu-subject-name">{sc.label}</h4>
                    </div>
                    {sc.isCurrent && (
                      <span className="mu-current-pill-tag">Recent</span>
                    )}
                  </div>
                  <div className="mu-subject-dir-body">
                    <div className="mu-subject-dir-foot">
                      <div className="mu-subject-dir-teacher">
                        <span className="mu-teacher-badge-icon">
                          <BookOpen size={14} strokeWidth={2.1} />
                        </span>
                        <span>
                          {sc.subjectCount}{' '}
                          {sc.subjectCount === 1 ? 'Subject' : 'Subjects'} •{' '}
                          {sc.noteCount} {sc.noteCount === 1 ? 'Note' : 'Notes'}
                        </span>
                      </div>
                      <span className="mu-subject-dir-cta">
                        <span>Open</span>
                        <ChevronRight size={15} strokeWidth={2.2} />
                      </span>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* PAGE 3: INDEPENDENT SEMESTER SUBJECTS PAGE */}
        {isSemesterPage && (
          <div key={`page-sem-${selectedSem}`} className="mu-page-view">
            <div className="mu-page-hero-strip mu-slim-head-card">
              <div className="mu-slim-head-top">
                <button
                  type="button"
                  className="mu-page-back-pill"
                  onClick={handleBackStep}
                  aria-label="Back to Year"
                >
                  <ArrowLeft size={16} strokeWidth={2.3} />
                </button>
                <div className="mu-slim-head-title-wrap">
                  <h2>Semester {selectedSem}</h2>
                </div>
                <span className="mu-slim-head-term">
                  {getOrdinalYear(selectedYear)} • Sem {selectedSem}
                </span>
              </div>
              <div className="mu-slim-head-bottom">
                <span className="mu-slim-teacher-chip">
                  <BookOpen size={13} strokeWidth={2.1} />
                  <span>
                    {semesterSubjectList.length}{' '}
                    {semesterSubjectList.length === 1 ? 'Subject' : 'Subjects'}
                  </span>
                </span>
              </div>
            </div>

            {semesterSubjectList.length === 0 ? (
              <div className="mu-empty-state">
                <BookOpen size={26} strokeWidth={1.8} />
                <h4>No subjects found for Semester {selectedSem}</h4>
                <p>
                  No published subjects or notes are available in Semester{' '}
                  {selectedSem} yet.
                </p>
              </div>
            ) : (
              <div className="mu-subject-dir-grid">
                {semesterSubjectList.map((sub) =>
                  renderSubjectCard(sub, () => handleSelectSubject(sub.subjectName))
                )}
              </div>
            )}
          </div>
        )}

        {/* PAGE 4: INDEPENDENT SUBJECT UNITS PAGE */}
        {isSubjectUnitsPage && (
          <div key={`page-sub-${selectedSubject}`} className="mu-page-view">
            <div className="mu-page-hero-strip mu-slim-head-card">
              <div className="mu-slim-head-top">
                <button
                  type="button"
                  className="mu-page-back-pill"
                  onClick={handleBackStep}
                  aria-label="Back to Subjects"
                >
                  <ArrowLeft size={16} strokeWidth={2.3} />
                </button>
                <div className="mu-slim-head-title-wrap mu-slim-head-title-row">
                  <span
                    className={`mu-slim-head-subject-avatar ${
                      selectedSubjectPrimaryAvatar ? 'has-avatar' : ''
                    }`}
                  >
                    <StaffAvatar
                      src={selectedSubjectPrimaryAvatar}
                      name={selectedSubjectTeachers[0] || selectedSubject}
                      fallbackIcon={BookOpen}
                      iconSize={16}
                      iconStrokeWidth={2.1}
                    />
                  </span>
                  <h2>{selectedSubject}</h2>
                </div>
                <span className="mu-slim-head-term">
                  {getOrdinalYear(selectedYear)} • Sem {selectedSem}
                </span>
              </div>

              <div className="mu-slim-head-bottom">
                <span className="mu-slim-teacher-chip">
                  <span className={`mu-slim-teacher-avatar ${selectedSubjectPrimaryAvatar ? 'has-avatar' : ''}`}>
                    <StaffAvatar
                      src={selectedSubjectPrimaryAvatar}
                      name={selectedSubjectTeachers[0] || 'Faculty'}
                      fallbackIcon={UserCheck}
                      iconSize={13}
                      iconStrokeWidth={2.1}
                    />
                  </span>
                  <span>
                    {selectedSubjectTeachers.length > 0
                      ? selectedSubjectTeachers.join(', ')
                      : 'Department Faculty'}
                  </span>
                </span>

                <span className="mu-unit-total-tag">
                  {selectedSubjectVisibleNotes.length}{' '}
                  {selectedSubjectVisibleNotes.length === 1 ? 'Note' : 'Notes'}
                </span>
              </div>
            </div>

            {selectedSubjectVisibleNotes.length === 0 ? (
              <div className="mu-empty-state">
                <BookOpen size={26} strokeWidth={1.8} />
                <h4>No notes uploaded yet</h4>
                <p>No notes match your selection inside {selectedSubject}.</p>
              </div>
            ) : (
              <div className="mu-unit-cards-grid">
                {selectedSubjectVisibleNotes.map((note, idx) =>
                  renderFullUnitCard(note, idx)
                )}
              </div>
            )}
          </div>
        )}
            </div>
          </div>
        </div>
        )}
      </main>

      {/* Morphing Bottom Floating Pill Dock (Mobile Only — Hidden in Full-Screen Chat) */}
      {!isNotificationsPage && (
      <div className="mu-float-dock-wrap mu-mobile-only">
        <nav
          key={dockLevelKey}
          className="mu-float-dock"
          aria-label="Student Floating Navigation"
        >
          {(!isHomePage || isSearchPage || isNotificationsPage || isSyllabusPage) && (
            <button
              type="button"
              className="mu-float-btn mu-float-back-btn"
              onClick={handleBackStep}
              aria-label="Go back one step"
              title="Back"
            >
              <ArrowLeft size={15} strokeWidth={2.3} />
            </button>
          )}

          <button
            type="button"
            className={`mu-float-btn mu-float-home-btn ${isHomePage ? 'active' : ''}`}
            onClick={handleGoRecent}
          >
            <Clock size={14} strokeWidth={2.2} />
            <span>Recent</span>
          </button>

          {(isHomePage || isSyllabusPage || isNotificationsPage) && (
            <button
              type="button"
              className={`mu-float-btn ${isSyllabusPage && selectedSyllabusYear === null ? 'active' : ''}`}
              onClick={handleOpenSyllabusPage}
            >
              <FileSpreadsheet size={14} strokeWidth={2.2} />
              <span>Syllabus</span>
            </button>
          )}

          {isSyllabusPage &&
            selectedSyllabusYear === null &&
            syllabusYearCards.map((sy) => (
              <button
                key={sy.yearKey}
                type="button"
                className={`mu-float-btn ${
                  selectedSyllabusYear === sy.yearKey ? 'active' : ''
                } ${sy.isCurrent && selectedSyllabusYear !== sy.yearKey ? 'is-suggested' : ''}`}
                onClick={() => handleSelectSyllabusYear(sy.yearKey)}
              >
                {sy.yearKey === 'ALL' ? 'All Years' : sy.label}
              </button>
            ))}

          {isSyllabusPage &&
            typeof selectedSyllabusYear === 'number' &&
            syllabusSemesterCards.map((sc) => (
              <button
                key={sc.sem}
                type="button"
                className={`mu-float-btn ${
                  selectedSyllabusSem === sc.sem ? 'active' : ''
                } ${sc.isCurrent && selectedSyllabusSem !== sc.sem ? 'is-suggested' : ''}`}
                onClick={() => handleSelectSyllabusSem(sc.sem)}
              >
                {sc.label}
              </button>
            ))}

          {isHomePage &&
            yearButtons.map((yb) => (
              <button
                key={yb.year}
                type="button"
                className={`mu-float-btn ${
                  yb.year === currentYear ? 'is-suggested' : ''
                }`}
                onClick={() => handleSelectYear(yb.year)}
              >
                {yb.label}
              </button>
            ))}

          {!isSearchPage &&
            selectedYear &&
            !isSubjectUnitsPage &&
            yearSemesterCards.map((sb) => (
              <button
                key={sb.sem}
                type="button"
                className={`mu-float-btn ${
                  selectedSem === sb.sem ? 'active' : ''
                }`}
                onClick={() => handleSelectSem(sb.sem)}
              >
                {sb.label}
              </button>
            ))}

          {isSubjectUnitsPage && (
            <>
              <button
                type="button"
                className={`mu-float-btn ${
                  selectedUnit === 'ALL' ? 'active' : ''
                }`}
                onClick={() => setSelectedUnit('ALL')}
              >
                All Units
              </button>
              {unitButtons.map((u) => (
                <button
                  key={u.key}
                  type="button"
                  className={`mu-float-btn ${
                    selectedUnit === u.key ? 'active' : ''
                  }`}
                  onClick={() => setSelectedUnit(u.key)}
                >
                  {u.label}
                </button>
              ))}
            </>
          )}
        </nav>
      </div>
      )}

      <NoteViewerModal
        note={selectedNote}
        onClose={() => setSelectedNote(null)}
      />
    </div>
  );
}
