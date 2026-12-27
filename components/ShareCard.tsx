"use client";

import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import type { AthleteIdentity, AthleteStats } from "@/lib/athlete";

export type ShareThemeKey = "orange" | "night" | "forest";

type Theme = {
  label: string;
  bg: [string, string, string];
  ink: string;
  sub: string;
  panel: string;
  panelBorder: string;
  bar: string;
  brandBg: string;
  brandNeedle: string;
  ring: string;
};

export const SHARE_THEMES: Record<ShareThemeKey, Theme> = {
  orange: {
    label: "Arancione",
    bg: ["#ff8a4c", "#fc4c02", "#d93d00"],
    ink: "#ffffff",
    sub: "rgba(255,255,255,0.85)",
    panel: "rgba(255,255,255,0.17)",
    panelBorder: "rgba(255,255,255,0.28)",
    bar: "#ffffff",
    brandBg: "#ffffff",
    brandNeedle: "#fc4c02",
    ring: "rgba(255,255,255,0.55)",
  },
  night: {
    label: "Notte",
    bg: ["#1e3a5f", "#0f172a", "#020617"],
    ink: "#ffffff",
    sub: "rgba(255,255,255,0.72)",
    panel: "rgba(255,255,255,0.09)",
    panelBorder: "rgba(255,255,255,0.16)",
    bar: "#ff7a3d",
    brandBg: "#fc4c02",
    brandNeedle: "#ffffff",
    ring: "rgba(255,255,255,0.4)",
  },
  forest: {
    label: "Bosco",
    bg: ["#2f9e44", "#15803d", "#0f4c26"],
    ink: "#ffffff",
    sub: "rgba(255,255,255,0.8)",
    panel: "rgba(255,255,255,0.14)",
    panelBorder: "rgba(255,255,255,0.24)",
    bar: "#fde047",
    brandBg: "#fde047",
    brandNeedle: "#15803d",
    ring: "rgba(255,255,255,0.5)",
  },
};

type SharePayload = {
  name: string;
  club: string;
  initials: string;
  levelIndex: number;
  levelName: string;
  xp: number;
  nextXp: number | null;
  progress: number;
  total: number;
  wins: number;
  podiums: number;
  top10: number;
  podiumRate: number;
  seasons: number;
  currentStreak: number;
  favDiscipline: string;
  favRegion: string;
  badgesUnlocked: number;
  badgesTotal: number;
};

type Props = {
  athlete: AthleteIdentity;
  stats: AthleteStats;
  initials: string;
  badgesUnlocked: number;
  badgesTotal: number;
  profileUrl: string;
  onShare: (text: string, url: string) => void;
  onClose: () => void;
};

const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';

function roundedPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function fitText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  startPx: number,
  weight: number,
  minPx = 8,
): number {
  let px = startPx;
  for (;;) {
    ctx.font = `${weight} ${px}px ${FONT}`;
    if (px <= minPx || ctx.measureText(text).width <= maxWidth) return px;
    px -= 0.5;
  }
}

