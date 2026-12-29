export const COMPANY_FIELDS = [
  { key: "legalName", label: "Dénomination sociale", required: true },
  { key: "legalForm", label: "Forme juridique et capital social", required: true },
  { key: "address", label: "Adresse du siège", required: true },
  { key: "registration", label: "Immatriculation (RCS / RNE) et SIRET", required: true },
  { key: "vatNumber", label: "Numéro de TVA intracommunautaire", required: true },
  { key: "director", label: "Directeur ou directrice de la publication", required: true },
  { key: "email", label: "Email du service client", required: true },
  { key: "phone", label: "Téléphone du service client", required: true },
  { key: "host", label: "Hébergeur (nom, adresse, téléphone)", required: true },
  { key: "mediator", label: "Médiateur de la consommation (nom, adresse, site)", required: true },
  { key: "returnAddress", label: "Adresse de retour des colis", required: true },
  { key: "cosmeticsPerson", label: "Personne responsable (règlement CE 1223/2009)", required: true },
  { key: "dpo", label: "Contact données personnelles / DPO", required: false },
] as const;
export type CompanyKey = (typeof COMPANY_FIELDS)[number]["key"];

export const DEFAULTS = {
  company: Object.fromEntries(COMPANY_FIELDS.map((f) => [f.key, ""])) as Record<CompanyKey, string>,
  social: { instagram: "", tiktok: "", pinterest: "" },
  shop: { open: false, vatRate: null as number | null, pricesConfirmed: false, stockConfirmed: false, shippingConfirmed: false, legalValidated: false, photosOfficial: false },
  home: {
    slogan: "The world, captured in a fragrance.",
    cta: "Discover the collection",
    conceptTitle: "Un lieu. Une heure. Une lumière.",
    conceptText: "Chaque parfum MAISON ATLAS retient un instant précis, quelque part dans le monde. Une température, une matière, la couleur de l'air. Six villes, six moments, six fragrances unisexes.",
    philosophyTitle: "Ce que l'on garde d'un voyage n'est jamais une image.",
    philosophyText: "C'est la pierre encore humide sous les pas. Le linge frais d'une chambre d'hôtel. La chaleur d'un toit quand la ville s'allume.\n\nNous composons à partir de ces détails-là. Pas de carte postale : une sensation, assez juste pour vous y ramener.",
    newsletterTitle: "Recevoir la prochaine destination",
    newsletterText: "Une lettre, de temps en temps : une ville, une matière, un article du Journal.",
  },
  pages: {} as Record<string, string>,
};
export type SettingsMap = typeof DEFAULTS;
