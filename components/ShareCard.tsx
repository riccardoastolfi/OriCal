"use client";

import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import type { AthleteIdentity, AthleteStats } from "@/lib/athlete";

export type ShareThemeKey = "light" | "orange" | "night";

type Theme = {
  label: string;
  bg: string;
  ink: string;
  sub: string;
  panel: string;
  panelBorder: string;
  brandBg: string;
  brandNeedle: string;
};

export const SHARE_THEMES: Record<ShareThemeKey, Theme> = {
  light: {
    label: "Chiaro",
    bg: "#ffffff",
    ink: "#18181b",
    sub: "#71717a",
    panel: "#f6f6f5",
    panelBorder: "#e7e7e5",
    brandBg: "#fc4c02",
    brandNeedle: "#ffffff",
  },
  orange: {
    label: "Arancione",
    bg: "#fc4c02",
    ink: "#ffffff",
    sub: "rgba(255,255,255,0.82)",
    panel: "rgba(255,255,255,0.12)",
    panelBorder: "rgba(255,255,255,0.28)",
    brandBg: "#ffffff",
    brandNeedle: "#fc4c02",
  },
  night: {
    label: "Scuro",
    bg: "#141416",
    ink: "#ffffff",
    sub: "#a1a1aa",
    panel: "rgba(255,255,255,0.06)",
    panelBorder: "rgba(255,255,255,0.14)",
    brandBg: "#fc4c02",
    brandNeedle: "#ffffff",
  },
};

type SharePayload = {
  name: string;
  club: string;
  initials: string;
  total: number;
  wins: number;
  podiums: number;
  top10: number;
  podiumRate: number;
  seasons: number;
  favDiscipline: string;
  favRegion: string;
};

type Props = {
  athlete: AthleteIdentity;
  stats: AthleteStats;
  initials: string;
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

  // Flat background
  ctx.fillStyle = theme.bg;
  ctx.fillRect(0, 0, 360, 450);

  // Brand row
  roundedPath(ctx, 24, 20, 26, 26, 7);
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
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.fillStyle = theme.ink;
  ctx.font = `700 17px ${FONT}`;
  ctx.fillText("OriCal", 57, 34);
  ctx.textAlign = "right";
  ctx.font = `600 8px ${FONT}`;
  ctx.fillStyle = theme.sub;
  ctx.fillText("PROFILO ATLETA", 336, 34);

  // Avatar
  ctx.beginPath();
  ctx.arc(180, 102, 34, 0, Math.PI * 2);
  ctx.fillStyle = theme.panel;
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = theme.panelBorder;
  ctx.stroke();
  ctx.fillStyle = theme.ink;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `700 25px ${FONT}`;
  ctx.fillText(p.initials, 180, 104);

  // Name + club
  ctx.fillStyle = theme.ink;
  ctx.font = `700 ${fitText(ctx, p.name, 300, 26, 700, 14)}px ${FONT}`;
  ctx.fillText(p.name, 180, 158, 312);
  if (p.club) {
    ctx.fillStyle = theme.sub;
    ctx.font = `500 ${fitText(ctx, p.club, 300, 11, 500, 8)}px ${FONT}`;
    ctx.fillText(p.club, 180, 180, 312);
  }

  // Stats grid (3 x 2)
  const cells: [string, string][] = [
    [String(p.total), "GARE"],
    [String(p.podiums), "PODI"],
    [String(p.wins), "VITTORIE"],
    [String(p.top10), "TOP 10"],
    [`${p.podiumRate}%`, "% PODI"],
    [String(p.seasons), "STAGIONI"],
  ];
  const bw = 100;
  const bh = 60;
  const gap = 6;
  cells.forEach(([value, label], i) => {
    const col = i % 3;
    const row = Math.floor(i / 3);
    const x = 24 + col * (bw + gap);
    const y = 204 + row * (bh + gap);
    roundedPath(ctx, x, y, bw, bh, 9);
    ctx.fillStyle = theme.panel;
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = theme.panelBorder;
    ctx.stroke();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = theme.ink;
    ctx.font = `700 22px ${FONT}`;
    ctx.fillText(value, x + bw / 2, y + 23, bw - 10);
    ctx.fillStyle = theme.sub;
    ctx.font = `600 7.5px ${FONT}`;
    ctx.fillText(label, x + bw / 2, y + 44, bw - 8);
  });

  // Discipline + region line
  const info = [p.favDiscipline, p.favRegion].filter(Boolean).join(" · ");
  ctx.fillStyle = theme.sub;
  ctx.font = `500 ${fitText(ctx, info, 280, 10, 500, 8)}px ${FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(info, 180, 356, 290);

  // Footer
  ctx.strokeStyle = theme.panelBorder;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(24, 398);
  ctx.lineTo(336, 398);
  ctx.stroke();
  ctx.fillStyle = theme.sub;
  ctx.font = `500 9px ${FONT}`;
  ctx.fillText("Fatto con OriCal · orical.vercel.app", 180, 422);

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
  profileUrl,
  onShare,
  onClose,
}: Props) {
  const [themeKey, setThemeKey] = useState<ShareThemeKey>("light");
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
      total: stats.total,
      wins: stats.wins,
      podiums: stats.podiums,
      top10: stats.top10,
      podiumRate: stats.podiumRate,
      seasons: stats.seasons,
      favDiscipline,
      favRegion,
    }),
    [athlete, athleteInitials, favDiscipline, favRegion, stats],
  );

  const shareText = useMemo(
    () =>
      [
        "Il mio profilo OriCal",
        `${athlete.name}${athlete.club ? ` · ${athlete.club}` : ""}`,
        `${stats.total} gare · ${stats.wins} vittorie · ${stats.podiums} podi · ${stats.top10} Top 10`,
        `${favDiscipline} · ${favRegion}`,
      ].join("\n"),
    [athlete, favDiscipline, favRegion, stats],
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
    setMsg("Immagine scaricata.");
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
          setMsg("Condivisione aperta.");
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
      setMsg("Testo copiato.");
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
            ×
          </button>
        </div>

        <div className={`share-preview theme-${themeKey}`}>
          <div className="share-card">
            <div className="sc-brand">
              <span className="sc-logo" aria-hidden="true" />
              <span className="sc-brand-name">OriCal</span>
              <span className="sc-brand-tag">Profilo atleta</span>
            </div>
            <div className="sc-avatar">{athleteInitials}</div>
            <div className="sc-name">{athlete.name}</div>
            {athlete.club && <div className="sc-club">{athlete.club}</div>}
            <div className="sc-grid">
              <div>
                <b>{stats.total}</b>
                <small>Gare</small>
              </div>
              <div>
                <b>{stats.podiums}</b>
                <small>Podi</small>
              </div>
              <div>
                <b>{stats.wins}</b>
                <small>Vittorie</small>
              </div>
              <div>
                <b>{stats.top10}</b>
                <small>Top 10</small>
              </div>
              <div>
                <b>{stats.podiumRate}%</b>
                <small>% podi</small>
              </div>
              <div>
                <b>{stats.seasons}</b>
                <small>Stagioni</small>
              </div>
            </div>
            <div className="sc-info">
              {favDiscipline} · {favRegion}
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
            Condividi
          </button>
          <button type="button" className="btn-outline" onClick={downloadImage}>
            Scarica immagine
          </button>
          <button type="button" className="btn-outline" onClick={copyText}>
            Copia testo
          </button>
        </div>
        {msg && <p className="share-msg">{msg}</p>}
        <p className="share-hint">Immagine 1080×1350 (formato storie) con le tue statistiche.</p>
      </div>
    </div>,
    document.body,
  );
}
