import { CartProvider } from "@/components/cart";
import { Consent } from "@/components/consent";
import { Footer } from "@/components/footer";
import { Header } from "@/components/header";
import { StageProvider } from "@/components/stage";
import { IS_PRODUCTION } from "@/lib/env";

export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <CartProvider><StageProvider>
      <a href="#contenu" className="fixed top-2 left-2 z-[100] -translate-y-20 bg-ink px-4 py-2 text-ivory focus:translate-y-0">Aller au contenu</a>
      <Header />
      <main id="contenu" className="flex-1">{children}</main>
      <Footer />
      <Consent />
      {!IS_PRODUCTION && <aside aria-label="Environnement" className="pointer-events-none fixed right-0 bottom-0 z-[60] bg-ink/85 px-3 py-1 text-sm text-ivory">Préproduction</aside>}
    </StageProvider></CartProvider>
  );
}
