import {
  MODERATION_STATUSES,
  TEXT_MODERATION_CATEGORIES,
  createModerationResult,
} from "./result.js";

const PROPERTY_TYPES = [
  "single room",
  "self contained",
  "apartment",
  "business premises",
];

const LOCATION_CONTEXT =
  /\b(near|nearby|next to|close to|opposite|behind|beside|around|along|karibu( na)?|kando ya|mbele ya|nyuma ya|in front of|adjacent to|walking distance|minutes? from|opposite the)\b/;

const LANDMARK_ALLOW_PHRASES = [
  "government offices",
  "government office",
  "government hospital",
  "government school",
  "ofisi za serikali",
  "ofisi ya serikali",
  "hospitali ya serikali",
  "shule ya serikali",
  "municipal office",
  "municipal building",
  "city council",
  "halmashauri",
  "police station",
  "kituo cha polisi",
  "presidents office",
  "president s office",
  "ofisi ya rais",
];

const PROPERTY_SIGNALS =
  /\b(house|nyumba|home|apartment|fleti|flat|room|chumba|rooms|rent|rental|kodi|kodisha|tenant|self contained|single room|business premises|plot|kiwanja|bedroom|bathroom|bathrooms|parking|landlord|mwenye nyumba|mpangaji|studio|maisonette|villa|office space|eneo la biashara)\b/;

const CATEGORY_RULES = [
  {
    category: TEXT_MODERATION_CATEGORIES.SEXUAL,
    patterns: [
      /\b(porn|pornography|xxx|onlyfans|escort|hookup|hook up|sex worker|sexual services|adult video|nude photos?|naked girls?|brothel|ukahaba|malaya|ngono wazi|ponografia)\b/,
      /\b(sex\s+(for\s+sale|work|chat|tape|video)|erotic\s+massage)\b/,
    ],
  },
  {
    category: TEXT_MODERATION_CATEGORIES.HATE,
    patterns: [
      /\b(kill all|death to|ethnic cleansing|hate speech|racial slur|ubaguzi wa kabila|chuki dhidi ya)\b/,
      /\b(go back to your (country|tribe)|subhuman)\b/,
    ],
  },
  {
    category: TEXT_MODERATION_CATEGORIES.VIOLENCE,
    patterns: [
      /\b(beheading|torture room|murder for hire|kill him|kill her|bloodbath|mass shooting)\b/,
      /\b(nitakuchinja|nitakuua)\b/,
    ],
  },
  {
    category: TEXT_MODERATION_CATEGORIES.DRUGS,
    patterns: [
      /\b(cocaine|heroin|meth|cannabis farm|sell weed|drug den|bangi kwa mauzo|kokeini|heoin|heorini)\b/,
      /\b(grow\s+(weed|marijuana|cannabis)|drug\s+trafficking)\b/,
    ],
  },
  {
    category: TEXT_MODERATION_CATEGORIES.WEAPONS,
    patterns: [
      /\b(ak-?47|assault rifle|sell guns?|firearms? for sale|silaha zinauzwa|bunduki inauzwa)\b/,
      /\b(buy\s+a\s+(gun|pistol|rifle)|weapon\s+cache)\b/,
    ],
  },
  {
    category: TEXT_MODERATION_CATEGORIES.GAMBLING,
    patterns: [
      /\b(this (house|room) is a (casino|betting shop)|illegal gambling den|kamari ya kinyume)\b/,
      /\b(online casino here|sports betting shop inside)\b/,
    ],
  },
  {
    category: TEXT_MODERATION_CATEGORIES.SCAM,
    patterns: [
      /\b(send (money|hela|tsh|tzs).{0,40}(before viewing|to reserve|to confirm))\b/,
      /\b(tuma (hela|pesa).{0,40}(kabla ya kuona|kuweka nafasi))\b/,
      /\b(western union|congratulations you won|processing fee for (this )?house|pay now to book sight unseen)\b/,
      /\b(agent fee required before (you can )?see (the )?house)\b/,
    ],
  },
  {
    category: TEXT_MODERATION_CATEGORIES.SPAM,
    patterns: [
        /\b(click here|follow my (telegram|instagram)|cheap cheap cheap)\b/,
        /\b(t\.me|bit\.ly)\b/,
      /(.)\1{9,}/,
    ],
  },
  {
    category: TEXT_MODERATION_CATEGORIES.POLITICAL,
    patterns: [
      /\bvot(e|ing) for\b/,
      /\bpiga kura\b/,
      /\b(campaign (rally|headquarters|office)|political party|party propaganda)\b/,
      /\b(elect (me|us|him|her)|join (ccm|chadema|act wazalendo))\b/,
      /\b(down with (the )?(government|president)|raise (the )?revolution)\b/,
      /\bthis house is (a |for )?(ccm|chadema|act) (only|members|campaign)\b/,
    ],
  },
  {
    category: TEXT_MODERATION_CATEGORIES.UNRELATED_ADS,
    patterns: [
      /\b(iphone|samsung galaxy|macbook|laptop)\b.{0,20}\b(for sale|inauzwa)\b/,
      /\b(toyota|nissan|premio|honda fit|car|gari)\b.{0,20}\b(for sale|inauzwa)\b/,
      /\b(clothes|viatu|shoes) (for sale|vinauzwa|inauzwa)\b/,
      /\b(crypto signals?|forex class|betting tips)\b/,
    ],
  },
  {
    category: TEXT_MODERATION_CATEGORIES.NON_PROPERTY,
    patterns: [
      /\b(looking for (a )?(girlfriend|boyfriend|sugar daddy)|dating profile)\b/,
      /\b(job vacancy|nafasi ya kazi|send your cv|we are hiring)\b/,
      /\b(lost dog|event ticket|concert tickets)\b/,
    ],
  },
];

