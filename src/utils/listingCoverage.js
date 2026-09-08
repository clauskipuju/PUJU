import { doc, setDoc } from "firebase/firestore";

export const LISTING_COVERAGE_COLLECTION = "listingCoverage";
export const FIRESTORE_IN_QUERY_LIMIT = 30;

export function listingCoverageDocId(uid, region) {
  return `${String(uid || "").trim()}__${String(region || "").trim()}`;
}

export function houseGrantsRequestCoverage(house) {
  const status = String(house?.moderationStatus || "approved").trim();
  return status === "approved";
}

export function uniqueListingRegions(houses = []) {
  const regions = [];
  const seen = new Set();

  for (const house of houses) {
    if (!houseGrantsRequestCoverage(house)) {
      continue;
    }
    const region = String(house?.region || "").trim();
    if (!region || seen.has(region)) {
      continue;
    }
    seen.add(region);
    regions.push(region);
  }

  return regions;
}

export function chunkListingRegions(
  regions = [],
  size = FIRESTORE_IN_QUERY_LIMIT
) {
  const list = Array.isArray(regions) ? regions.filter(Boolean) : [];
  const chunkSize = Math.max(1, Number(size) || FIRESTORE_IN_QUERY_LIMIT);
  const chunks = [];

  for (let index = 0; index < list.length; index += chunkSize) {
    chunks.push(list.slice(index, index + chunkSize));
  }

  return chunks;
}

export function listingCoverageFields({ uid, region, houseId } = {}) {
  const ownerId = String(uid || "").trim();
  const nextRegion = String(region || "").trim();
  const nextHouseId = String(houseId || "").trim();

  if (!ownerId || !nextRegion || !nextHouseId) {
    return { ok: false, reason: "invalid_coverage" };
  }

  return {
    ok: true,
    id: listingCoverageDocId(ownerId, nextRegion),
    data: {
      ownerId,
      region: nextRegion,
      houseId: nextHouseId,
    },
  };
}

export async function ensureListingCoverage(db, { uid, region, houseId, house } = {}) {
  if (house && !houseGrantsRequestCoverage(house)) {
    return { ok: false, reason: "listing_not_approved" };
  }

  const coverage = listingCoverageFields({ uid, region, houseId });
  if (!coverage.ok) {
    return coverage;
  }

  await setDoc(
    doc(db, LISTING_COVERAGE_COLLECTION, coverage.id),
    coverage.data
  );
  return coverage;
}
