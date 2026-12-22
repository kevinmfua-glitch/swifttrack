const placeholderPattern = /^(?:replace|change|your|placeholder|example)(?:[-_ ]|$)/i;

export function isPlaceholderValue(value) {
  return typeof value === "string" && placeholderPattern.test(value.trim());
}
