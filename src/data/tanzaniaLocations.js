/**
 * Tanzania administrative locations — single source of truth.
 *
 * Hierarchy (future-ready):
 *   Tanzania → Region (mkoa) → District (wilaya) → Ward (kata, not in UI yet)
 *
 * Source:
 * - United Republic of Tanzania, 31 regions (26 mainland + 5 Zanzibar).
 * - District/council list compiled from Wikipedia "Districts of Tanzania"
 *   (citing NBS 2016 estimates, TAMISEMI 2021: 184 councils) with established
 *   later splits that are in current administrative use:
 *   - Songwe Region (created 2016 from Mbeya)
 *   - Meru District (Arusha; formerly Arumeru)
 *   - Pwani: Kibiti District (created from Rufiji)
 *   - Mjini Magharibi: Magharibi A and Magharibi B (West District split)
 * - Dar es Salaam municipal names match existing PUJU listings
 *   (Ilala, Kinondoni, Temeke, Kigamboni, Ubungo).
 * - Mwanza City is stored as Nyamagana to match existing PUJU listings.
 *
 * As of: 2026-08-29
 */

export const TANZANIA_LOCATION_SOURCE = {
  country: "Tanzania",
  asOf: "2026-08-29",
  levels: ["region", "district", "ward"],
  primary:
    "Wikipedia: Districts of Tanzania (NBS 2016; TAMISEMI 2021 council count), plus established post-2015 district splits in current use",
};

/** region → district names. Wards can be attached later without changing this shape. */
export const TANZANIA_LOCATIONS = {
  Arusha: [
    "Arusha City",
    "Arusha District",
    "Karatu",
    "Longido",
    "Meru",
    "Monduli",
    "Ngorongoro",
  ],
  "Dar es Salaam": ["Ilala", "Kigamboni", "Kinondoni", "Temeke", "Ubungo"],
  Dodoma: [
    "Bahi",
    "Chamwino",
    "Chemba",
    "Dodoma City",
    "Kondoa District",
    "Kondoa Town",
    "Kongwa",
    "Mpwapwa",
  ],
  Geita: [
    "Bukombe",
    "Chato",
    "Geita District",
    "Geita Town",
    "Mbogwe",
    "Nyang'hwale",
  ],
  Iringa: ["Iringa City", "Iringa District", "Kilolo", "Mafinga Town", "Mufindi"],
  Kagera: [
    "Biharamulo",
    "Bukoba City",
    "Bukoba District",
    "Karagwe",
    "Kyerwa",
    "Missenyi",
    "Muleba",
    "Ngara",
  ],
  "Kaskazini Pemba": ["Micheweni", "Wete"],
  "Kaskazini Unguja": ["Kaskazini A", "Kaskazini B"],
  Katavi: ["Mlele", "Mpanda District", "Mpanda Town", "Mpimbwe", "Nsimbo"],
  Kigoma: [
    "Buhigwe",
    "Kakonko",
    "Kasulu District",
    "Kasulu Town",
    "Kibondo",
    "Kigoma District",
    "Kigoma-Ujiji",
    "Uvinza",
  ],
  Kilimanjaro: ["Hai", "Moshi City", "Moshi District", "Mwanga", "Rombo", "Same", "Siha"],
  "Kusini Pemba": ["Chake Chake", "Mkoani"],
  "Kusini Unguja": ["Kati", "Kusini"],
  Lindi: ["Kilwa", "Lindi City", "Lindi District", "Liwale", "Nachingwea", "Ruangwa"],
  Manyara: [
    "Babati District",
    "Babati Town",
    "Hanang",
    "Kiteto",
    "Mbulu District",
    "Mbulu Town",
    "Simanjiro",
  ],
  Mara: [
    "Bunda District",
    "Bunda Town",
    "Butiama",
    "Musoma City",
    "Musoma District",
    "Rorya",
    "Serengeti",
    "Tarime District",
    "Tarime Town",
  ],
  Mbeya: [
    "Busokelo",
    "Chunya",
    "Kyela",
    "Mbarali",
    "Mbeya City",
    "Mbeya District",
    "Rungwe",
  ],
  "Mjini Magharibi": ["Magharibi A", "Magharibi B", "Mjini"],
  Morogoro: [
    "Gairo",
    "Ifakara Town",
    "Kilombero",
    "Kilosa",
    "Malinyi",
    "Morogoro City",
    "Morogoro District",
    "Mvomero",
    "Ulanga",
  ],
  Mtwara: [
    "Masasi District",
    "Masasi Town",
    "Mtwara City",
    "Mtwara District",
    "Nanyumbu District",
    "Nanyumbu Town",
    "Newala District",
    "Newala Town",
    "Tandahimba",
  ],
  Mwanza: [
    "Buchosa",
    "Ilemela",
    "Kwimba",
    "Magu",
    "Misungwi",
    "Nyamagana",
    "Sengerema",
    "Ukerewe",
  ],
  Njombe: [
    "Ludewa",
    "Makambako Town",
    "Makete",
    "Njombe District",
    "Njombe Town",
    "Wanging'ombe",
  ],
  Pwani: [
    "Bagamoyo",
    "Chalinze",
    "Kibaha District",
    "Kibaha Town",
    "Kibiti",
    "Kisarawe",
    "Mafia",
    "Mkuranga",
    "Rufiji",
  ],
  Rukwa: ["Kalambo", "Nkasi", "Sumbawanga City", "Sumbawanga District"],
  Ruvuma: [
    "Madaba",
    "Mbinga District",
    "Mbinga Town",
    "Namtumbo",
    "Nyasa",
    "Songea City",
    "Songea District",
    "Tunduru",
  ],
  Shinyanga: [
    "Kahama City",
    "Kishapu",
    "Msalala",
    "Shinyanga City",
    "Shinyanga District",
    "Ushetu",
  ],
  Simiyu: [
    "Bariadi District",
    "Bariadi Town",
    "Busega",
    "Itilima",
    "Maswa",
    "Meatu",
  ],
  Singida: [
    "Ikungi",
    "Iramba",
    "Itigi",
    "Manyoni",
    "Mkalama",
    "Singida City",
    "Singida District",
  ],
  Songwe: ["Ileje", "Mbozi", "Momba", "Songwe District", "Tunduma Town"],
  Tabora: [
    "Igunga",
    "Kaliua",
    "Nzega District",
    "Nzega Town",
    "Sikonge",
    "Tabora City",
    "Urambo",
    "Uyui",
  ],
  Tanga: [
    "Bumbuli",
    "Handeni District",
    "Handeni Town",
    "Kilindi",
    "Korogwe District",
    "Korogwe Town",
    "Lushoto",
    "Mkinga",
    "Muheza",
    "Pangani",
    "Tanga City",
  ],
};

