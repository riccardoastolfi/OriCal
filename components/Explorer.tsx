"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import type { Race } from "@/lib/types";
import {
  DISCIPLINES,
  LEVELS,
  MONTHS,
  ORGANI,
  dateParts,
  daysFromToday,
  formatFeedUpdate,
  normalizeText,
  raceLevelLabel,
  relativeLabel,
  weekendDates,
  yearList,
} from "@/lib/format";
import {
  getNotifyPermission,
  requestNotifyPermission,
  showAppNotification,
  type NotifyPermission,
} from "@/lib/notify";
import { TILE_CACHE_NAME, prefetchTilesForRaces } from "@/lib/offline";
import { parseBackup, type BackupImportMode } from "@/lib/backup";
import RaceDetail from "./RaceDetail";
import RacesTable from "./RacesTable";
import MyRaces from "./MyRaces";
import ResultsSearch from "./ResultsSearch";
import WeekendView from "./WeekendView";
import HomeView from "./HomeView";
import ProfileView from "./ProfileView";
import ClubsView from "./ClubsView";
import WelcomeModal from "./WelcomeModal";
import ProfileSetup from "./ProfileSetup";
import InfoSheet, { type StartTab } from "./InfoSheet";
import {
  athleteKey,
  getFeed,
  norm,
  sameAthlete,
  type AthleteIdentity,
  type FeedItem,
} from "@/lib/athlete";
import type { Activity } from "@/lib/gpx";
import {
  isNationalRace,
  loadProfilePrefs,
  matchesProfile,
  profileSummary,
  provinceCenter,
  type ProfilePrefs,
} from "@/lib/profile";

const MapView = dynamic(() => import("./MapView"), {
  ssr: false,
  loading: () => (
    <div className="map-wrap">
      <div className="map-loading">CARICAMENTO MAPPA...</div>
    </div>
  ),
});

type Props = {
  races: Race[];
  today: string;
  updatedAt?: string | null;
};

type When = "all" | "future" | "past";
type View = "map" | "table" | "weekend";
type Tab = "home" | "map" | "races" | "club" | "profile";
type SortMode = "smart" | "desc" | "asc";
type SchoolMode = "tutte" | "escludi" | "solo";

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: string }>;
};

type FavoriteSnapshot = { name: string; date: string; place: string };

const PAGE_SIZE = 60;
const ALL_DISCIPLINES = DISCIPLINES.map((d) => d.code);
const ALL_LEVELS = LEVELS.map((l) => l.code);
const FAV_KEY = "orical-favorites-v1";
const SNAP_KEY = "orical-fav-snapshots-v1";
const NOTIFIED_KEY = "orical-notified-v1";
const ATHLETE_KEY = "orical-athlete-v1";
const FOLLOW_KEY = "orical-following-v1";
const FOLLOW_CLUBS_KEY = "orical-following-clubs-v1";
const GOALS_KEY = "orical-goals-v1";
const ACTIVITIES_KEY = "orical-activities-v1";
const FEED_SEEN_KEY = "orical-feed-seen-v1";
const SETTINGS_KEY = "orical-settings-v1";
const WELCOME_KEY = "orical-welcome-v1";

function maxDate(a: string, b: string) {
  return a >= b ? a : b;
}

