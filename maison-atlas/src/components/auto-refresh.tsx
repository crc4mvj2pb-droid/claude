"use client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
export function AutoRefresh() { const r = useRouter(); useEffect(() => { let n = 0; const i = setInterval(() => { if (n++ > 20) clearInterval(i); else r.refresh(); }, 4000); return () => clearInterval(i); }, [r]); return null; }
