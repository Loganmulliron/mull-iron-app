const PHONE_SOURCE = /(?:\+?1[\s.-]*)?(?:\(\s*\d{3}\s*\)|\d{3})[\s.-]*\d{3}[\s.-]*\d{4}/g;

export function findPhones(text: string): string[] {
  return text.match(PHONE_SOURCE) ?? [];
}
