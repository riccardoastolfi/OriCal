import { describe, expect, it } from "vitest";
import type { Race } from "./types";
import {
  athleteInitial,
  athleteKey,
  classSortOrder,
  computeAchievements,
  computeStats,
  formatTimeSeconds,
  initials,
  isPodium,
  norm,
  parseTimeSeconds,
  posLabel,
  sameAthlete,
  shardLetters,
  sortResultsByDate,
  type AthleteResult,
} from "./athlete";

function race(id: string, date: string, extra: Partial<Race> = {}): Race {
  return {
    id,
    date,
    name: `Gara ${id}`,
    place: `Luogo ${id}`,
    province: "PV",
    region: "Lombardia",
    organo: "LB",
    disciplines: ["C-O"],
    interest: "3",
    level: "3",
    school: false,
    hasResults: true,
    relay: false,
    status: "",
    lat: 45,
    lng: 9,
    geo: "place",
    ...extra,
  };
}

function result(raceId: string, pos: string, club: string, extra: Partial<AthleteResult> = {}): AthleteResult {
  return {
    raceId,
    cls: "M ELITE",
    pos,
    name: "ROSSI Mario",
    club,
    time: "00:45:00",
    ...extra,
  };
}

const races: Race[] = [
  race("a", "2023-03-10"),
  race("b", "2023-06-10", { province: "MI" }),
  race("c", "2024-04-10", { region: "Piemonte", province: "NO", organo: "PI", disciplines: ["MTB-O"], level: "2" }),
  race("d", "2024-09-10", { region: "Piemonte", province: "NO", organo: "PI", disciplines: ["MTB-O"], level: "2" }),
  race("e", "2025-05-10"),
  race("f", "2025-05-24"),
];
const raceById = new Map(races.map((r) => [r.id, r]));

const results: AthleteResult[] = [
  result("a", "1", "ASD Alfa"),
  result("b", "2", "ASD Alfa"),
  result("c", "4", "ASD Alfa", { cls: "M 45" }),
  result("d", "", "ASD Alfa", { cls: "M 45" }), // non classificato (codice)
  result("e", "3", "Pol. Beta"),
  result("f", "12", "Pol. Beta"),
];

describe("computeStats", () => {
  it("calcola podi, vittorie, percentuali e piazzamenti", () => {
    const stats = computeStats(results, raceById);
    expect(stats.total).toBe(6);
    expect(stats.wins).toBe(1);
    expect(stats.podiums).toBe(3);
    expect(stats.top10).toBe(4);
    expect(stats.bestPos).toBe(1);
    expect(stats.avgPos).toBe(4.4);
    expect(stats.podiumRate).toBe(50);
    expect(stats.winRate).toBe(17);
    expect(stats.top10Rate).toBe(67);
    expect(stats.favoriteClass).toEqual({ name: "M ELITE", count: 4 });
  });

  it("calcola stagioni, serie, mesi e preferiti", () => {
    const stats = computeStats(results, raceById);
    expect(stats.seasons).toBe(3);
    expect(stats.firstYear).toBe("2023");
    expect(stats.lastYear).toBe("2025");
    expect(stats.bestYear).toEqual({ year: "2023", count: 2 });
    expect(stats.bestStreak).toBe(3);
    expect(stats.currentStreak).toBe(3);
    expect(stats.bestPodiumStreak).toBe(2);
    expect(stats.currentPodiumStreak).toBe(0);
    expect(stats.bestTop10Streak).toBe(4);
    expect(stats.bestMonthRecord).toEqual({ period: "mag 2025", count: 2 });
    expect(stats.favoriteMonth).toEqual({ name: "mag", count: 2 });
    expect(stats.favoriteRegion).toEqual({ name: "Lombardia", count: 4 });
    expect(stats.favoriteProvince).toEqual({ name: "PV", count: 3 });
    expect(stats.months[4]).toBe(2); // maggio
    expect(stats.heatmap.map((h) => h.year)).toEqual(["2023", "2024", "2025"]);
  });

  it("separa le statistiche per disciplina", () => {
    const stats = computeStats(results, raceById);
    expect(stats.disciplines).toEqual([
      { name: "C-O", count: 4 },
      { name: "MTB-O", count: 2 },
    ]);
    expect(stats.disciplineStats).toEqual([
      { name: "C-O", races: 4, podiums: 3, wins: 1 },
      { name: "MTB-O", races: 2, podiums: 0, wins: 0 },
    ]);
  });

  it("unisce lo storico delle società per nome e lo ordina dalla più recente", () => {
    const stats = computeStats(results, raceById);
    expect(stats.clubs).toBe(2);
    expect(stats.clubHistory).toEqual([
      { club: "Pol. Beta", count: 2, firstYear: "2025", lastYear: "2025" },
      { club: "ASD Alfa", count: 4, firstYear: "2023", lastYear: "2024" },
    ]);
  });

  it("raggruppa le varianti di maiuscole della stessa società", () => {
    const list = [race("a", "2022-03-01"), race("b", "2024-03-01")];
    const byId = new Map(list.map((r) => [r.id, r]));
    const stats = computeStats([result("a", "5", "ASD Alfa"), result("b", "2", "asd alfa")], byId);
    expect(stats.clubs).toBe(1);
    expect(stats.clubHistory).toEqual([{ club: "asd alfa", count: 2, firstYear: "2022", lastYear: "2024" }]);
  });

  it("calcola livello, XP, attributi e prossimi traguardi", () => {
    const stats = computeStats(results, raceById);
    // XP = 6*10 + 4*15 + 3*25 + 1*50 + 3*20 + 2*50 + 2*20 = 445
    expect(stats.xp).toBe(445);
    expect(stats.level).toEqual({
      index: 3,
      name: "Esploratore",
      xp: 445,
      nextXp: 700,
      progress: 36,
    });
    expect(stats.attributes.map((a) => a.key)).toEqual([
      "power",
      "podium",
      "consistency",
      "experience",
      "adventure",
      "loyalty",
    ]);
    expect(stats.attributes.find((a) => a.key === "consistency")?.value).toBe(67);
    expect(stats.attributes.find((a) => a.key === "experience")?.value).toBe(9);
    expect(stats.attributes.find((a) => a.key === "adventure")?.value).toBe(40);
    expect(stats.attributes.find((a) => a.key === "loyalty")?.value).toBe(36);
    expect(stats.nextGoals).toHaveLength(4);
    for (const goal of stats.nextGoals) {
      expect(goal.current).toBeLessThan(goal.target);
      expect(goal.progress).toBeLessThan(100);
    }
  });

  it("gestisce uno storico vuoto senza errori", () => {
    const stats = computeStats([], new Map());
    expect(stats.total).toBe(0);
    expect(stats.wins).toBe(0);
    expect(stats.podiums).toBe(0);
    expect(stats.bestPos).toBeNull();
    expect(stats.avgPos).toBeNull();
    expect(stats.podiumRate).toBe(0);
    expect(stats.top10Rate).toBe(0);
    expect(stats.clubHistory).toEqual([]);
    expect(stats.firstYear).toBeNull();
    expect(stats.favoriteClass).toBeNull();
    expect(stats.level.index).toBe(1);
    expect(stats.level.progress).toBe(0);
    expect(stats.attributes.every((a) => a.value === 0)).toBe(true);
    expect(stats.nextGoals.length).toBeGreaterThan(0);
  });
});

