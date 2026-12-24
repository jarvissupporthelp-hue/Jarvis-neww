// Older generated semester names and audit labels can contain a legacy
// separator. Normalize only when displaying, leaving historical data intact.
export function displayLabel(value: string) {
  return value.replace(/\s*\u00b7\s*/g, " - ");
}
