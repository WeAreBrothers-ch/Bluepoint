import { nextDeliveryDay } from "../agenda/dates";
import type { DeliveryMode, IsoDate } from "../metafields/definitions";
import { addQuantity, setQuantity, toLines, type Quantities } from "./cart";
import type { B2bOption, CustomerOption, PaymentChoice, PhoneOrderLine, VariantGid } from "./types";

/** État du formulaire « Nouvelle commande » et ses transitions (logique pure, sans React). */

export interface PhoneOrderFormState {
  readonly customer: CustomerOption | null;
  /** Site B2B choisi ; `null` = commande au nom du client seul. */
  readonly b2bLocationId: string | null;
  readonly quantities: Quantities;
  readonly requestedDate: string;
  readonly deadline: string;
  /** Faux tant que la date limite suit la date souhaitée. */
  readonly deadlineEdited: boolean;
  /** Champ « date limite » affiché (case « Le client a une date limite » cochée). */
  readonly deadlineShown: boolean;
  readonly mode: DeliveryMode;
  readonly note: string;
  readonly payment: PaymentChoice;
}

export type FormAction =
  | { readonly type: "client"; readonly customer: CustomerOption | null }
  | { readonly type: "b2b"; readonly locationId: string | null }
  | { readonly type: "quantite"; readonly variantId: VariantGid; readonly quantity: number }
  | { readonly type: "ajouter"; readonly variantId: VariantGid; readonly delta: number }
  | { readonly type: "date_souhaitee"; readonly value: string }
  | { readonly type: "date_limite"; readonly value: string }
  | { readonly type: "limite_visible"; readonly shown: boolean }
  /** Reprend les vins et quantités d'une commande précédente (remplace la saisie en cours). */
  | { readonly type: "reprendre"; readonly lines: readonly PhoneOrderLine[] }
  | { readonly type: "mode"; readonly mode: DeliveryMode }
  | { readonly type: "note"; readonly value: string }
  | { readonly type: "paiement"; readonly payment: PaymentChoice }
  | { readonly type: "vider"; readonly today: IsoDate };

/** Paiement proposé : sur facture pour un professionnel, à la livraison pour un particulier. */
export function defaultPayment(customer: CustomerOption | null): PaymentChoice {
  return customer === null || customer.isPro ? "facture" : "a_la_livraison";
}

/** Par défaut : livraison le prochain jour ouvrable (pas le dimanche), sans date limite, sur facture. */
export function initialFormState(today: IsoDate): PhoneOrderFormState {
  const day = nextDeliveryDay(today);
  return {
    customer: null,
    b2bLocationId: null,
    quantities: {},
    requestedDate: day,
    deadline: day,
    deadlineEdited: false,
    deadlineShown: false,
    mode: "livraison",
    note: "",
    payment: "facture",
  };
}

export function formReducer(state: PhoneOrderFormState, action: FormAction): PhoneOrderFormState {
  switch (action.type) {
    case "client":
      return {
        ...state,
        customer: action.customer,
        b2bLocationId: action.customer?.b2b[0]?.companyLocationId ?? null,
        payment: defaultPayment(action.customer),
      };
    case "b2b":
      return { ...state, b2bLocationId: action.locationId };
    case "quantite":
      return { ...state, quantities: setQuantity(state.quantities, action.variantId, action.quantity) };
    case "ajouter":
      return { ...state, quantities: addQuantity(state.quantities, action.variantId, action.delta) };
    case "date_souhaitee":
      return {
        ...state,
        requestedDate: action.value,
        deadline: state.deadlineEdited && state.deadline >= action.value ? state.deadline : action.value,
      };
    case "date_limite":
      return { ...state, deadline: action.value, deadlineEdited: action.value !== state.requestedDate };
    case "limite_visible":
      return action.shown
        ? { ...state, deadlineShown: true }
        : { ...state, deadlineShown: false, deadline: state.requestedDate, deadlineEdited: false };
    case "reprendre":
      return {
        ...state,
        quantities: action.lines.reduce<Quantities>((quantities, line) => setQuantity(quantities, line.variantId, line.quantity), {}),
      };
    case "mode":
      return { ...state, mode: action.mode };
    case "note":
      return { ...state, note: action.value };
    case "paiement":
      return { ...state, payment: action.payment };
    case "vider":
      return initialFormState(action.today);
  }
}

export function selectedB2b(state: PhoneOrderFormState): B2bOption | null {
  if (state.customer === null || state.b2bLocationId === null) return null;
  return state.customer.b2b.find((option) => option.companyLocationId === state.b2bLocationId) ?? null;
}

/** Lignes en objets simples (sérialisables en JSON pour l'envoi). */
function jsonLines(state: PhoneOrderFormState) {
  return toLines(state.quantities).map((line) => ({ variantId: String(line.variantId), quantity: line.quantity }));
}

function purchaser(option: B2bOption | null) {
  return option === null
    ? null
    : { companyId: option.companyId, companyContactId: option.companyContactId, companyLocationId: option.companyLocationId };
}

/** Corps JSON envoyé au serveur pour « Créer la commande » (revalidé côté serveur). */
export function toSubmission(state: PhoneOrderFormState, idempotencyKey: string) {
  return {
    intent: "creer",
    idempotencyKey,
    customerId: state.customer?.id ?? "",
    b2b: purchaser(selectedB2b(state)),
    lines: jsonLines(state),
    requestedDate: state.requestedDate,
    deadline: state.deadline,
    mode: state.mode,
    note: state.note,
    payment: state.payment,
  };
}

/** Corps JSON du calcul des prix de ce client, ou `null` s'il n'y a rien à calculer. */
export function toPriceRequest(state: PhoneOrderFormState) {
  const lines = jsonLines(state);
  if (state.customer === null || lines.length === 0) return null;
  return { intent: "calculer", customerId: state.customer.id, b2b: purchaser(selectedB2b(state)), lines, mode: state.mode };
}
