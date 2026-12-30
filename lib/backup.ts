import type { Activity } from "./gpx";
import type { AthleteIdentity } from "./athlete";
import { normalizeProfilePrefs, type ProfilePrefs } from "./profile";

/** Backup file helpers: parse, validate and summarise OriCal JSON backups. */

export type BackupImportMode = "replace" | "merge";
export type BackupStartTab = "home" | "map" | "races";

export type ParsedBackup = {
  favorites: string[] | null;
  athlete: AthleteIdentity | null;
  following: AthleteIdentity[] | null;
  followingClubs: string[] | null;
  goals: string[] | null;
  activities: Activity[] | null;
  settings: { startTab: BackupStartTab } | null;
  profilePrefs: ProfilePrefs | null;
};

export type BackupPreview = {
  exportedAt: string | null;
  athlete: string | null;
  favorites: number;
  following: number;
  followingClubs: number;
  goals: number;
  activities: number;
  hasSettings: boolean;
  hasProfile: boolean;
};

function isIdentity(x: unknown): x is AthleteIdentity {
  return Boolean(x) && typeof x === "object" && typeof (x as AthleteIdentity).name === "string";
}

function isActivityLike(x: unknown): x is Activity {
  return (
    Boolean(x) &&
    typeof x === "object" &&
    typeof (x as Activity).id === "string" &&
    Array.isArray((x as Activity).points)
  );
}

/**
 * Read a backup file. Returns null when the file is not a valid OriCal backup.
 * Missing lists stay null, so "replace" and "merge" can tell absent data from empty data.
 */
export function parseBackup(raw: unknown): ParsedBackup | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const d = raw as Record<string, unknown>;
  const hasData =
    Array.isArray(d.favorites) || Boolean(d.athlete) || Array.isArray(d.activities) || Array.isArray(d.goals);
  if (!hasData) return null;

  const athlete = isIdentity(d.athlete)
    ? {
        name: d.athlete.name,
        club: typeof (d.athlete as AthleteIdentity).club === "string" ? (d.athlete as AthleteIdentity).club : "",
      }
    : null;

  const settings = d.settings && typeof d.settings === "object" ? (d.settings as Record<string, unknown>) : null;
  const startTab =
    settings && (settings.startTab === "home" || settings.startTab === "map" || settings.startTab === "races")
      ? settings.startTab
      : null;

  return {
    favorites: Array.isArray(d.favorites) ? d.favorites.filter((x): x is string => typeof x === "string") : null,
    athlete,
    following: Array.isArray(d.following) ? d.following.filter(isIdentity) : null,
    followingClubs: Array.isArray(d.followingClubs)
      ? d.followingClubs.filter((x): x is string => typeof x === "string")
      : null,
    goals: Array.isArray(d.goals) ? d.goals.filter((x): x is string => typeof x === "string") : null,
    activities: Array.isArray(d.activities) ? d.activities.filter(isActivityLike) : null,
    settings: startTab ? { startTab } : null,
    profilePrefs:
      d.profilePrefs && typeof d.profilePrefs === "object" ? normalizeProfilePrefs(d.profilePrefs) : null,
  };
}

/** Short summary shown in the import confirmation dialog. */
export function previewBackup(raw: unknown): BackupPreview | null {
  const parsed = parseBackup(raw);
  if (!parsed) return null;
  const d = raw as Record<string, unknown>;
  return {
    exportedAt: typeof d.exportedAt === "string" ? d.exportedAt : null,
    athlete: parsed.athlete?.name ?? null,
    favorites: parsed.favorites?.length ?? 0,
    following: parsed.following?.length ?? 0,
    followingClubs: parsed.followingClubs?.length ?? 0,
    goals: parsed.goals?.length ?? 0,
    activities: parsed.activities?.length ?? 0,
    hasSettings: Boolean(parsed.settings),
    hasProfile: Boolean(parsed.profilePrefs),
  };
}
