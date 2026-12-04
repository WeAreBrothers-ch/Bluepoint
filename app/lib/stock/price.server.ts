import type { AdminApiContext } from "@shopify/shopify-app-react-router/server";
import { logError, logInfo } from "../core/logger.server";
import { formatChf } from "../format/money";
import { pricePairProblem } from "../prix/pro";
import { findProPriceList, saveProPrice } from "../prix/pro-list.server";
import { ShopifyUserErrors, type ShopifyGraphqlError } from "../shopify/errors";
import { runAdminMutation } from "../shopify/graphql.server";
import { parseGid } from "../shopify/ids";
import { plainShopifyRefusal } from "../shopify/plain-refusal";
import { centsToMoney, parsePrice, type PriceResult } from "./price";

/**
 * « Modifier les prix » d'un vin (`write_products`) : le prix particulier devient le prix de la bouteille dans Shopify,
 * le prix pro un prix fixe de la liste « Prix pros ». Les deux sont vérifiés avant d'écrire quoi que ce soit.
 */

const PRICE_MUTATION = `#graphql
mutation ModifierPrix($productId: ID!, $variants: [ProductVariantsBulkInput!]!) {
  productVariantsBulkUpdate(productId: $productId, variants: $variants) {
    productVariants { id price }
    userErrors { field message }
  }
}`;

interface PriceData {
  readonly productVariantsBulkUpdate: {
    readonly productVariants: readonly { readonly id: string; readonly price: string }[] | null;
    readonly userErrors: readonly { readonly field: readonly string[] | null; readonly message: string }[];
  } | null;
}

const RELOAD = "Ça n’a pas marché. Rechargez la page, puis réessayez.";

function field(form: FormData, name: string): string | null {
  const value = form.get(name);
  return typeof value === "string" ? value : null;
}

function refusal(error: ShopifyGraphqlError, fallback: string): string {
  const plain = error instanceof ShopifyUserErrors ? plainShopifyRefusal(error.message) : null;
  if (plain !== null) return plain;
  return /access denied|access scope/i.test(error.message) ? "L’app n’a pas le droit de changer les prix. Contactez la personne qui l’a installée." : fallback;
}

interface CheckedPrices {
  readonly variant: string;
  readonly product: string;
  readonly proCents: number;
  readonly publicCents: number;
}

/** Lit et vérifie le formulaire : un message pour Eliott, ou les deux prix prêts à écrire. */
function checkForm(form: FormData): { readonly ok: true; readonly value: CheckedPrices } | { readonly ok: false; readonly message: string } {
  const variant = parseGid(field(form, "variantId") ?? "", "ProductVariant");
  const product = parseGid(field(form, "productId") ?? "", "Product");
  const rawPro = field(form, "proPrice");
  const rawPublic = field(form, "publicPrice");
  if (variant === null || product === null || rawPro === null || rawPublic === null) return { ok: false, message: RELOAD };
  const pro = parsePrice(rawPro);
  if (!pro.ok) return { ok: false, message: `Prix pro : ${pro.message}` };
  const pub = parsePrice(rawPublic);
  if (!pub.ok) return { ok: false, message: `Prix particulier : ${pub.message}` };
  const problem = pricePairProblem(pro.cents, pub.cents);
  if (problem !== null) return { ok: false, message: problem };
  return { ok: true, value: { variant, product, proCents: pro.cents, publicCents: pub.cents } };
}

export async function handlePriceChange(admin: AdminApiContext, form: FormData): Promise<PriceResult> {
  const variantId = field(form, "variantId") ?? "";
  const checked = checkForm(form);
  if (!checked.ok) return { ok: false, variantId, message: checked.message };
  const { variant, product, proCents, publicCents } = checked.value;
  // La liste des pros d'abord : sans elle, rien n'est écrit (pas de prix particulier changé seul).
  const list = await findProPriceList(admin);
  if (!list.ok || list.value === null) {
    if (!list.ok) logError("Liste des prix pros illisible", list.error, { variantId });
    const message = list.ok ? "Shopify n’a pas de liste « Prix pros » active : rien n’a été changé." : "Shopify ne répond pas pour le moment. Rien n’a été changé : réessayez dans un instant.";
    return { ok: false, variantId, message };
  }
  const changed = await runAdminMutation(admin, PRICE_MUTATION, (data: PriceData) => data.productVariantsBulkUpdate, {
    productId: product,
    variants: [{ id: variant, price: centsToMoney(publicCents) }],
  });
  if (!changed.ok) {
    logError("Prix particulier non changé", changed.error, { variantId });
    return { ok: false, variantId, message: refusal(changed.error, "Les prix n’ont pas pu être changés. Réessayez dans un instant.") };
  }
  const saved = await saveProPrice(admin, list.value, variant, proCents);
  if (!saved.ok) {
    logError("Prix pro non changé (prix particulier déjà changé)", saved.error, { variantId });
    const why = refusal(saved.error, "Réessayez dans un instant.");
    return { ok: false, variantId, message: `Le prix particulier est changé (${formatChf(publicCents)}), mais pas le prix pro. ${why}` };
  }
  logInfo("Prix changés", { variantId, proCents, publicCents });
  return { ok: true, variantId, message: `C’est noté : prix pro ${formatChf(proCents)}, particuliers ${formatChf(publicCents)}.` };
}
