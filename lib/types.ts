export type Race = {
  id: string;
  date: string; // YYYY-MM-DD
  name: string;
  place: string;
  province: string;
  region: string;
  organo: string; // FISO delegation / regional committee code (AA, PU, VE, ...)
  disciplines: string[];
  interest: string;
  level: string; // "M" | "4" | "3" | "2" | "1" | ""
  school: boolean;
  hasResults: boolean;
  relay: boolean;
  status: string;
  lat: number | null;
  lng: number | null;
  geo: "place" | "area" | "province" | null;
  endDate?: string; // last day of a multi-day event
  entriesOpen?: string; // YYYY-MM-DD, online entries opening date (FISO)
  entriesClose?: string; // YYYY-MM-DD, online entries closing date (FISO)
  entriesStatus?: string; // "aperte" | "chiuse" | "non-attive"
};

export type ResultEntry = {
  pos: string | null;
  code: string | null;
  time: string;
  name: string;
  club: string;
};

export type ResultClass = {
  name: string;
  entries: ResultEntry[];
};

export type RaceResults = {
  available: boolean;
  classes: ResultClass[];
  total: number;
};
