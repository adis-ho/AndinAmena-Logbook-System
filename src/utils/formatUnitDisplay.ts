const LEADING_PREFIX_REGEX =
  /^(?:Toyota|Kijang|Innova|Honda|Mitsubishi|Daihatsu|Suzuki|Hyundai|Wuling|Mercedes-Benz|Mercedes|Nissan|Mazda|Isuzu|Hino)\b\s*/i;

/**
 * Formats a vehicle/unit name for the trip PDF table by stripping redundant
 * leading brand/model prefixes and appending the plate number in parentheses.
 */
export function formatUnitForTripPdf(name: string, plateNumber?: string): string {
  const trimmedName = name.trim();
  let stripped = trimmedName;

  while (LEADING_PREFIX_REGEX.test(stripped)) {
    stripped = stripped.replace(LEADING_PREFIX_REGEX, '').trimStart();
  }

  const shortName = stripped || trimmedName;
  const trimmedPlate = plateNumber?.trim();

  if (!trimmedPlate) {
    return shortName;
  }

  return shortName ? `${shortName} (${trimmedPlate})` : trimmedPlate;
}
