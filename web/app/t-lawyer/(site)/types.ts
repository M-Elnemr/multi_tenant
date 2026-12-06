export type LawyerSite = {
  /** The other lawyers of an office (the owner is the main profile). */
  team?: { key: string; name: string }[];
  displayName: string; title: string; headline: string; bio: string; photoUrl?: string | null; coverUrl?: string | null; barNumber: string; barLevel: string; yearsExperience: number;
  officeAddress: string; officeCity: string; mapUrl: string; phone: string; whatsapp: string; email: string; template: string; bookingEnabled: boolean; slotMinutes: number;
  practiceAreas: { key: string; title: string; description: string; icon: string }[]; languages: string[]; education: { title: string; place: string; year: string }[];
  achievements: { value: string; label: string }[]; testimonials: { name: string; text: string; rating: number }[]; faq: { q: string; a: string }[]; social: Record<string, string>;
  services: { id: string; name: string; description: string; durationMinutes: number; priceMinor: number | null; mode: "OFFICE" | "ONLINE" | "PHONE" }[];
  hours: { weekday: number; start: string; end: string }[];
  /** SEO (V124): the address search engines should index, the directory place, the Google review link. */
  canonicalHost?: string | null; place?: { key: string; nameAr: string; nameEn: string } | null; googleReviewUrl?: string; governorate?: string; listedInDirectory?: boolean;
  /** The office's page in the public directory (elmustashar.net/p/{slug}) when listed. */
  directoryUrl?: string | null;
};
