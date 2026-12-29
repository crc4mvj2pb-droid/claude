import Link from "next/link";
import { Header } from "@/components/site/chrome";
export default function NotFound() { return <><Header /><main id="contenu" className="page"><div className="page-head"><h1>Cette page n&apos;existe pas</h1><p className="lede muted">Le projet a peut-être été supprimé, ou il appartient à un autre compte.</p><p className="row"><Link href="/" className="btn btn-dark">Retour à l&apos;accueil</Link><Link href="/espace" className="btn btn-line">Mes projets</Link></p></div></main></>; }
