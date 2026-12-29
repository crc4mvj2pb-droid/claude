"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { sendBatch } from "@/actions/admin";
export function SendCampaign({ id, count, resume }: { id: number; count: number; resume: boolean }) {
  const r = useRouter(), [msg, setMsg] = useState(""), [busy, setBusy] = useState(false), [sure, setSure] = useState(false);
  const go = async () => {
    setBusy(true);
    try { for (;;) { const s = await sendBatch(id); if (s.error) { setMsg(s.error); break; } setMsg(`${s.sent} envoyés, ${s.failed} en échec.`); if (s.done) break; } } catch { setMsg("Envoi interrompu. Vous pouvez le reprendre, personne ne recevra la lettre deux fois."); }
    setBusy(false); r.refresh();
  };
  return <div className="grid justify-items-start gap-4"><label className="flex gap-3"><input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} className="mt-1.5 size-4 accent-current" />Envoyer à {count} abonné{count > 1 ? "s" : ""} confirmé{count > 1 ? "s" : ""}. L'envoi est définitif.</label><button className="btn" disabled={!sure || busy || !count} onClick={go}>{busy ? "Envoi en cours…" : resume ? "Reprendre l'envoi" : "Envoyer la lettre"}</button><p role="status">{msg}</p></div>;
}