/** Draw the shareable story card (360x450 design units, rendered at 3x = 1080x1350). */
export function drawShareCard(canvas: HTMLCanvasElement, theme: Theme, p: SharePayload) {
  const W = 1080;
  const H = 1350;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.save();
  ctx.scale(W / 360, H / 450);

  // Background gradient
  const grad = ctx.createLinearGradient(0, 0, 360, 450);
  grad.addColorStop(0, theme.bg[0]);
  grad.addColorStop(0.55, theme.bg[1]);
  grad.addColorStop(1, theme.bg[2]);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 360, 450);

  // Decorative circles
  ctx.fillStyle = "rgba(255,255,255,0.08)";
  ctx.beginPath();
  ctx.arc(330, 26, 86, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(8, 386, 96, 0, Math.PI * 2);
  ctx.fill();

  // Confetti pieces
  const confetti: [number, number, number, string, number][] = [
    [28, 74, 7, "#ffd23f", 0.4],
    [332, 84, 6, "#ffffff", 0.5],
    [48, 150, 5, "#22c55e", 0.35],
    [318, 164, 6, "#ffd23f", 0.5],
    [22, 232, 5, "#ffffff", 0.35],
    [336, 246, 5, "#ec4899", 0.4],
    [58, 306, 4, "#ffd23f", 0.35],
    [306, 318, 5, "#7dd3fc", 0.45],
    [18, 420, 6, "#ffd23f", 0.35],
    [340, 408, 5, "#ffffff", 0.35],
  ];
  for (const [cx, cy, r, color, alpha] of confetti) {
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate((cx % 7) * 0.3);
    ctx.fillRect(-r, -r / 2, r * 2, r);
    ctx.restore();
  }
  ctx.globalAlpha = 1;

  // Brand row
  roundedPath(ctx, 24, 20, 26, 26, 8);
  ctx.fillStyle = theme.brandBg;
  ctx.fill();
  ctx.fillStyle = theme.brandNeedle;
  ctx.beginPath();
  ctx.moveTo(37, 24);
  ctx.lineTo(42, 39);
  ctx.lineTo(37, 35);
  ctx.lineTo(32, 39);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = theme.ink;
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.font = `800 17px ${FONT}`;
  ctx.fillText("OriCal", 57, 34);
  ctx.textAlign = "right";
  ctx.font = `700 8.5px ${FONT}`;
  ctx.fillStyle = theme.sub;
  ctx.fillText("PROFILO ATLETA", 336, 34);

  // Avatar
  ctx.beginPath();
  ctx.arc(180, 102, 37, 0, Math.PI * 2);
  ctx.fillStyle = theme.panel;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = theme.ring;
  ctx.stroke();
  ctx.fillStyle = theme.ink;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `800 28px ${FONT}`;
  ctx.fillText(p.initials, 180, 104);

  // Name + club
  ctx.fillStyle = theme.ink;
  ctx.font = `800 ${fitText(ctx, p.name, 312, 28, 800, 15)}px ${FONT}`;
  ctx.fillText(p.name, 180, 160, 312);
  if (p.club) {
    ctx.fillStyle = theme.sub;
    ctx.font = `600 ${fitText(ctx, p.club, 312, 11.5, 600, 8)}px ${FONT}`;
    ctx.fillText(p.club, 180, 181, 312);
  }

  // Level pill
  const levelText = `Lv. ${p.levelIndex} · ${p.levelName}`;
  ctx.font = `700 11.5px ${FONT}`;
  const pillW = Math.min(312, ctx.measureText(levelText).width + 30);
  roundedPath(ctx, 180 - pillW / 2, 197, pillW, 26, 13);
  ctx.fillStyle = theme.panel;
  ctx.fill();
  ctx.lineWidth = 1;
  ctx.strokeStyle = theme.panelBorder;
  ctx.stroke();
  ctx.fillStyle = theme.ink;
  ctx.font = `700 ${fitText(ctx, levelText, 290, 11.5, 700, 9)}px ${FONT}`;
  ctx.fillText(levelText, 180, 211, 296);

  // XP bar
  roundedPath(ctx, 60, 236, 240, 7, 3.5);
  ctx.fillStyle = "rgba(255,255,255,0.25)";
  ctx.fill();
  const barW = Math.max(5, (240 * Math.max(0, Math.min(100, p.progress))) / 100);
  roundedPath(ctx, 60, 236, barW, 7, 3.5);
  ctx.fillStyle = theme.bar;
  ctx.fill();
  ctx.font = `700 9px ${FONT}`;
  ctx.fillStyle = theme.sub;
  ctx.textAlign = "left";
  ctx.fillText(`${p.xp} XP`, 60, 253);
  ctx.textAlign = "right";
  ctx.fillText(p.nextXp != null ? `Prossimo livello: ${p.nextXp} XP` : "Livello massimo", 300, 253);

  // Stats grid (3 x 2)
  const cells: [string, string][] = [
    [String(p.total), "GARE"],
    [String(p.wins), "VITTORIE"],
    [String(p.podiums), "PODI"],
    [String(p.top10), "TOP 10"],
    [`${p.podiumRate}%`, "% PODI"],
    [String(p.seasons), "STAGIONI"],
  ];
  const bw = 96;
  const bh = 54;
  const gap = 8;
  cells.forEach(([value, label], i) => {
    const col = i % 3;
    const row = Math.floor(i / 3);
    const x = 24 + col * (bw + gap);
    const y = 268 + row * (bh + gap);
    roundedPath(ctx, x, y, bw, bh, 12);
    ctx.fillStyle = theme.panel;
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = theme.panelBorder;
    ctx.stroke();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = theme.ink;
    ctx.font = `800 23px ${FONT}`;
    ctx.fillText(value, x + bw / 2, y + 22, bw - 10);
    ctx.fillStyle = theme.sub;
    ctx.font = `700 8px ${FONT}`;
    ctx.fillText(label, x + bw / 2, y + 42, bw - 8);
  });

  // Highlight strip
  roundedPath(ctx, 24, 396, 312, 28, 14);
  ctx.fillStyle = theme.panel;
  ctx.fill();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = theme.ink;
  const streakLabel = p.currentStreak === 1 ? "1 stagione di fila" : `${p.currentStreak} stagioni di fila`;
  const highlight = `${streakLabel} · ${p.badgesUnlocked}/${p.badgesTotal} obiettivi`;
  ctx.font = `700 ${fitText(ctx, highlight, 286, 11.5, 700, 9)}px ${FONT}`;
  ctx.fillText(highlight, 180, 410, 290);

  // Footer
  ctx.font = `600 9px ${FONT}`;
  ctx.fillStyle = theme.sub;
  ctx.fillText("Fatto con OriCal · orical.vercel.app", 180, 438);

  ctx.restore();
}