export function normalizeModerationText(value) {
  return String(value || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/['’]/g, " ")
    .replace(/[^a-z0-9.\s]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function maskLandmarkPhrases(text) {
  let masked = ` ${text} `;
  for (const phrase of LANDMARK_ALLOW_PHRASES) {
    masked = masked.split(phrase).join(" landmark ");
  }
  return masked.replace(/\s+/g, " ").trim();
}

function hasLocationContext(text, matchIndex) {
  const start = Math.max(0, matchIndex - 48);
  const end = Math.min(text.length, matchIndex + 48);
  return LOCATION_CONTEXT.test(text.slice(start, end));
}

function collectCategoryHits(text) {
  const hits = [];

  for (const rule of CATEGORY_RULES) {
    for (const pattern of rule.patterns) {
      const flags = pattern.flags.includes("g") ? pattern.flags : `${pattern.flags}g`;
      const globalPattern = new RegExp(pattern.source, flags);
      let match = globalPattern.exec(text);

      while (match) {
        const locationSafe =
          rule.category === TEXT_MODERATION_CATEGORIES.POLITICAL &&
          hasLocationContext(text, match.index);

        if (!locationSafe) {
          hits.push({
            category: rule.category,
            snippet: match[0],
          });
          break;
        }

        match = globalPattern.exec(text);
      }
    }
  }

  return hits;
}

function listingHasPropertyContext({ type, combinedText }) {
  const normalizedType = normalizeModerationText(type);
  if (PROPERTY_TYPES.includes(normalizedType)) {
    return true;
  }
  return PROPERTY_SIGNALS.test(combinedText);
}

export function getListingTextBlob({
  title = "",
  description = "",
  type = "",
  street = "",
  ward = "",
  district = "",
  region = "",
  landmarks = "",
} = {}) {
  return normalizeModerationText(
    [title, type, description, street, ward, district, region, landmarks]
      .filter(Boolean)
      .join(" ")
  );
}

export function moderateListingText(listing = {}) {
  const combined = getListingTextBlob(listing);
  const screened = maskLandmarkPhrases(combined);
  const hits = combined ? collectCategoryHits(screened) : [];
  const categories = [...new Set(hits.map((hit) => hit.category))];

  if (
    combined &&
    !listingHasPropertyContext({ type: listing.type, combinedText: combined }) &&
    !categories.includes(TEXT_MODERATION_CATEGORIES.NON_PROPERTY)
  ) {
    categories.push(TEXT_MODERATION_CATEGORIES.NON_PROPERTY);
  }

  if (categories.length > 0) {
    return createModerationResult({
      allowed: false,
      status: MODERATION_STATUSES.REJECTED,
      categories,
      reason: categories.join(","),
    });
  }

  return createModerationResult({
    allowed: true,
    status: MODERATION_STATUSES.APPROVED,
    categories: [],
    reason: "",
  });
}
