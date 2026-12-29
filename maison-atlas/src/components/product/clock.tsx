"use client";
import { useEffect, useState } from "react";
/** « En ce moment, il y est 17:02 » : relie l'heure du parfum à l'heure réelle de la ville. */
export function Clock({ timezone }: { timezone: string }) {
  const [t, set] = useState<string | null>(null);
  useEffect(() => {
    const f = () => { try { set(new Intl.DateTimeFormat("fr-FR", { timeZone: timezone, hour: "2-digit", minute: "2-digit" }).format(new Date())); } catch { set(null); } };
    f(); const i = setInterval(f, 15000); return () => clearInterval(i);
  }, [timezone]);
  return <span className="num transition-opacity duration-700" style={{ opacity: t ? 1 : 0 }}>En ce moment, il y est {t ?? "00:00"}.</span>;
}