describe("computeAchievements", () => {
  it("sblocca gli obiettivi in base ai risultati e alle attività GPX", () => {
    const achievements = computeAchievements(results.slice(0, 2), raceById);
    expect(achievements).toHaveLength(17);
    const unlocked = new Set(achievements.filter((a) => a.unlocked).map((a) => a.id));
    expect(unlocked.has("first")).toBe(true);
    expect(unlocked.has("podium")).toBe(true);
    expect(unlocked.has("win")).toBe(true);
    expect(unlocked.has("ten")).toBe(false);
    expect(unlocked.has("podiums5")).toBe(false);
    expect(unlocked.has("gpx1")).toBe(false);

    const withGpx = computeAchievements(results.slice(0, 2), raceById, 1);
    expect(withGpx.find((a) => a.id === "gpx1")?.unlocked).toBe(true);
  });

  it("non sblocca nulla senza risultati", () => {
    const achievements = computeAchievements([], new Map());
    expect(achievements.filter((a) => a.unlocked)).toHaveLength(0);
  });
});

describe("ordinamento e identità atleta", () => {
  it("ordina i risultati dal più recente", () => {
    const sorted = sortResultsByDate(
      [result("a", "1", "ASD Alfa"), result("f", "3", "Pol. Beta"), result("c", "2", "ASD Alfa")],
      raceById,
    );
    expect(sorted.map((r) => r.raceId)).toEqual(["f", "c", "a"]);
  });

  it("considera lo stesso atleta per nome, anche con società diverse", () => {
    expect(sameAthlete({ name: "Rossi Mario", club: "ASD Alfa" }, { name: "rossi mario", club: "Pol. Beta" })).toBe(
      true,
    );
    expect(sameAthlete({ name: "Rossi Mario", club: "ASD Alfa" }, { name: "Bianchi Luca", club: "ASD Alfa" })).toBe(
      false,
    );
    expect(sameAthlete(null, { name: "Rossi Mario", club: "" })).toBe(false);
    expect(athleteKey("Rossi Mario", "ASD Alfa")).toBe("rossi mario|asd alfa");
  });

  it("normalizza accenti e caratteri speciali", () => {
    expect(norm("Società À  Verde!")).toBe("societa a verde");
    expect(athleteInitial("Rossi Mario")).toBe("r");
    expect(shardLetters("Polisportiva Alfa Beta")).toEqual(["a", "b"]);
    expect(initials("SLANZI Marco")).toBe("SM");
    expect(initials("Dante")).toBe("D");
    expect(initials("")).toBe("?");
  });
});

describe("formato tempi e categorie", () => {
  it("converte i tempi tra stringa e secondi", () => {
    expect(parseTimeSeconds("12:34")).toBe(754);
    expect(parseTimeSeconds("1:02:03")).toBe(3723);
    expect(parseTimeSeconds("00:00:00")).toBeNull();
    expect(parseTimeSeconds("")).toBeNull();
    expect(parseTimeSeconds("abc")).toBeNull();

    expect(formatTimeSeconds(754)).toBe("12:34");
    expect(formatTimeSeconds(3723)).toBe("1:02:03");
    expect(formatTimeSeconds(null)).toBe("—");
    expect(formatTimeSeconds(0)).toBe("—");
  });

  it("formatta piazzamenti e riconosce i podi", () => {
    expect(posLabel("2")).toBe("2°");
    expect(posLabel("NP")).toBe("NP");
    expect(posLabel("")).toBe("—");
    expect(isPodium("1")).toBe(true);
    expect(isPodium("3")).toBe(true);
    expect(isPodium("4")).toBe(false);
    expect(isPodium("NP")).toBe(false);
    expect(isPodium("")).toBe(false);
  });

  it("ordina le categorie FISO", () => {
    expect(classSortOrder("ME")).toBe(10);
    expect(classSortOrder("WE")).toBe(11);
    expect(classSortOrder("W21")).toBe(143);
    expect(classSortOrder("M40")).toBe(180);
    expect(classSortOrder("SCU")).toBe(600);
    expect(classSortOrder("ALTRO")).toBe(950);
  });
});
