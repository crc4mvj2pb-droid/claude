import type { Order } from "@/db/schema";
export const STATUS: Record<Order["status"], string> = { pending: "En attente de paiement", paid: "Payée", preparing: "En préparation", shipped: "Expédiée", delivered: "Livrée", cancelled: "Annulée", refunded: "Remboursée" };
export const dateFr = (d: Date | null) => d?.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Paris" }) ?? "";
