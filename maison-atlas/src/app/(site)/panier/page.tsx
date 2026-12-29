import type { Metadata } from "next";
import { CartPage } from "@/components/cart-page";
import { Page } from "@/components/page";
export const metadata: Metadata = { title: "Panier", robots: { index: false } };
export default function Panier() { return <Page title="Panier"><CartPage /></Page>; }
