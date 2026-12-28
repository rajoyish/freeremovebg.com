export const ADSENSE_CLIENT: string = (
  import.meta.env.PUBLIC_ADSENSE_CLIENT ?? ""
).trim();

export const ADSENSE_ENABLED: boolean = /^ca-pub-\d{16}$/.test(ADSENSE_CLIENT);

export const ADSENSE_LOADER_SRC: string = ADSENSE_ENABLED
  ? `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${ADSENSE_CLIENT}`
  : "";

// Only reviewed site locales. Check new languages against
// https://support.google.com/adsense/answer/9727 before adding them here.
const adLanguages = new Set([
  "ar", "bn", "bg", "ca", "zh", "hr", "cs", "da", "nl", "en", "et", "tl",
  "fi", "fr", "de", "el", "gu", "he", "hi", "hu", "id", "it", "ja", "ko",
  "lv", "lt", "ms", "mr", "no", "pl", "pt", "pa", "ro", "ru", "sr", "sk",
  "sl", "es", "sv", "ta", "te", "th", "tr", "uk", "ur", "vi",
]);

export function supportsAds(lang: string): boolean {
  return adLanguages.has(lang);
}
