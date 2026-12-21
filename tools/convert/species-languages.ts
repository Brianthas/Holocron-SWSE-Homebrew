/**
 * Species whose language is not named after them, read off each species' own "Languages:" text
 * (test/species-languages.test.ts holds every name to it). Every other species' language has the
 * species' name, as the books have it for Talz and Nosaurian; that needs no entry. A species that
 * speaks Basic besides its own language is listed with its own: Basic is one of the trade languages
 * a character chooses from (episode-vii, Languages).
 */
export const SPECIES_LANGUAGES: Record<string, string> = {
  "Advozse": "Advb", "Altiri": "Altirish", "Anarrian": "Anarrese", "Anzati": "Anzat", "Arcona": "Arconese",
  "Arkanian Offshoot": "Arkanian", "Blood Carver": "Batorese", "Bothan": "Bothese", "Cathar": "Catharese",
  "Celegian": "Telepathy", "Chagrian": "Chagri", "Chiss": "Cheunh", "Codru-Ji": "Codruese", "Dashade": "Dashadi",
  "Devaronian": "Devaronese", "Duros": "Durese", "Ewok": "Ewokese", "Felucian": "Felucianese", "Gungan": "Gunganese",
  "Houk": "Houkese", "Human": "Galactic Basic", "Hutt": "Huttese", "Iktotchi": "Iktotchese", "Ishi Tib": "Tibranese",
  "Ithorian": "Ithorese", "Kerkoiden": "Kerkoidese", "Khil": "Khilese", "Killik": "Sy Bisti", "Kissai": "Sith",
  "Klatooinian": "Huttese", "Krevaaki": "Dromnyr", "Lugubraa": "Lugubraal", "Lurmen": "Lurmese",
  "Mantellian Savrip": "Savrip", "Massassi": "Sith", "Miraluka": "Miralukese", "Mon Calamari": "Mon Calamarian",
  "Mrlssi": "Mrlsstese", "Nagai": "Nagaian", "Nautolan": "Nautila", "Nelvaanian": "Nelvaanese", "Noghri": "Honoghran",
  "Pau'an": "Utapese", "Polis Massan": "Massan", "Quarren": "Quarrenese", "Republic Clone": "Galactic Basic",
  "Rodian": "Rodese", "Skakoan": "Skakoverbal", "Sluissi": "Sluissese", "Sorcerer of Rhand": "Galactic Basic",
  "Squib": "Squibbian", "Ssi-Ruuk": "Ssi-Ruuvi", "Sullustan": "Sullustese", "Taung": "Mando'a", "Thakwaash": "Thakwaashi",
  "Togruta": "Togruti", "Trandoshan": "Dosh", "Twi'lek": "Ryl", "Umbaran": "Umbarese", "Utai": "Utapese",
  "Vultan": "Dromnyr", "Vurk": "Semblan", "Weequay": "Sriluurian", "Wookiee": "Shyriiwook", "Yevetha": "Yevethan",
  "Yuzzem": "Yuzz", "Zeltron": "Galactic Basic", "Zygerrian": "Galactic Basic",
};

/** A species' language, or "" when it is named after the species. A variant ("Umbaran (...)") has its species'. */
export const languageOf = (species: string): string => SPECIES_LANGUAGES[species.replace(/ \(.*\)$/, "")] ?? "";
