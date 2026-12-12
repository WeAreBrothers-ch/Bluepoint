import { useCallback, useState } from "react";
import type { ActionFunctionArgs, HeadersFunction, LoaderFunctionArgs } from "react-router";
import { useLoaderData, useSearchParams } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { authenticate } from "../shopify.server";
import { BackLink } from "../components/BackLink";
import { OrderChangeSection } from "../components/commandes/OrderChange";
import { OrderEditor } from "../components/commandes/OrderEditor";
import { OrderCustomer, OrderWines } from "../components/commandes/OrderSections";
import { OrderSummary } from "../components/commandes/OrderSummary";
import { AbaNinjaLine } from "../components/commandes/AbaNinjaLine";
import { handlePrivateInvoiceAction, isPrivateInvoiceIntent } from "../lib/abaninja/prive-facture-action.server";
import { PRIVATE_INVOICE_BUTTON, PRIVATE_INVOICE_INTENT, type PrivateInvoiceActionResult } from "../lib/abaninja/prive-facture-view";
import { handleSaleNoteAction, isSaleNoteIntent } from "../lib/abaninja/vente-bon-action.server";
import { SALE_NOTE_INTENT, type SaleNoteActionResult } from "../lib/abaninja/vente-bon-view";
import { handleAgendaAction } from "../lib/agenda/actions.server";
import type { AgendaActionResult } from "../lib/agenda/action-result";
import { isOrderChangeIntent, type OrderChangeResult } from "../lib/commandes/change";
import { handleOrderChangeWithSale } from "../lib/commandes/change-followup.server";
import { loadOrderPage, type OrderPageData } from "../lib/commandes/detail.server";
import { backLink } from "../lib/navigation";

/**
 * Fiche d'une commande, ouverte depuis les livraisons, les factures ou la liste des commandes (« Retour » y ramène) : quand, quoi faire, les vins et les prix,
 * le client, la facture. Mêmes boutons que la carte de l'agenda, pour ne jamais devoir passer par Shopify.
 */

export const loader = async ({ request, params }: LoaderFunctionArgs): Promise<OrderPageData> => {
  const { admin, session } = await authenticate.admin(request);
  return loadOrderPage(admin, session.shop, params.id ?? "", new Date());
};

type PageActionResult = AgendaActionResult | OrderChangeResult | SaleNoteActionResult | PrivateInvoiceActionResult;

export const action = async ({ request }: ActionFunctionArgs): Promise<PageActionResult> => {
  const { admin, session } = await authenticate.admin(request);
  const form = await request.formData();
  const intent = form.get("intent");
  // « Créer le bon de livraison » et « Faire la facture AbaNinja », « Modifier les vins » et « Annuler la commande » ; le reste vient des boutons de l'agenda.
  if (isSaleNoteIntent(intent)) return handleSaleNoteAction(admin, session.shop, form);
  if (isPrivateInvoiceIntent(intent)) return handlePrivateInvoiceAction(admin, session.shop, form);
  return isOrderChangeIntent(intent) ? handleOrderChangeWithSale(admin, session.shop, form) : handleAgendaAction(admin, session.shop, form);
};

export default function CommandePage() {
  const data = useLoaderData<typeof loader>();
  const { detail, change } = data;
  const [editing, setEditing] = useState(false);
  const closeEditor = useCallback(() => setEditing(false), []);
  const canEdit = change?.rules.canEdit === true;
  const [params] = useSearchParams();
  const back = backLink(params.get("depuis"), params.get("client"));

  return (
    <s-page heading={detail === null ? "Commande" : `Commande ${detail.task.name}`} inlineSize="base">
      <BackLink href={back.href}>{back.label}</BackLink>
      {detail === null ? (
        <s-banner tone="warning" heading={data.problem ?? "Cette commande n’existe pas."}>
          <s-button href={back.href}>{back.label}</s-button>
        </s-banner>
      ) : (
        <>
          <OrderSummary detail={detail} invoice={data.invoice} today={data.today} />
          {data.saleNote === null ? null : (
            <AbaNinjaLine
              text={data.saleNote.text}
              tone={data.saleNote.tone}
              orderId={detail.task.orderId}
              action={data.saleNote.canCreate ? { intent: SALE_NOTE_INTENT, label: "Créer le bon de livraison" } : null}
            />
          )}
          {data.privateInvoice === null ? null : (
            <AbaNinjaLine
              text={data.privateInvoice.text}
              tone={data.privateInvoice.tone}
              orderId={detail.task.orderId}
              action={data.privateInvoice.canAct ? { intent: PRIVATE_INVOICE_INTENT, label: PRIVATE_INVOICE_BUTTON } : null}
            />
          )}
          {editing && canEdit && change !== null ? (
            <OrderEditor detail={detail} products={change.products} truncated={change.truncated} onClose={closeEditor} />
          ) : (
            <OrderWines detail={detail} />
          )}
          {change === null || !change.rules.changeable || editing ? null : (
            <OrderChangeSection detail={detail} rules={change.rules} onEdit={() => setEditing(true)} />
          )}
          <OrderCustomer detail={detail} />
          {detail.orderedLabel === "" ? null : (
            <s-section>
              <s-text color="subdued">{detail.orderedLabel}</s-text>
            </s-section>
          )}
        </>
      )}
    </s-page>
  );
}

export const headers: HeadersFunction = (headersArgs) => boundary.headers(headersArgs);
