/**
 * Ce que Polaris n'a pas et dont un téléphone a besoin : la barre de menu du bas, la barre du total d'une commande,
 * des onglets et un champ « nombre de cartons » qui tiennent sur un petit écran. Posé dans le <head> par `root.tsx`, après `app-style.ts`.
 *
 * Les deux barres n'existent que sur un téléphone (même règle que Polaris : écran tactile, moins de 48 rem de large).
 * Elles s'effacent quand le clavier est ouvert : la moitié de l'écran est déjà prise, et la case qu'on remplit doit rester visible.
 */

export const PHONE_QUERY = "(pointer:coarse) and (max-width:47.9975em)";

const BAR_HEIGHT = "3.5rem";

/** Le bord bas de l'iPhone (trait d'accueil). Vaut 0 quand Shopify le réserve déjà lui-même. */
const PHONE_EDGE = "env(safe-area-inset-bottom,0px)";

/** La police de Shopify, chargée par `root.tsx` : hors des composants Polaris, rien ne la pose. */
const FONT = 'Inter,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif';

const TEXT_FIELDS = [
  "s-search-field",
  "s-text-field",
  "s-number-field",
  "s-money-field",
  "s-email-field",
  "s-text-area",
  "s-date-field",
].join(",");

const TABS = `
.bp-tabs{display:flex;font-family:${FONT};border-block-end:1px solid #d4d4d4}
.bp-tab{flex:1 1 0;min-width:0;display:flex;align-items:center;justify-content:center;min-height:2.75rem;padding:0 0.25rem;
  font-size:0.9375rem;line-height:1.25;text-align:center;text-decoration:none;color:#4a4a4a;
  border-block-end:3px solid transparent;margin-block-end:-1px;-webkit-tap-highlight-color:transparent;
  user-select:none;-webkit-user-select:none;-webkit-touch-callout:none}
.bp-tab[aria-current]{color:#1a1a1a;font-weight:650;border-block-end-color:#1a1a1a}
.bp-tab:active{background:#ebebeb}
.bp-tab:focus-visible{outline:2px solid #005bd3;outline-offset:-2px}
@media (hover:hover) and (pointer:fine){.bp-tab:hover{color:#1a1a1a;background:#f4f4f4}}
`;

/** Le nombre de cartons d'un vin (`CartonField`), de la même hauteur que les − et + qui l'entourent. */
const COUNT = `
.bp-count{box-sizing:border-box;width:100%;min-height:1.75rem;padding:0 0.25rem;text-align:center;font-family:${FONT};font-size:0.9375rem;
  font-variant-numeric:tabular-nums;color:#1a1a1a;background:#fff;border:1px solid #8a8a8a;border-radius:0.5rem}
.bp-count:focus-visible{outline:2px solid #005bd3;outline-offset:1px}
@media (pointer:coarse){.bp-count{min-height:2.75rem;font-size:1rem}}
`;

const BARS = `
.bp-menu,.bp-total{display:none}
@media ${PHONE_QUERY}{
  body:has(.bp-menu){padding-block-end:calc(${BAR_HEIGHT} + 1rem + ${PHONE_EDGE})}
  .bp-menu,.bp-total{position:fixed;inset-inline:0;inset-block-end:0;z-index:20;box-sizing:border-box;
    min-height:calc(${BAR_HEIGHT} + ${PHONE_EDGE});background:#fff;font-family:${FONT};border-block-start:1px solid #c9c9c9}
  .bp-menu{display:flex;padding-block-end:${PHONE_EDGE}}
  .bp-menu-link{flex:1 1 0;min-width:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:0.125rem;
    font-size:0.6875rem;line-height:1.2;text-decoration:none;color:#4a4a4a;border-block-start:3px solid transparent;
    -webkit-tap-highlight-color:transparent;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none}
  .bp-menu-link[aria-current]{color:#1a1a1a;font-weight:700;border-block-start-color:#1a1a1a}
  .bp-menu-link:active{background:#ebebeb}
  .bp-menu-link:focus-visible{outline:2px solid #005bd3;outline-offset:-2px}
  .bp-total{display:flex;align-items:center;justify-content:space-between;gap:0.75rem;padding:0.5rem 1rem calc(0.5rem + ${PHONE_EDGE})}
  .bp-total-text{min-width:0;display:flex;flex-direction:column;font-size:0.84375rem;line-height:1.3;color:#4a4a4a}
  .bp-total-amount{font-size:1.0625rem;font-weight:650;color:#1a1a1a;font-variant-numeric:tabular-nums}
  body:has(.bp-order-started) .bp-menu{display:none}
  body:has(:is(${TEXT_FIELDS}):focus-within,.bp-count:focus) :is(.bp-menu,.bp-total){display:none}
}
/* Très petits téléphones : les mots tiennent dans leur case. */
@media ${PHONE_QUERY} and (max-width:22em){.bp-menu-link{font-size:0.625rem}.bp-tab{font-size:0.8125rem;padding:0}}
@media print{.bp-menu,.bp-total{display:none}}
`;

export const MOBILE_STYLE = `${TABS}${COUNT}${BARS}`;
