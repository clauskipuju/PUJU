import { PHASE1_PROVIDER } from "../constants.js";
import { createUnconfiguredProvider } from "./unconfigured.js";

export function createNoneProvider() {
  return createUnconfiguredProvider(PHASE1_PROVIDER);
}
