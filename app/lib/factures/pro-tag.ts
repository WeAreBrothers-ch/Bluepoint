/** Un pro est un client marqué « pro » (les prix pros, eux, viennent de son entreprise Shopify). Fonction pure. */

export const PRO_TAG = "pro";

export function hasProTag(tags: readonly string[]): boolean {
  return tags.some((tag) => tag.trim().toLowerCase() === PRO_TAG);
}
