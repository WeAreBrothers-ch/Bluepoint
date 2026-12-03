import type { AdminApiContext } from "@shopify/shopify-app-react-router/server";
import { logError, logInfo } from "../core/logger.server";
import { canCreatePros } from "../pros/shopify.server";
import { loadComparison } from "./comparison.server";
import { toComparisonView, type AutoReason, type ComparisonView } from "./view";

/** Données de la page « Clients AbaNinja » : la comparaison prête à afficher, ou ce qu'il faut faire si elle échoue. */

export type AbaNinjaClientsPageData =
  | {
      readonly state: "pret";
      readonly view: ComparisonView;
      /** false : l'app n'a pas encore le droit de créer des entreprises (sociétés → clients pro). */
      readonly canCreate: boolean;
    }
  | { readonly state: "erreur"; readonly message: string };

/** Combien de fiches dans chaque groupe, et pourquoi les mises de côté : des nombres seulement, rien du client. */
function pageSummary(view: ComparisonView): Readonly<Record<string, number>> {
  const { absent, ignore } = view.groups;
  const ignoredFor = (reason: AutoReason | null): number => ignore.filter((row) => row.autoReason === reason).length;
  return {
    ...view.counts,
    absentesSocietes: absent.filter((row) => row.card.isCompany).length,
    absentesSansEmail: absent.filter((row) => row.card.email === null).length,
    misesDeCoteALaMain: ignoredFor(null),
    archivees: ignoredFor("archivee"),
    essais: ignoredFor("essai"),
    illisibles: view.skipped,
  };
}

export async function loadAbaNinjaClientsPage(admin: AdminApiContext): Promise<AbaNinjaClientsPageData> {
  try {
    const [comparison, access] = await Promise.all([loadComparison(admin), canCreatePros(admin)]);
    if (!comparison.ok) return { state: "erreur", message: comparison.error.message };
    const { statuses, side, listing } = comparison.value;
    const view = toComparisonView(statuses, side, listing);
    logInfo("Clients AbaNinja : page affichée", pageSummary(view));
    // Autorisations illisibles : on laisse essayer, le message d'erreur dira quoi faire.
    return { state: "pret", view, canCreate: access !== false };
  } catch (error) {
    if (error instanceof Response) throw error;
    logError("Clients AbaNinja : page impossible à préparer", error);
    return { state: "erreur", message: "Rechargez la page dans un instant. Si le problème continue, appelez la personne qui s’occupe de l’application." };
  }
}