function slugify(name: string) {
  return name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40) || "atleta";
}

export default function ShareCard({
  athlete,
  stats,
  initials: athleteInitials,
  badgesUnlocked,
  badgesTotal,
  profileUrl,
  onShare,
  onClose,
}: Props) {
  const [themeKey, setThemeKey] = useState<ShareThemeKey>("orange");
  const [msg, setMsg] = useState<string | null>(null);
  const theme = SHARE_THEMES[themeKey];
  const favDiscipline = stats.disciplines[0]?.name ?? "C-O";
  const favRegion = stats.favoriteRegion?.name ?? "—";

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const payload: SharePayload = useMemo(
    () => ({
      name: athlete.name,
      club: athlete.club,
      initials: athleteInitials,
      levelIndex: stats.level.index,
      levelName: stats.level.name,
      xp: stats.xp,
      nextXp: stats.level.nextXp,
      progress: stats.level.progress,
      total: stats.total,
      wins: stats.wins,
      podiums: stats.podiums,
      top10: stats.top10,
      podiumRate: stats.podiumRate,
      seasons: stats.seasons,
      currentStreak: stats.currentStreak,
      favDiscipline,
      favRegion,
      badgesUnlocked,
      badgesTotal,
    }),
    [athlete, athleteInitials, favDiscipline, favRegion, badgesTotal, badgesUnlocked, stats],
  );

  const shareText = useMemo(
    () =>
      [
        "🧭 Il mio profilo OriCal",
        `${athlete.name}${athlete.club ? ` · ${athlete.club}` : ""}`,
        `Lv. ${stats.level.index} · ${stats.level.name} (${stats.xp} XP)`,
        `🏁 ${stats.total} gare · 🏆 ${stats.wins} vittorie · 🥉 ${stats.podiums} podi · 🎯 ${stats.top10} Top 10`,
        `🔥 ${stats.currentStreak === 1 ? "1 stagione" : `${stats.currentStreak} stagioni`} di fila · 🧭 ${favDiscipline} · 🗺️ ${favRegion}`,
        `🏅 ${badgesUnlocked}/${badgesTotal} obiettivi sbloccati`,
      ].join("\n"),
    [athlete, badgesTotal, badgesUnlocked, favDiscipline, favRegion, stats],
  );

  const makeCanvas = () => {
    const canvas = document.createElement("canvas");
    drawShareCard(canvas, theme, payload);
    return canvas;
  };

  const canvasBlob = (canvas: HTMLCanvasElement) =>
    new Promise<Blob | null>((resolve) => canvas.toBlob((blob) => resolve(blob), "image/png"));

  const downloadImage = async () => {
    const blob = await canvasBlob(makeCanvas());
    if (!blob) {
      setMsg("Immagine non creata, riprova.");
      return;
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `orical-${slugify(athlete.name)}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 2000);
    setMsg("Immagine scaricata! Ora puoi condividerla.");
  };

  const shareImage = async () => {
    const nav = navigator as Navigator & {
      canShare?: (data: ShareData) => boolean;
      share?: (data: ShareData) => Promise<void>;
    };
    const blob = await canvasBlob(makeCanvas());
    if (blob && nav.share && nav.canShare) {
      const file = new File([blob], `orical-${slugify(athlete.name)}.png`, { type: "image/png" });
      try {
        if (nav.canShare({ files: [file] })) {
          await nav.share({ files: [file], title: "OriCal", text: shareText });
          setMsg("Condivisione aperta!");
          return;
        }
      } catch (err) {
        if ((err as { name?: string } | null)?.name === "AbortError") return;
      }
    }
    onShare(shareText, profileUrl);
  };

  const copyText = async () => {
    try {
      await navigator.clipboard.writeText(`${shareText}\n${profileUrl}`);
      setMsg("Testo copiato! Incollalo in una chat o nelle storie.");
    } catch {
      setMsg("Copia non riuscita.");
    }
  };

  if (typeof document === "undefined") return null;

  return createPortal(
    <div className="share-backdrop" onClick={onClose} role="presentation">
      <div
        className="share-sheet"
        role="dialog"
        aria-modal="true"
        aria-label="Condividi il profilo"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="share-head">
          <h3>Condividi i tuoi numeri</h3>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Chiudi">
            ✕
          </button>
        </div>

        <div className={`share-preview theme-${themeKey}`}>
          <div className="share-card">
            <img src="/gifs/confetti.gif" alt="" className="share-gif-confetti" aria-hidden="true" />
            <div className="sc-brand">
              <img src="/gifs/compass.gif" alt="" width={22} height={22} className="sc-logo" />
              <span className="sc-brand-name">OriCal</span>
              <span className="sc-brand-tag">PROFILO ATLETA</span>
            </div>
            <div className="sc-avatar">{athleteInitials}</div>
            <div className="sc-name">{athlete.name}</div>
            {athlete.club && <div className="sc-club">{athlete.club}</div>}
            <div className="sc-level">
              Lv. {stats.level.index} · {stats.level.name}
            </div>
            <div className="sc-xp">
              <div className="sc-xp-bar">
                <div className="sc-xp-fill" style={{ width: `${stats.level.progress}%` }} />
              </div>
              <div className="sc-xp-labels">
                <span>{stats.xp} XP</span>
                <span>{stats.level.nextXp != null ? `Prossimo: ${stats.level.nextXp} XP` : "Livello massimo"}</span>
              </div>
            </div>
            <div className="sc-grid">
              <div>
                <b>{stats.total}</b>
                <small>GARE</small>
              </div>
              <div>
                <b>{stats.wins}</b>
                <small>VITTORIE</small>
              </div>
              <div>
                <b>{stats.podiums}</b>
                <small>PODI</small>
              </div>
              <div>
                <b>{stats.top10}</b>
                <small>TOP 10</small>
              </div>
              <div>
                <b>{stats.podiumRate}%</b>
                <small>% PODI</small>
              </div>
              <div>
                <b>{stats.seasons}</b>
                <small>STAGIONI</small>
              </div>
            </div>
            <div className="sc-highlight">
              <img src="/gifs/flame.gif" alt="" width={20} height={20} aria-hidden="true" />
              <span>
                {stats.currentStreak === 1 ? "1 stagione" : `${stats.currentStreak} stagioni`} di fila · {badgesUnlocked}/
                {badgesTotal} obiettivi
              </span>
              {stats.wins > 0 && (
                <img src="/gifs/medal.gif" alt="" width={22} height={22} className="sc-medal" aria-hidden="true" />
              )}
            </div>
            <div className="sc-footer">Fatto con OriCal · orical.vercel.app</div>
          </div>
        </div>

        <div className="share-themes" role="group" aria-label="Colore della card">
          {(Object.keys(SHARE_THEMES) as ShareThemeKey[]).map((key) => (
            <button
              key={key}
              type="button"
              className={`share-theme-btn${themeKey === key ? " active" : ""}`}
              onClick={() => setThemeKey(key)}
            >
              <span className={`share-theme-dot theme-${key}`} />
              {SHARE_THEMES[key].label}
            </button>
          ))}
        </div>

        <div className="share-actions">
          <button type="button" className="btn-primary" onClick={shareImage}>
            ⤴ Condividi
          </button>
          <button type="button" className="btn-outline" onClick={downloadImage}>
            ⬇ Scarica immagine
          </button>
          <button type="button" className="btn-outline" onClick={copyText}>
            ⧉ Copia testo
          </button>
        </div>
        {msg && <p className="share-msg">{msg}</p>}
        <p className="share-hint">Immagine 1080×1350 (formato storie) con livello, statistiche e obiettivi.</p>
      </div>
    </div>,
    document.body,
  );
}