/** Optional later: TANZANIA_WARDS[region][district] = ["Ward A", ...] */
export const TANZANIA_WARDS = {};

export default TANZANIA_LOCATIONS;

export function getRegionNames() {
  return Object.keys(TANZANIA_LOCATIONS);
}

export function getDistrictsForRegion(region) {
  return TANZANIA_LOCATIONS[String(region || "")] || [];
}

export function getAllDistrictNames() {
  const names = new Set();
  for (const region of getRegionNames()) {
    for (const district of getDistrictsForRegion(region)) {
      names.add(district);
    }
  }
  return [...names].sort((left, right) => left.localeCompare(right));
}

export function getWardsForDistrict(region, district) {
  const regionWards = TANZANIA_WARDS[String(region || "")];
  if (!regionWards) {
    return [];
  }
  return regionWards[String(district || "")] || [];
}

export function isValidRegion(region) {
  return Object.prototype.hasOwnProperty.call(
    TANZANIA_LOCATIONS,
    String(region || "")
  );
}

export function isValidDistrict(region, district) {
  const name = String(district || "");
  return Boolean(name) && getDistrictsForRegion(region).includes(name);
}

export function isValidLocation(region, district) {
  return isValidRegion(region) && isValidDistrict(region, district);
}

export function nextLocationAfterRegionChange(nextRegion) {
  return {
    region: String(nextRegion || ""),
    district: "",
  };
}

export function listingMatchesLocation(
  house,
  selectedRegion = "",
  selectedDistrict = ""
) {
  const region = String(selectedRegion || "").trim();
  const district = String(selectedDistrict || "").trim();
  const houseRegion = String(house?.region || "").trim();
  const houseDistrict = String(house?.district || "").trim();

  if (region && houseRegion !== region) {
    return false;
  }

  if (district && houseDistrict !== district) {
    return false;
  }

  return true;
}

export function countLocationDataset() {
  const regions = getRegionNames();
  const districts = regions.reduce(
    (total, region) => total + getDistrictsForRegion(region).length,
    0
  );
  return { regions: regions.length, districts };
}
