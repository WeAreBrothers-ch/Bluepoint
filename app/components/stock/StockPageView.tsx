import { TITRES } from "../../lib/titres";
import { useCallback, useMemo, useState } from "react";
import { useFetcher } from "react-router";
import { filterStock, sortByUrgency, stockSummary, type StockItem, type StockSummary } from "../../lib/stock/stock";
import type { RetiredWine, RetireResult } from "../../lib/stock/retire";
import type { StockPageData } from "../../lib/stock/stock.server";
import { EmptyState } from "../EmptyState";
import { FILL } from "../fill";
import { NewWineForm } from "./NewWineForm";
import { RetiredWines } from "./RetiredWines";
import { StockRow } from "./StockRow";
import { PageLink } from "../PageLink";

/** Page « Stock » : la partie visible, séparée de la route pour pouvoir être affichée seule (aperçu, tests). */

/** Vins montrés tant qu'on n'a rien cherché : sur un téléphone, 95 vins font une soixantaine d'écrans à faire défiler. */
const FIRST_WINES = 10;

function SummaryBanner({ summary }: { readonly summary: StockSummary }) {
  if (summary.soldOut.length === 0 && summary.low.length === 0) {
    return <s-banner tone="success" heading="Aucun vin à recommander pour l’instant." />;
  }
  return (
    <s-banner tone={summary.soldOut.length > 0 ? "critical" : "warning"} heading="Des vins sont à recommander">
      <s-stack direction="block" gap="small-200">
        {summary.soldOut.length === 0 ? null : <s-text>{`Plus de bouteilles\u202F: ${summary.soldOut.join(", ")}`}</s-text>}
        {summary.low.length === 0 ? null : <s-text>{`Bientôt épuisés (un carton ou moins)\u202F: ${summary.low.join(", ")}`}</s-text>}
      </s-stack>
    </s-banner>
  );
}

export function StockPageView({ data }: { readonly data: StockPageData }) {
  const [search, setSearch] = useState("");
  const [showAll, setShowAll] = useState(false);
  const matching = useMemo(() => sortByUrgency(filterStock(data.items, search)), [data.items, search]);
  // Les vins à recommander sont en premier : ils sont toujours tous montrés.
  const urgent = matching.filter((item) => item.level === "epuise" || item.level === "bas").length;
  const shown = showAll || search.trim() !== "" ? matching : matching.slice(0, Math.max(FIRST_WINES, urgent));
  const hidden = matching.length - shown.length;
  const summary = useMemo(() => stockSummary(data.items), [data.items]);
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState<string | null>(null);
  const onCreated = useCallback((message: string) => {
    setCreating(false);
    setCreated(message);
  }, []);
  const authorized = data.canEdit && data.canCreateWines;
  // Retirer / remettre en vente : un seul envoi pour la page, le message reste en haut même quand le vin quitte la liste.
  const statusFetcher = useFetcher<RetireResult>({ key: "statut-vin" });
  const pending = statusFetcher.state === "idle" ? null : statusFetcher.formData;
  const retiring = pending?.get("intent") === "retirer" ? String(pending.get("productId")) : null;
  const restoring = pending?.get("intent") === "remettre" ? String(pending.get("productId")) : null;
  const statusResult = statusFetcher.state === "idle" ? statusFetcher.data : undefined;
  const send = (intent: "retirer" | "remettre", productId: string, title: string) =>
    statusFetcher.submit({ intent, productId, title }, { method: "post" });
  const retire = (item: StockItem) => send("retirer", item.productId, item.label);
  const restore = (wine: RetiredWine) => send("remettre", wine.productId, wine.title);

  return (
    <s-page heading={TITRES.vins} inlineSize="base">
      {data.canCreateWines && !creating ? (
        <s-button
          slot="primary-action"
          variant="primary"
          icon="plus"
          onClick={() => {
            setCreated(null);
            setCreating(true);
          }}
        >
          Nouveau vin
        </s-button>
      ) : null}
      <s-button slot="secondary-actions" icon="chart-vertical" href="/app/litres">
        {TITRES.litres}
      </s-button>
      {authorized ? null : (
        <s-banner tone="warning" heading="Certaines fonctions ne sont pas encore activées">
          Vos vins s’affichent, mais changer le nombre de bouteilles ou créer un vin n’est pas encore possible. Appelez la personne qui
          s’occupe de l’application : elle l’active une seule fois, ensuite les boutons apparaissent.
        </s-banner>
      )}
      {creating ? <NewWineForm onCreated={onCreated} onCancel={() => setCreating(false)} /> : null}
      {created === null ? null : <s-banner tone="success" heading={created} />}
      {statusResult === undefined ? null : <s-banner tone={statusResult.ok ? "success" : "critical"} heading={statusResult.message} />}
      {data.loadError === null ? null : <s-banner tone="critical" heading={data.loadError} />}
      {data.loadError === null && data.proPricesWarning !== null ? <s-banner tone="warning" heading={data.proPricesWarning} /> : null}
      {data.loadError === null && data.items.length === 0 ? (
        <EmptyState heading="Aucun vin pour l’instant">Ajoutez votre premier vin avec « Nouveau vin », en haut de la page.</EmptyState>
      ) : null}
      {data.items.length === 0 ? null : (
        <>
          <s-section>
            <s-stack direction="block" gap="base">
              <SummaryBanner summary={summary} />
              <s-search-field
                label="Chercher un vin"
                placeholder="Nom du vin"
                value={search}
                onInput={(event) => setSearch(event.currentTarget.value)}
              />
              {data.truncated ? <s-text color="subdued">Il y a beaucoup de vins : les premiers seulement sont affichés.</s-text> : null}
              {shown.length === 0 ? <s-text>Aucun vin ne correspond à cette recherche.</s-text> : null}
            </s-stack>
          </s-section>
          {shown.map((item) => (
            <StockRow
              key={item.variantId}
              item={item}
              canEdit={data.canEdit}
              canPhoto={data.canCreateWines}
              proPricesKnown={data.proPricesWarning === null}
              {...(data.canCreateWines ? { onRetire: retire } : {})}
              retiring={retiring === item.productId}
            />
          ))}
          {hidden === 0 ? null : (
            <s-section>
              <s-grid gridTemplateColumns="minmax(0, 1fr)">
                <s-button {...FILL} icon="chevron-down" onClick={() => setShowAll(true)}>
                  {`Voir tous les vins (encore ${hidden})`}
                </s-button>
              </s-grid>
            </s-section>
          )}
        </>
      )}
      <RetiredWines wines={data.retired} canRestore={data.canCreateWines} onRestore={restore} restoring={restoring} />
      <PageLink href="/app/litres" icon="chart-vertical">
        {TITRES.litres}
      </PageLink>
    </s-page>
  );
}