function localToday() {
  const d = new Date();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    /* fall through to the old copy method */
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

function mergeIdentities(current: AthleteIdentity[], incoming: AthleteIdentity[]): AthleteIdentity[] {
  const seen = new Set(current.map((a) => athleteKey(a.name, a.club)));
  const out = [...current];
  for (const a of incoming) {
    const key = athleteKey(a.name, a.club);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(a);
  }
  return out;
}

function mergeStrings(current: string[], incoming: string[], key: (s: string) => string = (s) => s): string[] {
  const seen = new Set(current.map(key));
  const out = [...current];
  for (const value of incoming) {
    const k = key(value);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(value);
  }
  return out;
}

function mergeActivities(current: Activity[], incoming: Activity[]): Activity[] {
  const seen = new Set(current.map((a) => a.id));
  const out = [...current];
  for (const a of incoming) {
    if (seen.has(a.id)) continue;
    seen.add(a.id);
    out.push(a);
  }
  return out;
}

export default function Explorer({ races, today: serverToday, updatedAt }: Props) {
  const [today, setToday] = useState(serverToday);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [focusNonce, setFocusNonce] = useState(0);
  const [view, setView] = useState<View>("map");
  const [tab, setTab] = useState<Tab>("home");
  const [prevTab, setPrevTab] = useState<Tab>("home");

  // Athlete profile ("me"), viewed profiles, followed athletes and clubs.
  const [myAthlete, setMyAthlete] = useState<AthleteIdentity | null>(null);
  const [viewedAthlete, setViewedAthlete] = useState<AthleteIdentity | null>(null);
  const [pickingIdentity, setPickingIdentity] = useState(false);
  const [following, setFollowing] = useState<AthleteIdentity[]>([]);
  const [followingClubs, setFollowingClubs] = useState<string[]>([]);
  const [clubQuery, setClubQuery] = useState("");
  const [feed, setFeed] = useState<FeedItem[] | null>(null);
  const [feedLoading, setFeedLoading] = useState(false);

  // Goal races, imported GPX activities and the track shown on the map.
  const [goals, setGoals] = useState<string[]>([]);
  const [activities, setActivities] = useState<Activity[]>([]);
  const [activeTrackId, setActiveTrackId] = useState<string | null>(null);

  // Local settings, welcome popup and info sheet.
  const [startTabSetting, setStartTabSetting] = useState<StartTab>("home");
  const [welcomeOpen, setWelcomeOpen] = useState(false);
  const [profileSetupOpen, setProfileSetupOpen] = useState(false);
  const [profilePrefs, setProfilePrefs] = useState<ProfilePrefs | null>(null);
  const [infoOpen, setInfoOpen] = useState(false);

  // Drawers
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [listOpen, setListOpen] = useState(false);
  const [myRacesOpen, setMyRacesOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);

  // FISO filters
  const [query, setQuery] = useState("");
  const [when, setWhen] = useState<When>("future");
  const [disciplines, setDisciplines] = useState<string[]>(ALL_DISCIPLINES);
  const [levels, setLevels] = useState<string[]>(ALL_LEVELS);
  const [year, setYear] = useState("all");
  const [month, setMonth] = useState("all");
  const [organo, setOrgano] = useState("all");
  const [school, setSchool] = useState<SchoolMode>("tutte");
  const [onlyResults, setOnlyResults] = useState(false);
  const [sort, setSort] = useState<SortMode>("smart");
  const [visible, setVisible] = useState(PAGE_SIZE);

  // Saved races + notifications
  const [favorites, setFavorites] = useState<string[]>([]);
  const [notifyPerm, setNotifyPerm] = useState<NotifyPermission>("unsupported");
  const [hydrated, setHydrated] = useState(false);
  const favKeyRef = useRef("");
  const prefetchedResultsRef = useRef<Set<string>>(new Set());
  const [onlineNonce, setOnlineNonce] = useState(0);

  // PWA + refresh
  const [refreshing, setRefreshing] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [canInstall, setCanInstall] = useState(false);

  useEffect(() => {
    if (!hydrated || welcomeOpen) return;
    if (!profilePrefs) setProfileSetupOpen(true);
  }, [hydrated, welcomeOpen, profilePrefs]);
  const [installHelp, setInstallHelp] = useState(false);
  const installPromptRef = useRef<InstallPromptEvent | null>(null);
  const toastTimer = useRef<number | null>(null);

  const showToast = useCallback((msg: string, ms = 3200) => {
    setToast(msg);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), ms);
  }, []);

  // The page is prerendered at build time: use the browser date after mount,
  // read filters/view from a shared link and load saved races.
  useEffect(() => {
    setToday(localToday());
    let savedStart: StartTab = "home";
    try {
      const rawSet = localStorage.getItem(SETTINGS_KEY);
      if (rawSet) {
        const st = JSON.parse(rawSet) as { startTab?: string };
        if (st.startTab === "home" || st.startTab === "map" || st.startTab === "races") {
          savedStart = st.startTab;
          setStartTabSetting(st.startTab);
        }
      }
    } catch {
      /* ignore bad settings */
    }
    try {
      const params = new URLSearchParams(window.location.search);
      const pWhen = params.get("when");
      if (pWhen === "all" || pWhen === "past" || pWhen === "future") setWhen(pWhen);
      const pQ = params.get("q");
      if (pQ) setQuery(pQ);
      const pDisc = params.get("disc");
      if (pDisc != null) setDisciplines(pDisc.split(",").filter((d) => ALL_DISCIPLINES.includes(d)));
      const pLvl = params.get("lvl");
      if (pLvl != null) setLevels(pLvl.split(",").filter((l) => ALL_LEVELS.includes(l)));
      const pYear = params.get("year");
      if (pYear && /^\d{4}$/.test(pYear)) setYear(pYear);
      const pMonth = params.get("month");
      if (pMonth && /^(0[1-9]|1[0-2])$/.test(pMonth)) setMonth(pMonth);
      const pOrgano = params.get("organo");
      if (pOrgano && ORGANI.some((o) => o.code === pOrgano)) setOrgano(pOrgano);
      const pSchool = params.get("school");
      if (pSchool === "tutte" || pSchool === "escludi" || pSchool === "solo") setSchool(pSchool);
      if (params.get("res") === "1") setOnlyResults(true);
      const pSort = params.get("sort");
      if (pSort === "smart" || pSort === "desc" || pSort === "asc") setSort(pSort);
      const pView = params.get("view");
      if (pView === "map" || pView === "table" || pView === "weekend") setView(pView);

      // Tabs: new links use tab=..., old shared links only had view=table|weekend|map.
      const pTab = params.get("tab");
      const isTab = (t: string | null): t is Tab =>
        t === "home" || t === "map" || t === "races" || t === "club" || t === "profile";
      const pSocieta = params.get("societa");
      if (pSocieta) setClubQuery(pSocieta);
      const pAtleta = params.get("atleta");
      const pClub = params.get("club");
      if (pAtleta) setViewedAthlete({ name: pAtleta, club: pClub || "" });
      if (isTab(pTab)) {
        setTab(pTab);
        if (pTab === "map") setView("map");
        else if (pTab === "races") setView(pView === "weekend" ? "weekend" : "table");
      } else if (pView === "table" || pView === "weekend") {
        setTab("races");
      } else if (pView === "map") {
        setTab("map");
      } else if (pAtleta) {
        setTab("profile");
      } else if (pSocieta) {
        setTab("club");
      } else if (savedStart === "map") {
        setTab("map");
        setView("map");
      } else if (savedStart === "races") {
        setTab("races");
        setView("table");
      }
      const pGara = params.get("gara");
      if (pGara) setSelectedId(pGara);
    } catch {
      /* ignore malformed URLs */
    }
    try {
      const raw = localStorage.getItem(FAV_KEY);
      const list = raw ? (JSON.parse(raw) as unknown) : [];
      if (Array.isArray(list)) setFavorites(list.filter((x): x is string => typeof x === "string"));
    } catch {
      /* ignore storage errors */
    }
    try {
      const raw = localStorage.getItem(ATHLETE_KEY);
      if (raw) {
        const a = JSON.parse(raw) as unknown;
        if (a && typeof a === "object" && typeof (a as AthleteIdentity).name === "string") {
          setMyAthlete({
            name: (a as AthleteIdentity).name,
            club: typeof (a as AthleteIdentity).club === "string" ? (a as AthleteIdentity).club : "",
          });
        }
      }
    } catch {
      /* ignore storage errors */
    }
    try {
      const raw = localStorage.getItem(FOLLOW_KEY);
      const list = raw ? (JSON.parse(raw) as unknown) : [];
      if (Array.isArray(list)) {
        setFollowing(
          list.filter(
            (x): x is AthleteIdentity =>
              Boolean(x) && typeof x === "object" && typeof (x as AthleteIdentity).name === "string",
          ),
        );
      }
    } catch {
      /* ignore storage errors */
    }
    try {
      const raw = localStorage.getItem(FOLLOW_CLUBS_KEY);
      const list = raw ? (JSON.parse(raw) as unknown) : [];
      if (Array.isArray(list)) setFollowingClubs(list.filter((x): x is string => typeof x === "string"));
    } catch {
      /* ignore storage errors */
    }
    try {
      const raw = localStorage.getItem(GOALS_KEY);
      const list = raw ? (JSON.parse(raw) as unknown) : [];
      if (Array.isArray(list)) setGoals(list.filter((x): x is string => typeof x === "string"));
    } catch {
      /* ignore storage errors */
    }
    try {
      const raw = localStorage.getItem(ACTIVITIES_KEY);
      const list = raw ? (JSON.parse(raw) as unknown) : [];
      if (Array.isArray(list)) {
        setActivities(
          list.filter(
            (a): a is Activity =>
              Boolean(a) &&
              typeof a === "object" &&
              typeof (a as Activity).id === "string" &&
              Array.isArray((a as Activity).points),
          ),
        );
      }
    } catch {
      /* ignore storage errors */
    }
    setProfilePrefs(loadProfilePrefs());
    setNotifyPerm(getNotifyPermission());
    try {
      if (!localStorage.getItem(WELCOME_KEY)) setWelcomeOpen(true);
    } catch {
      /* ignore storage errors */
    }
    setHydrated(true);
  }, []);

  // Keep the URL in sync with tab, filters, sort and view, so the link can be shared.
  const buildQuery = useCallback(() => {
    const p = new URLSearchParams();
    if (tab !== "home") p.set("tab", tab);
    if (tab === "races" && view === "weekend") p.set("view", "weekend");
    if (tab === "profile" && viewedAthlete) {
      p.set("atleta", viewedAthlete.name);
      if (viewedAthlete.club) p.set("club", viewedAthlete.club);
    }
    if (tab === "club" && clubQuery.trim()) p.set("societa", clubQuery.trim());
    if (selectedId) p.set("gara", selectedId);
    if (query.trim()) p.set("q", query.trim());
    if (when !== "future") p.set("when", when);
    if (disciplines.length !== ALL_DISCIPLINES.length) p.set("disc", disciplines.join(","));
    if (levels.length !== ALL_LEVELS.length) p.set("lvl", levels.join(","));
    if (year !== "all") p.set("year", year);
    if (month !== "all") p.set("month", month);
    if (organo !== "all") p.set("organo", organo);
    if (school !== "tutte") p.set("school", school);
    if (onlyResults) p.set("res", "1");
    if (sort !== "smart") p.set("sort", sort);
    return p.toString();
  }, [tab, view, viewedAthlete, clubQuery, selectedId, query, when, disciplines, levels, year, month, organo, school, onlyResults, sort]);

  useEffect(() => {
    if (!hydrated) return;
    const qs = buildQuery();
    window.history.replaceState(null, "", window.location.pathname + (qs ? `?${qs}` : ""));
  }, [hydrated, buildQuery]);

  // Persist saved races on this device.
  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(FAV_KEY, JSON.stringify(favorites));
    } catch {
      /* storage may be unavailable */
    }
  }, [hydrated, favorites]);

  // Persist athlete profile, followed athletes and clubs on this device.
  useEffect(() => {
    if (!hydrated) return;
    try {
      if (myAthlete) localStorage.setItem(ATHLETE_KEY, JSON.stringify(myAthlete));
      else localStorage.removeItem(ATHLETE_KEY);
    } catch {
      /* storage may be unavailable */
    }
  }, [hydrated, myAthlete]);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(FOLLOW_KEY, JSON.stringify(following));
    } catch {
      /* ignore */
    }
  }, [hydrated, following]);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(FOLLOW_CLUBS_KEY, JSON.stringify(followingClubs));
    } catch {
      /* ignore */
    }
  }, [hydrated, followingClubs]);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(GOALS_KEY, JSON.stringify(goals));
    } catch {
      /* ignore */
    }
  }, [hydrated, goals]);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(ACTIVITIES_KEY, JSON.stringify(activities));
    } catch {
      /* storage may be full with very large tracks */
    }
  }, [hydrated, activities]);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify({ startTab: startTabSetting }));
    } catch {
      /* ignore */
    }
  }, [hydrated, startTabSetting]);

  // Register the service worker (installable app + offline shell).
  useEffect(() => {
    if (typeof window === "undefined") return;
    if ("serviceWorker" in navigator) {
      const secure = window.isSecureContext || window.location.hostname === "localhost";
      if (secure) {
        navigator.serviceWorker.register("/sw.js").catch(() => {});
      }
    }
  }, []);

  // Install button (Android/Chrome/Edge) + iOS hint.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    if (standalone) return;

    const ua = window.navigator.userAgent;
    const isIos = /iphone|ipad|ipod/i.test(ua);
    if (isIos) setCanInstall(true);

    const onBip = (e: Event) => {
      e.preventDefault();
      installPromptRef.current = e as InstallPromptEvent;
      setCanInstall(true);
    };
    const onInstalled = () => {
      installPromptRef.current = null;
      setCanInstall(false);
      showToast("APP INSTALLATA!");
    };
    window.addEventListener("beforeinstallprompt", onBip);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBip);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, [showToast]);

  // Open fullscreen automatically at the first interaction (browsers need a user gesture).
  // Installed apps already start fullscreen thanks to the manifest.
  useEffect(() => {
    if (typeof window === "undefined" || typeof document === "undefined") return;
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      window.matchMedia("(display-mode: fullscreen)").matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    const root = document.documentElement;
    if (standalone || typeof root.requestFullscreen !== "function") return;
    try {
      if (sessionStorage.getItem("orical-fs-tried")) return;
    } catch {
      /* ignore storage errors */
    }
    let done = false;
    const cleanup = () => {
      window.removeEventListener("pointerdown", attempt, true);
      window.removeEventListener("touchend", attempt, true);
      window.removeEventListener("keydown", attempt, true);
    };
    const attempt = () => {
      if (done) return;
      done = true;
      cleanup();
      try {
        sessionStorage.setItem("orical-fs-tried", "1");
      } catch {
        /* ignore storage errors */
      }
      if (document.fullscreenElement) return;
      try {
        const res = root.requestFullscreen({ navigationUI: "hide" });
        if (res && typeof res.catch === "function") res.catch(() => {});
      } catch {
        /* fullscreen not allowed */
      }
    };
    window.addEventListener("pointerdown", attempt, { capture: true, once: true });
    window.addEventListener("touchend", attempt, { capture: true, once: true });
    window.addEventListener("keydown", attempt, { capture: true, once: true });
    return cleanup;
  }, []);

  // Offline indicator.
  useEffect(() => {
    const onOffline = () => showToast("SEI OFFLINE: USO DATI E MAPPE SALVATE", 4200);
    const onOnline = () => {
      showToast("DI NUOVO ONLINE");
      setOnlineNonce((n) => n + 1);
    };
    window.addEventListener("offline", onOffline);
    window.addEventListener("online", onOnline);
    return () => {
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("online", onOnline);
    };
  }, [showToast]);

  const refreshApp = useCallback(
    async (reloadAfter: boolean) => {
      if (refreshing) return;
      setRefreshing(true);
      try {
        // Drop cached shell and ask the service worker to do the same.
        if (typeof navigator !== "undefined" && navigator.serviceWorker?.controller) {
          navigator.serviceWorker.controller.postMessage("CLEAR_CACHES");
        }
        if (typeof caches !== "undefined") {
          const keys = await caches.keys();
          // Keep the saved map tiles; clear page, search, rankings and results caches only.
          await Promise.all(keys.filter((k) => k !== TILE_CACHE_NAME).map((k) => caches.delete(k)));
        }
        const res = await fetch(`/?t=${Date.now()}`, { cache: "no-store" });
        if (!res.ok) throw new Error("http " + res.status);
        setToday(localToday());
        setRefreshing(false);
        if (reloadAfter) {
          const url = new URL(window.location.href);
          url.searchParams.set("u", String(Date.now()));
          window.location.replace(url.toString());
        } else {
          showToast("DATI AGGIORNATI");
        }
      } catch {
        setRefreshing(false);
        showToast("AGGIORNAMENTO NON RIUSCITO: RIPROVA", 4200);
      }
    },
    [refreshing, showToast],
  );

  // Auto update every day at 00:00 (local time).
  useEffect(() => {
    const now = new Date();
    const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 5);
    const timer = window.setTimeout(() => {
      refreshApp(true);
    }, nextMidnight.getTime() - now.getTime());

    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      const nowStr = localToday();
      if (nowStr !== today) {
        setToday(nowStr);
        refreshApp(false);
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [today, refreshApp]);

  const years = useMemo(() => yearList(races), [races]);

  // Notifications for saved races: changed date/place, day before, entries deadline.
  useEffect(() => {
    if (!hydrated) return;
    const favRaces = races.filter((r) => favorites.includes(r.id));

    let snaps: Record<string, FavoriteSnapshot> = {};
    try {
      snaps = JSON.parse(localStorage.getItem(SNAP_KEY) || "{}") as Record<string, FavoriteSnapshot>;
    } catch {
      snaps = {};
    }
    const changed: Race[] = [];
    for (const r of favRaces) {
      const prev = snaps[r.id];
      if (prev && (prev.date !== r.date || prev.name !== r.name || prev.place !== r.place)) changed.push(r);
    }
    const next: Record<string, FavoriteSnapshot> = {};
    for (const r of favRaces) next[r.id] = { name: r.name, date: r.date, place: r.place };
    try {
      localStorage.setItem(SNAP_KEY, JSON.stringify(next));
    } catch {
      /* ignore */
    }

    if (notifyPerm !== "granted") return;

    let notified: Record<string, string> = {};
    try {
      notified = JSON.parse(localStorage.getItem(NOTIFIED_KEY) || "{}") as Record<string, string>;
    } catch {
      notified = {};
    }
    let dirty = false;

    for (const r of changed) {
      const key = `changed-${r.id}-${r.date}`;
      if (notified[key]) continue;
      notified[key] = today;
      dirty = true;
      showAppNotification("Gara modificata", `${r.name}: nuova data ${dateParts(r.date).day}/${dateParts(r.date).month}`, key);
    }

    for (const r of favRaces) {
      if (r.date < today) continue;
      const label = dateParts(r.date);
      if (daysFromToday(r.date, today) === 1) {
        const key = `tomorrow-${r.id}-${r.date}`;
        if (!notified[key]) {
          notified[key] = today;
          dirty = true;
          showAppNotification("Domani: gara!", `${r.name} · ${label.day} ${label.month} · ${r.place || r.province || ""}`, key);
        }
      }
      if (r.entriesClose && (r.entriesStatus === "aperte" || !r.entriesStatus)) {
        const left = daysFromToday(r.entriesClose, today);
        if (left === 1 || left === 0) {
          const key = `entries-${r.id}-${r.entriesClose}-${left}`;
          if (!notified[key]) {
            notified[key] = today;
            dirty = true;
            showAppNotification(
              left === 0 ? "Ultimo giorno per iscriversi" : "Iscrizioni chiudono domani",
              r.name,
              key,
            );
          }
        }
      }
    }

    if (dirty) {
      const keys = Object.keys(notified);
      if (keys.length > 200) {
        for (const k of keys.slice(0, keys.length - 200)) delete notified[k];
      }
      try {
        localStorage.setItem(NOTIFIED_KEY, JSON.stringify(notified));
      } catch {
        /* ignore */
      }
    }
  }, [hydrated, favorites, races, today, notifyPerm]);

  // Notify when the followed athletes/clubs feed has a new top result (app open or refreshed).
  useEffect(() => {
    if (!hydrated || feedLoading || !feed || feed.length === 0) return;
    if (following.length === 0 && followingClubs.length === 0) return;
    const top = feed[0];
    const signature = `${top.raceId}|${top.name}|${top.cls}|${top.pos}|${top.time}`;
    let prev = "";
    try {
      prev = localStorage.getItem(FEED_SEEN_KEY) || "";
    } catch {
      prev = "";
    }
    if (prev && prev !== signature) {
      const key = `feed-${signature}`;
      let notified: Record<string, string> = {};
      try {
        notified = JSON.parse(localStorage.getItem(NOTIFIED_KEY) || "{}") as Record<string, string>;
      } catch {
        notified = {};
      }
      if (!notified[key]) {
        notified[key] = today;
        try {
          localStorage.setItem(NOTIFIED_KEY, JSON.stringify(notified));
        } catch {
          /* ignore */
        }
        if (notifyPerm === "granted") {
          showAppNotification("Nuovi risultati nel feed", `${top.name} · ${top.race.name}`, key);
        }
        showToast(`NUOVI RISULTATI: ${top.name}`);
      }
    }
    try {
      if (prev !== signature) localStorage.setItem(FEED_SEEN_KEY, signature);
    } catch {
      /* ignore */
    }
  }, [hydrated, feed, feedLoading, following.length, followingClubs.length, notifyPerm, today]);

  // Cache map tiles around saved future races for offline use.
  useEffect(() => {
    if (!hydrated || favorites.length === 0) return;
    const key = [...favorites].sort().join(",") + "|" + today;
    if (favKeyRef.current === key) return;
    favKeyRef.current = key;
    const upcoming = races
      .filter((r) => favorites.includes(r.id) && r.date >= today && r.lat != null && r.lng != null)
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(0, 8);
    if (upcoming.length > 0) void prefetchTilesForRaces(upcoming, 8);
  }, [hydrated, favorites, races, today]);

  // Download in advance the results of saved races that already have them, so they work offline.
  useEffect(() => {
    if (!hydrated || favorites.length === 0) return;
    if (typeof navigator !== "undefined" && navigator.onLine === false) return;
    const ids = races
      .filter((r) => favorites.includes(r.id) && r.hasResults && !prefetchedResultsRef.current.has(r.id))
      .map((r) => r.id);
    if (ids.length === 0) return;
    const queue = [...ids];
    let stopped = false;
    const worker = async () => {
      for (;;) {
        if (stopped) return;
        const id = queue.shift();
        if (!id) return;
        try {
          const res = await fetch(`/api/results/${id}`);
          if (res.ok) {
            await res.json();
            prefetchedResultsRef.current.add(id);
          }
        } catch {
          /* offline: try again when the connection is back */
        }
      }
    };
    void Promise.all([worker(), worker(), worker()]);
    return () => {
      stopped = true;
    };
  }, [hydrated, favorites, races, onlineNonce]);

  // "Profilo e obiettivi" preferences: always applied on top of the manual filters.
  const nearbyCenter = useMemo(
    () => (profilePrefs && profilePrefs.scope === "nearby" ? provinceCenter(races, profilePrefs.province) : null),
    [profilePrefs, races],
  );
  const profileMatch = useCallback(
    (r: Race) => (profilePrefs ? matchesProfile(r, profilePrefs, nearbyCenter) : true),
    [profilePrefs, nearbyCenter],
  );

  const searchIndex = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of races) {
      map.set(r.id, normalizeText(`${r.name} ${r.place} ${r.province} ${r.region} ${r.date}`));
    }
    return map;
  }, [races]);

  const matches = (r: Race, ignoreWhen = false) => {
    if (disciplines.length === 0 || !r.disciplines.some((d) => disciplines.includes(d))) return false;
    if (levels.length === 0 || !levels.includes(r.level)) return false;
    if (year !== "all" && !r.date.startsWith(year)) return false;
    if (month !== "all" && r.date.slice(5, 7) !== month) return false;
    if (organo !== "all" && r.organo !== organo) return false;
    if (school === "escludi" && r.school) return false;
    if (school === "solo" && !r.school) return false;
    if (!ignoreWhen) {
      if (when === "future" && r.date < today) return false;
      if (when === "past" && r.date >= today) return false;
    }
    if (onlyResults && !r.hasResults) return false;
    const q = normalizeText(query.trim());
    if (q && !(searchIndex.get(r.id) ?? "").includes(q)) return false;
    return true;
  };

  const filtered = useMemo(() => {
    const list = races.filter((r) => profileMatch(r) && matches(r));
    const byName = (a: Race, b: Race) => a.name.localeCompare(b.name, "it");
    if (sort === "asc") {
      list.sort((a, b) => a.date.localeCompare(b.date) || byName(a, b));
    } else if (sort === "desc") {
      list.sort((a, b) => b.date.localeCompare(a.date) || byName(a, b));
    } else {
      list.sort((a, b) => {
        const fa = a.date >= today;
        const fb = b.date >= today;
        if (fa !== fb) return fa ? -1 : 1;
        const byDate = fa ? a.date.localeCompare(b.date) : b.date.localeCompare(a.date);
        return byDate || byName(a, b);
      });
    }
    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [races, searchIndex, query, when, disciplines, levels, year, month, organo, school, onlyResults, sort, today, profileMatch]);

  const { saturday, sunday } = useMemo(() => weekendDates(today), [today]);

  const weekendRaces = useMemo(() => {
    const list = races.filter((r) => {
      if (!profileMatch(r)) return false;
      if (r.date !== saturday && r.date !== sunday) return false;
      return when === "past" ? matches(r) : matches(r, true);
    });
    list.sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name, "it"));
    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [races, searchIndex, query, when, disciplines, levels, year, month, organo, school, onlyResults, saturday, sunday, today, profileMatch]);

  // Next races matching the current filters, for the Home "Prossime gare" card.
  const homeUpcoming = useMemo(() => {
    const list = races.filter((r) => r.date >= today && profileMatch(r) && matches(r, true));
    list.sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name, "it"));
    return list.slice(0, 4);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [races, searchIndex, query, disciplines, levels, year, month, organo, school, onlyResults, today, profileMatch]);

  const favoriteRaces = useMemo(() => {
    const list = races.filter((r) => favorites.includes(r.id));
    const byName = (a: Race, b: Race) => a.name.localeCompare(b.name, "it");
    const future = list.filter((r) => r.date >= today).sort((a, b) => a.date.localeCompare(b.date) || byName(a, b));
    const past = list.filter((r) => r.date < today).sort((a, b) => b.date.localeCompare(a.date) || byName(a, b));
    return [...future, ...past];
  }, [races, favorites, today]);

  const favoriteUpcoming = useMemo(
    () => favoriteRaces.filter((r) => r.date >= today),
    [favoriteRaces, today],
  );

  const raceById = useMemo(() => {
    const map = new Map<string, Race>();
    for (const r of races) map.set(r.id, r);
    return map;
  }, [races]);

  const goalRaces = useMemo(() => {
    const list = goals
      .map((id) => raceById.get(id))
      .filter((r): r is Race => Boolean(r) && r!.date >= today);
    list.sort((a, b) => a.date.localeCompare(b.date));
    return list;
  }, [goals, raceById, today]);

  // Races of the same discipline in the 60 days before the next goal race.
  const approachRaces = useMemo(() => {
    const goal = goalRaces[0];
    if (!goal) return [];
    const goalDate = Date.parse(goal.date + "T00:00:00Z");
    const from = new Date(goalDate - 60 * 86400000).toISOString().slice(0, 10);
    return races
      .filter(
        (r) =>
          r.id !== goal.id &&
          r.date >= maxDate(today, from) &&
          r.date < goal.date &&
          r.disciplines.some((d) => goal.disciplines.includes(d)),
      )
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(-4);
  }, [goalRaces, races, today]);

  // Resolve which profile is on screen: my profile, or another athlete opened from a club/search.
  const viewingAthlete = pickingIdentity ? null : viewedAthlete ?? myAthlete;
  const viewingIsMe = !pickingIdentity && (!viewedAthlete || sameAthlete(viewedAthlete, myAthlete));

  // Activity feed for followed athletes and clubs.
  const followFeedKey =
    following.map((f) => athleteKey(f.name, f.club)).join(",") + "|" + followingClubs.map((c) => norm(c)).join(",");
  useEffect(() => {
    if (!hydrated) return;
    if (following.length === 0 && followingClubs.length === 0) {
      setFeed([]);
      setFeedLoading(false);
      return;
    }
    let alive = true;
    setFeedLoading(true);
    getFeed(following, followingClubs, raceById, 15)
      .then((items) => {
        if (!alive) return;
        setFeed(items);
        setFeedLoading(false);
      })
      .catch(() => {
        if (!alive) return;
        setFeed([]);
        setFeedLoading(false);
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated, followFeedKey, raceById]);

  const profileKey = profilePrefs ? JSON.stringify(profilePrefs) : "";
  const filterKey = `${query}|${when}|${disciplines.join(",")}|${levels.join(",")}|${year}|${month}|${organo}|${school}|${onlyResults}|${sort}|${profileKey}`;
  useEffect(() => {
    setVisible(PAGE_SIZE);
  }, [filterKey]);

  useEffect(() => {
    // Keep a race open when it was picked from search or saved races, even outside the current filters.
    if (selectedId && !races.some((r) => r.id === selectedId)) setSelectedId(null);
  }, [races, selectedId]);

  const selectedRace = useMemo(
    () => (selectedId ? races.find((r) => r.id === selectedId) ?? null : null),
    [races, selectedId],
  );

  const activeFilters = useMemo(() => {
    let n = 0;
    if (query.trim()) n++;
    if (when !== "all") n++;
    if (disciplines.length !== ALL_DISCIPLINES.length) n++;
    if (levels.length !== ALL_LEVELS.length) n++;
    if (year !== "all") n++;
    if (month !== "all") n++;
    if (organo !== "all") n++;
    if (school !== "tutte") n++;
    if (onlyResults) n++;
    return n;
  }, [query, when, disciplines, levels, year, month, organo, school, onlyResults]);

  const resetFilters = () => {
    setQuery("");
    setWhen("all");
    setDisciplines(ALL_DISCIPLINES);
    setLevels(ALL_LEVELS);
    setYear("all");
    setMonth("all");
    setOrgano("all");
    setSchool("tutte");
    setOnlyResults(false);
  };

  const toggleIn = (list: string[], value: string, setter: (v: string[]) => void) => {
    setter(list.includes(value) ? list.filter((x) => x !== value) : [...list, value]);
  };

  const toggleFavorite = useCallback(
    (id: string) => {
      const has = favorites.includes(id);
      setFavorites(has ? favorites.filter((x) => x !== id) : [...favorites, id]);
      showToast(has ? "RIMOSSA DALLE MIE GARE" : "SALVATA NELLE MIE GARE ★");
    },
    [favorites, showToast],
  );

  const selectFromList = (id: string) => {
    setSelectedId(id);
    setFocusNonce((n) => n + 1);
    if (window.innerWidth < 900) setListOpen(false);
  };

  const selectFromMyRaces = (id: string) => {
    setSelectedId(id);
    setMyRacesOpen(false);
    setFocusNonce((n) => n + 1);
  };

  const selectFromSearch = (id: string) => {
    setSelectedId(id);
    setSearchOpen(false);
    setFocusNonce((n) => n + 1);
  };

  const openRaceFromAnywhere = useCallback((id: string) => {
    setSelectedId(id);
    setFocusNonce((n) => n + 1);
  }, []);

  const scrollPageTop = () => {
    if (typeof document === "undefined") return;
    document.querySelectorAll(".page-scroll").forEach((el) => el.scrollTo({ top: 0 }));
  };

  const goTab = (next: Tab) => {
    setPrevTab(tab);
    setTab(next);
    setPickingIdentity(false);
    if (next === "map") {
      setView("map");
    } else if (next === "races") {
      setView((v) => (v === "map" ? "table" : v));
    } else if (next === "profile") {
      setViewedAthlete(null);
    }
    setFiltersOpen(false);
    setListOpen(false);
    setMyRacesOpen(false);
    setSearchOpen(false);
    window.setTimeout(scrollPageTop, 0);
  };

  const openAthlete = (a: AthleteIdentity) => {
    setPrevTab(tab === "profile" || tab === "club" ? prevTab : tab);
    setViewedAthlete(a);
    setPickingIdentity(false);
    setTab("profile");
    setSearchOpen(false);
    setMyRacesOpen(false);
    window.setTimeout(scrollPageTop, 0);
  };

  const openAthleteFromSearch = (a: AthleteIdentity) => {
    setPrevTab("home");
    setViewedAthlete(a);
    setPickingIdentity(false);
    setTab("profile");
    setSearchOpen(false);
    window.setTimeout(scrollPageTop, 0);
  };

  const openClub = (name: string) => {
    setClubQuery(name);
    setViewedAthlete(null);
    setPickingIdentity(false);
    setTab("club");
    setSearchOpen(false);
    setMyRacesOpen(false);
    window.setTimeout(scrollPageTop, 0);
  };

  const setAsMe = (a: AthleteIdentity) => {
    setMyAthlete(a);
    setViewedAthlete(null);
    setPickingIdentity(false);
    showToast("PROFILO ATLETA SALVATO");
    window.setTimeout(scrollPageTop, 0);
  };

  const clearIdentity = () => {
    setPickingIdentity(true);
    setViewedAthlete(null);
    window.setTimeout(scrollPageTop, 0);
  };

  const cancelPicker = () => {
    setPickingIdentity(false);
    window.setTimeout(scrollPageTop, 0);
  };

  const toggleFollow = useCallback(
    (a: AthleteIdentity) => {
      const has = following.some((f) => sameAthlete(f, a));
      setFollowing(has ? following.filter((f) => !sameAthlete(f, a)) : [...following, a]);
      showToast(has ? "NON SEGUI PIÙ QUESTO ATLETA" : `SEGUI ${a.name}`);
    },
    [following, showToast],
  );

  const toggleFollowClub = useCallback(
    (club: string) => {
      const k = norm(club);
      const has = followingClubs.some((c) => norm(c) === k);
      setFollowingClubs(has ? followingClubs.filter((c) => norm(c) !== k) : [...followingClubs, club]);
      showToast(has ? "SOCIETÀ NON SEGUITA" : `SEGUI ${club}`);
    },
    [followingClubs, showToast],
  );

  const toggleGoal = useCallback(
    (id: string) => {
      const has = goals.includes(id);
      setGoals(has ? goals.filter((x) => x !== id) : [...goals, id]);
      showToast(has ? "RIMOSSA DAGLI OBIETTIVI" : "◎ GARA OBIETTIVO IMPOSTATA");
    },
    [goals, showToast],
  );

  const selectRaces = useCallback(
    (ids: string[]) => {
      const toAdd = ids.filter((id) => !favorites.includes(id));
      if (toAdd.length > 0) setFavorites((prev) => [...new Set([...prev, ...toAdd])]);
      showToast(toAdd.length > 0 ? `AGGIUNTE ${toAdd.length} GARE` : "GARE GIÀ SALVATE");
    },
    [favorites, showToast],
  );

  const selectNationalRaces = useCallback(() => {
    const ids = races
      .filter((r) => r.date >= today && isNationalRace(r))
      .map((r) => r.id);
    const toAdd = ids.filter((id) => !favorites.includes(id));
    if (toAdd.length > 0) setFavorites((prev) => [...new Set([...prev, ...toAdd])]);
    showToast(toAdd.length > 0 ? `AGGIUNTE ${toAdd.length} GARE NAZIONALI` : "GARE NAZIONALI GIÀ SALVATE");
  }, [races, today, favorites, showToast]);

  const addActivity = useCallback(
    (a: Activity) => {
      setActivities((prev) => [a, ...prev]);
      showToast(`GPX IMPORTATO: ${a.name}`);
    },
    [showToast],
  );

  const deleteActivity = useCallback(
    (id: string) => {
      setActivities((prev) => prev.filter((a) => a.id !== id));
      setActiveTrackId((cur) => (cur === id ? null : cur));
      showToast("ATTIVITÀ ELIMINATA");
    },
    [showToast],
  );

  const linkActivity = useCallback((id: string, raceId: string) => {
    setActivities((prev) =>
      prev.map((a) => (a.id === id ? { ...a, raceId: raceId || undefined } : a)),
    );
  }, []);

  const showTrack = useCallback((id: string) => {
    setActiveTrackId(id);
    setPrevTab(tab === "profile" || tab === "club" ? prevTab : tab);
    setTab("map");
    setView("map");
    setViewedAthlete(null);
    window.setTimeout(scrollPageTop, 0);
  }, [tab, prevTab]);

  const clearTrack = useCallback(() => setActiveTrackId(null), []);

  const activeActivity = useMemo(
    () => (activeTrackId ? activities.find((a) => a.id === activeTrackId) ?? null : null),
    [activeTrackId, activities],
  );

  const exportData = useCallback(() => {
    const payload = {
      app: "OriCal",
      version: 2,
      exportedAt: new Date().toISOString(),
      favorites,
      athlete: myAthlete,
      following,
      followingClubs,
      goals,
      activities,
      settings: { startTab: startTabSetting },
      profilePrefs,
    };
    try {
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `orical-backup-${today}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 2000);
      showToast("BACKUP ESPORTATO");
    } catch {
      showToast("ESPORTAZIONE NON RIUSCITA");
    }
  }, [favorites, myAthlete, following, followingClubs, goals, activities, startTabSetting, profilePrefs, today, showToast]);

  const importData = useCallback(
    (raw: unknown, mode: BackupImportMode): boolean => {
      const data = parseBackup(raw);
      if (!data) return false;
      if (mode === "replace") {
        setFavorites(data.favorites ?? []);
        setMyAthlete(data.athlete);
        setFollowing(data.following ?? []);
        setFollowingClubs(data.followingClubs ?? []);
        setGoals(data.goals ?? []);
        setActivities(data.activities ?? []);
      } else {
        const favs = data.favorites;
        const athlete = data.athlete;
        const follows = data.following;
        const clubNames = data.followingClubs;
        const goalIds = data.goals;
        const acts = data.activities;
        if (favs) setFavorites((prev) => [...new Set([...prev, ...favs])]);
        if (athlete) setMyAthlete((prev) => prev ?? athlete);
        if (follows) setFollowing((prev) => mergeIdentities(prev, follows));
        if (clubNames) setFollowingClubs((prev) => mergeStrings(prev, clubNames, norm));
        if (goalIds) setGoals((prev) => [...new Set([...prev, ...goalIds])]);
        if (acts) setActivities((prev) => mergeActivities(prev, acts));
      }
      if (data.settings) setStartTabSetting(data.settings.startTab);
      if (data.profilePrefs) {
        const importedPrefs = data.profilePrefs;
        if (mode === "replace") setProfilePrefs(importedPrefs);
        else setProfilePrefs((prev) => prev ?? importedPrefs);
      }
      setViewedAthlete(null);
      setPickingIdentity(false);
      showToast(mode === "replace" ? "BACKUP IMPORTATO: DATI SOSTITUITI" : "BACKUP IMPORTATO: DATI UNITI", 3600);
      return true;
    },
    [showToast],
  );

  const openFilters = () => {
    setFiltersOpen(true);
    setListOpen(false);
    setMyRacesOpen(false);
    setSearchOpen(false);
  };
  const switchView = (next: View) => {
    setView(next);
    if (next === "map") {
      setTab("map");
    } else {
      setTab("races");
      setListOpen(false);
    }
    window.setTimeout(scrollPageTop, 0);
  };
  const openList = () => {
    setListOpen(true);
    setFiltersOpen(false);
    setMyRacesOpen(false);
    setSearchOpen(false);
  };
  const openMyRaces = () => {
    setMyRacesOpen(true);
    setFiltersOpen(false);
    setListOpen(false);
    setSearchOpen(false);
  };
  const openSearch = () => {
    setSearchOpen(true);
    setFiltersOpen(false);
    setListOpen(false);
    setMyRacesOpen(false);
  };

  const shareLink = async () => {
    const qs = buildQuery();
    const url = window.location.origin + window.location.pathname + (qs ? `?${qs}` : "");
    const ok = await copyText(url);
    showToast(ok ? "LINK COPIATO: INCOLLALO IN UNA CHAT" : "COPIA NON RIUSCITA", 3600);
  };

  const shareText = useCallback(
    async (text: string, url: string) => {
      const nav = navigator as Navigator & {
        share?: (data: { title?: string; text?: string; url?: string }) => Promise<void>;
      };
      if (nav.share) {
        try {
          await nav.share({ title: "OriCal", text, url });
          return;
        } catch (err) {
          if ((err as { name?: string } | null)?.name === "AbortError") return;
        }
      }
      const ok = await copyText(`${text}\n${url}`);
      showToast(ok ? "LINK COPIATO: INCOLLALO IN UNA CHAT" : "COPIA NON RIUSCITA", 3600);
    },
    [showToast],
  );

  const enableNotifications = async () => {
    const p = await requestNotifyPermission();
    setNotifyPerm(p);
    if (p === "granted") {
      showToast("NOTIFICHE ATTIVE");
      void showAppNotification("OriCal", "Notifiche attive: ti avviso per le gare salvate e le scadenze iscrizioni.", "orical-welcome");
    } else if (p === "denied") {
      showToast("NOTIFICHE BLOCCATE DAL BROWSER", 3600);
    }
  };

  const closeWelcome = () => {
    try {
      localStorage.setItem(WELCOME_KEY, new Date().toISOString());
    } catch {
      /* ignore */
    }
    setWelcomeOpen(false);
  };

  const openInfoFromWelcome = () => {
    closeWelcome();
    setInfoOpen(true);
  };

  const reopenWelcome = () => {
    setInfoOpen(false);
    setWelcomeOpen(true);
  };

  const changeStartTab = (t: StartTab) => {
    setStartTabSetting(t);
    showToast("IMPOSTAZIONI SALVATE");
  };

  const resetLocalData = () => {
    try {
      const keys: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith("orical-")) keys.push(k);
      }
      keys.forEach((k) => localStorage.removeItem(k));
    } catch {
      /* ignore */
    }
    window.location.reload();
  };

  const handleInstall = async () => {
    const ev = installPromptRef.current;
    if (ev) {
      try {
        await ev.prompt();
        const choice = await ev.userChoice;
        if (choice.outcome === "accepted") {
          setCanInstall(false);
          installPromptRef.current = null;
        }
      } catch {
        setInstallHelp(true);
      }
    } else {
      setInstallHelp(true);
    }
  };

  const shown = filtered.slice(0, visible);

  return (
    <div className={`app tab-${tab}`}>
      <MapView
        races={filtered}
        selectedId={selectedId}
        onSelect={setSelectedId}
        focusNonce={focusNonce}
        today={today}
        fitKey={filterKey}
        hidden={tab !== "map"}
        track={activeActivity?.points ?? null}
        trackLabel={
          activeActivity
            ? `${activeActivity.name}${activeActivity.distanceKm ? ` · ${activeActivity.distanceKm.toFixed(2)} km` : ""}`
            : null
        }
        onClearTrack={clearTrack}
      />

      {tab === "home" && (
        <HomeView
          today={today}
          myAthlete={myAthlete}
          favoriteUpcoming={favoriteUpcoming}
          favoriteCount={favorites.length}
          weekendRaces={weekendRaces}
          upcomingRaces={homeUpcoming}
          raceById={raceById}
          saturday={saturday}
          sunday={sunday}
          favorites={favorites}
          onToggleFavorite={toggleFavorite}
          onOpenRace={openRaceFromAnywhere}
          onOpenProfile={() => goTab("profile")}
          onOpenWeekend={() => {
            setView("weekend");
            setTab("races");
            window.setTimeout(scrollPageTop, 0);
          }}
          onOpenRaces={() => {
            setView("table");
            setTab("races");
            window.setTimeout(scrollPageTop, 0);
          }}
          onOpenMyRaces={openMyRaces}
          onOpenSearch={openSearch}
          onOpenClubs={() => goTab("club")}
          onOpenProfileSetup={profilePrefs ? undefined : () => setProfileSetupOpen(true)}
          profileSummary={profilePrefs ? profileSummary(profilePrefs) : null}
          onEditProfile={profilePrefs ? () => setProfileSetupOpen(true) : undefined}
          feed={feed}
          feedLoading={feedLoading}
          following={following}
          followingClubs={followingClubs}
          canInstall={canInstall}
          onInstall={handleInstall}
          updatedAt={updatedAt}
          goalRaces={goalRaces}
          approachRaces={approachRaces}
          onOpenGoal={openRaceFromAnywhere}
        />
      )}

      {tab === "races" && view === "table" && (
        <RacesTable
          races={shown}
          total={filtered.length}
          hasMore={visible < filtered.length}
          onMore={() => setVisible((v) => v + PAGE_SIZE * 2)}
          sort={sort}
          onSort={setSort}
          today={today}
          selectedId={selectedId}
          onSelect={setSelectedId}
          activeFilters={activeFilters}
          onResetFilters={resetFilters}
          favorites={favorites}
          onToggleFavorite={toggleFavorite}
        />
      )}

      {tab === "races" && view === "weekend" && (
        <WeekendView
          races={weekendRaces}
          saturday={saturday}
          sunday={sunday}
          today={today}
          favorites={favorites}
          onToggleFavorite={toggleFavorite}
          onSelect={setSelectedId}
          activeFilters={activeFilters}
          onResetFilters={resetFilters}
        />
      )}

      {tab === "club" && (
        <ClubsView
          query={clubQuery}
          onQueryChange={setClubQuery}
          raceById={raceById}
          following={following}
          followingClubs={followingClubs}
          myClub={myAthlete?.club}
          onToggleFollow={toggleFollow}
          onToggleFollowClub={toggleFollowClub}
          onOpenAthlete={openAthlete}
          onOpenRace={openRaceFromAnywhere}
          onShare={shareText}
        />
      )}

      {tab === "profile" && (
        <ProfileView
          athlete={viewingAthlete}
          isMe={viewingIsMe}
          myAthlete={myAthlete}
          races={races}
          raceById={raceById}
          today={today}
          favorites={favorites}
          following={following}
          followingClubs={followingClubs}
          onToggleFollow={toggleFollow}
          onToggleFollowClub={toggleFollowClub}
          onSetAsMe={setAsMe}
          onClearIdentity={clearIdentity}
          onOpenRace={openRaceFromAnywhere}
          onOpenMyRaces={openMyRaces}
          onOpenClub={openClub}
          onShare={shareText}
          onBack={
            viewedAthlete
              ? () => goTab(prevTab === "profile" ? "home" : prevTab)
              : undefined
          }
          canCancelPicker={pickingIdentity && Boolean(myAthlete)}
          onCancelPicker={cancelPicker}
          onOpenSearch={openSearch}
          goals={goals}
          activities={activities}
          onAddActivity={addActivity}
          onDeleteActivity={deleteActivity}
          onLinkActivity={linkActivity}
          onShowTrack={showTrack}
          onExportData={exportData}
          onImportData={importData}
          onOpenInfo={() => setInfoOpen(true)}
        />
      )}

      <header className="topbar">
        <button type="button" className="brand" onClick={() => goTab("home")} aria-label="OriCal, torna alla home">
          <img src="/icons/icon-192.png" alt="" width={32} height={32} className="brand-icon" />
          <span className="brand-text">
            <span className="brand-title">OriCal</span>
            <span className="brand-sub" title="Ultimo aggiornamento dal feed FISO">
            {updatedAt ? `Feed FISO · ${formatFeedUpdate(updatedAt)}` : "Gare di orienteering"}
          </span>
          </span>
        </button>
        <div className="topbar-actions">
          <button
            type="button"
            className="icon-action"
            onClick={openSearch}
            aria-label="Cerca un atleta o una società nei risultati"
            title="Cerca atleta o società"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="11" cy="11" r="7" />
              <path d="M20 20l-3.5-3.5" />
            </svg>
          </button>
          <button
            type="button"
            className="icon-action"
            onClick={() => refreshApp(true)}
            disabled={refreshing}
            aria-label="Aggiorna i dati"
            title="Aggiorna"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true" className={refreshing ? "spin" : ""}>
              <path d="M20 11a8 8 0 1 0-2.3 6.3" />
              <path d="M20 4v7h-7" />
            </svg>
          </button>
        </div>
      </header>

      {tab === "races" && (
        <div className="races-bar">
          <div className="segmented slim" role="group" aria-label="Vista gare">
            <button
              type="button"
              className={view === "table" ? "active" : ""}
              aria-pressed={view === "table"}
              onClick={() => switchView("table")}
            >
              Elenco
            </button>
            <button
              type="button"
              className={view === "weekend" ? "active" : ""}
              aria-pressed={view === "weekend"}
              onClick={() => switchView("weekend")}
            >
              Weekend
            </button>
          </div>
          <button type="button" className="btn-pill filter-pill" onClick={openFilters}>
            ☰ Filtri
            {activeFilters > 0 && <span className="badge">{activeFilters}</span>}
          </button>
        </div>
      )}

      {tab === "map" && (
        <div className="hud-bottom">
          <button type="button" className="arcade-btn primary" onClick={openFilters}>
            ☰ Filtri
            {activeFilters > 0 && <span className="badge">{activeFilters}</span>}
          </button>
          <div className="map-legend">
            <span>
              <i className="dot dot-future" /> In programma
            </span>
            <span>
              <i className="dot dot-past-results" /> Con risultati
            </span>
            <span>
              <i className="dot dot-past" /> Senza risultati
            </span>
          </div>
          <button type="button" className="arcade-btn" onClick={openList}>
            Elenco gare ({filtered.length})
          </button>
        </div>
      )}

      <nav className="bottom-nav" aria-label="Sezioni di OriCal">
        <button type="button" className={tab === "home" ? "active" : ""} onClick={() => goTab("home")}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M3 11l9-8 9 8" />
            <path d="M5 10v10h14V10" />
          </svg>
          <span>Home</span>
        </button>
        <button type="button" className={tab === "map" ? "active" : ""} onClick={() => goTab("map")}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2z" />
            <path d="M9 4v14M15 6v14" />
          </svg>
          <span>Mappa</span>
        </button>
        <button type="button" className={tab === "races" ? "active" : ""} onClick={() => goTab("races")}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <rect x="3" y="5" width="18" height="16" rx="3" />
            <path d="M16 3v4M8 3v4M3 11h18" />
          </svg>
          <span>Gare</span>
        </button>
        <button type="button" className={tab === "club" ? "active" : ""} onClick={() => goTab("club")}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
            <circle cx="9" cy="7" r="4" />
            <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
            <path d="M16 3.13a4 4 0 0 1 0 7.75" />
          </svg>
          <span>Società</span>
        </button>
        <button
          type="button"
          className={tab === "profile" && !viewedAthlete ? "active" : ""}
          onClick={() => goTab("profile")}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
            <circle cx="12" cy="7" r="4" />
          </svg>
          <span>Tu</span>
        </button>
      </nav>

      {filtersOpen && (
        <div className="drawer-backdrop" onClick={() => setFiltersOpen(false)} aria-hidden="true" />
      )}
      <aside
        className={`drawer filters-drawer${filtersOpen ? " open" : ""}`}
        aria-label="Filtri"
        aria-hidden={!filtersOpen}
      >
        <div className="drawer-head">
          <h2>FILTRI</h2>
          <button type="button" className="icon-btn" onClick={() => setFiltersOpen(false)} aria-label="Chiudi filtri">
            ✕
          </button>
        </div>
        <div className="drawer-body">
          {profilePrefs && (
            <section className="fgroup">
              <h3>Profilo e obiettivi</h3>
              <p className="hint">{profileSummary(profilePrefs)}</p>
              <p className="hint">Mappa e Home mostrano solo le gare in linea con queste preferenze.</p>
              <button
                type="button"
                className="btn-outline small"
                onClick={() => {
                  setFiltersOpen(false);
                  setProfileSetupOpen(true);
                }}
              >
                Modifica profilo
              </button>
            </section>
          )}
          <section className="fgroup">
            <h3>Cerca</h3>
            <input
              type="search"
              className="retro-input"
              placeholder="Gara, luogo, provincia..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Cerca gara"
            />
          </section>

          <section className="fgroup">
            <h3>Stato</h3>
            <div className="segmented" role="group" aria-label="Stato della gara">
              {(
                [
                  ["all", "TUTTE"],
                  ["future", "IN PROGRAMMA"],
                  ["past", "PASSATE"],
                ] as [When, string][]
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  className={when === value ? "active" : ""}
                  onClick={() => setWhen(value)}
                >
                  {label}
                </button>
              ))}
            </div>
          </section>

          <section className="fgroup">
            <h3>Disciplina</h3>
            <div className="check-grid">
              {DISCIPLINES.map((d) => (
                <label key={d.code} className="check">
                  <input
                    type="checkbox"
                    checked={disciplines.includes(d.code)}
                    onChange={() => toggleIn(disciplines, d.code, setDisciplines)}
                  />
                  <span>{d.label}</span>
                </label>
              ))}
            </div>
          </section>

          <section className="fgroup">
            <h3>Interesse</h3>
            <div className="check-grid">
              {LEVELS.map((l) => (
                <label key={l.code} className="check">
                  <input
                    type="checkbox"
                    checked={levels.includes(l.code)}
                    onChange={() => toggleIn(levels, l.code, setLevels)}
                  />
                  <span>{l.label.toUpperCase()}</span>
                </label>
              ))}
            </div>
          </section>

          <div className="select-grid">
            <label>
              <span>Anno</span>
              <select value={year} onChange={(e) => setYear(e.target.value)}>
                <option value="all">TUTTI</option>
                {years.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>Mese</span>
              <select value={month} onChange={(e) => setMonth(e.target.value)}>
                <option value="all">TUTTI</option>
                {MONTHS.map((m) => (
                  <option key={m.code} value={m.code}>
                    {m.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="span2">
              <span>Organo</span>
              <select value={organo} onChange={(e) => setOrgano(e.target.value)}>
                <option value="all">TUTTI</option>
                {ORGANI.map((o) => (
                  <option key={o.code} value={o.code}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="span2">
              <span>Gare scolastiche</span>
              <select value={school} onChange={(e) => setSchool(e.target.value as SchoolMode)}>
                <option value="tutte">Tutte le gare</option>
                <option value="escludi">Escludi gare scolastiche</option>
                <option value="solo">Solo gare scolastiche</option>
              </select>
            </label>
          </div>

          <section className="fgroup">
            <label className="check">
              <input
                type="checkbox"
                checked={onlyResults}
                onChange={(e) => setOnlyResults(e.target.checked)}
              />
              <span>Solo gare con risultati</span>
            </label>
          </section>
        </div>
        <div className="drawer-foot">
          <button type="button" className="px-btn green big" onClick={() => setFiltersOpen(false)}>
            APPLICA ({filtered.length})
          </button>
          <button type="button" className="px-btn red" onClick={resetFilters} disabled={activeFilters === 0}>
            AZZERA
          </button>
          <button type="button" className="px-btn yellow share-btn" onClick={shareLink}>
            ⧉ CONDIVIDI LINK
          </button>
        </div>
      </aside>

      {listOpen && (
        <div className="drawer-backdrop" onClick={() => setListOpen(false)} aria-hidden="true" />
      )}
      <aside className={`drawer list-drawer${listOpen ? " open" : ""}`} aria-label="Elenco gare" aria-hidden={!listOpen}>
        <div className="drawer-head">
          <h2>
            GARE <span className="count">{filtered.length}</span>
          </h2>
          <button type="button" className="icon-btn" onClick={() => setListOpen(false)} aria-label="Chiudi elenco">
            ✕
          </button>
        </div>
        <div className="list-tools">
          <span>Scegli una gara per vederla sulla mappa</span>
          <select value={sort} onChange={(e) => setSort(e.target.value as SortMode)} aria-label="Ordinamento">
            <option value="smart">PROSSIME PRIMA</option>
            <option value="desc">PIÙ RECENTI</option>
            <option value="asc">PIÙ VECCHIE</option>
          </select>
        </div>
        <div className="race-list">
          {shown.length === 0 && (
            <div className="empty">
              <p>NESSUNA GARA CON QUESTI FILTRI.</p>
              {activeFilters > 0 && (
                <button type="button" className="px-btn red" onClick={resetFilters}>
                  AZZERA FILTRI
                </button>
              )}
            </div>
          )}
          {shown.map((race) => {
            const future = race.date >= today;
            const dp = dateParts(race.date);
            const rel = relativeLabel(race.date, today);
            return (
              <button
                type="button"
                key={race.id}
                className={`race-card${selectedId === race.id ? " selected" : ""}${future ? " future" : ""}`}
                onClick={() => selectFromList(race.id)}
              >
                <span className={`date-badge${future ? " future" : ""}`}>
                  <span className="day">{dp.day}</span>
                  <span className="month">{dp.month}</span>
                  <span className="year">{dp.year}</span>
                </span>
                <span className="race-info">
                  <span className="race-name">{race.name}</span>
                  <span className="race-meta">
                    {race.place || race.region}
                    {rel ? ` · ${rel}` : ""}
                  </span>
                  <span className="race-chips">
                    {race.disciplines.map((d) => (
                      <span key={d} className="chip">
                        {d}
                      </span>
                    ))}
                    {race.level && <span className="chip chip-level">{raceLevelLabel(race)}</span>}
                    {race.school && <span className="chip chip-school">Scuole</span>}
                    {race.hasResults && <span className="chip chip-res">Risultati</span>}
                  </span>
                </span>
              </button>
            );
          })}
          {visible < filtered.length && (
            <button type="button" className="btn-more" onClick={() => setVisible((v) => v + PAGE_SIZE * 2)}>
              + ALTRE GARE ({filtered.length - visible})
            </button>
          )}
        </div>
      </aside>

      <MyRaces
        open={myRacesOpen}
        races={favoriteRaces}
        today={today}
        onClose={() => setMyRacesOpen(false)}
        onSelect={selectFromMyRaces}
        onRemove={toggleFavorite}
        notifyPermission={notifyPerm}
        onEnableNotifications={enableNotifications}
      />

      <ResultsSearch
        open={searchOpen}
        races={races}
        onClose={() => setSearchOpen(false)}
        onSelect={selectFromSearch}
        onOpenAthlete={openAthleteFromSearch}
      />

      {selectedRace && (
        <RaceDetail
          race={selectedRace}
          today={today}
          onClose={() => setSelectedId(null)}
          favorite={favorites.includes(selectedRace.id)}
          onToggleFavorite={() => toggleFavorite(selectedRace.id)}
          goal={goals.includes(selectedRace.id)}
          onToggleGoal={() => toggleGoal(selectedRace.id)}
        />
      )}

      {toast && <div className="toast">{toast}</div>}

      {profileSetupOpen && (
        <ProfileSetup
          open={profileSetupOpen}
          onClose={() => setProfileSetupOpen(false)}
          races={races}
          today={today}
          favorites={favorites}
          onToggleFavorite={toggleFavorite}
          onSelectNational={selectNationalRaces}
          onSelectRaces={selectRaces}
          myAthlete={myAthlete}
          onClaimAthlete={() => {
            setProfileSetupOpen(false);
            goTab("profile");
          }}
          onOpenRace={openRaceFromAnywhere}
          onSaved={setProfilePrefs}
        />
      )}

      {welcomeOpen && (
        <WelcomeModal
          canInstall={canInstall}
          onInstall={handleInstall}
          onClose={closeWelcome}
          onOpenInfo={openInfoFromWelcome}
        />
      )}

      <InfoSheet
        open={infoOpen}
        onClose={() => setInfoOpen(false)}
        startTab={startTabSetting}
        onChangeStartTab={changeStartTab}
        notifyPermission={notifyPerm}
        onEnableNotifications={enableNotifications}
        canInstall={canInstall}
        onInstall={handleInstall}
        onOpenWelcome={reopenWelcome}
        onResetData={resetLocalData}
        profileSummary={profilePrefs ? profileSummary(profilePrefs) : null}
        onOpenProfileSetup={() => {
          setInfoOpen(false);
          setProfileSetupOpen(true);
        }}
      />

      {installHelp && (
        <div className="modal-center" role="dialog" aria-label="Come installare l'app">
          <h3>INSTALLA ORICAL</h3>
          <p>
            <b>iPhone / iPad:</b> tocca Condividi e poi &ldquo;Aggiungi alla schermata Home&rdquo;.
          </p>
          <p>
            <b>Android / Chrome / Edge:</b> apri il menu del browser e tocca &ldquo;Installa app&rdquo; o
            &ldquo;Aggiungi alla schermata Home&rdquo;.
          </p>
          <button type="button" className="px-btn yellow" onClick={() => setInstallHelp(false)}>
            OK
          </button>
        </div>
      )}
    </div>
  );
}
