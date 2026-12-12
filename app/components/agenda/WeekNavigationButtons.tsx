import type { WeekNavigation } from "../../lib/agenda/types";
import { FILL } from "../fill";

/** « Précédente » et « Suivante » côte à côte, « Revenir à cette semaine » dessous : la semaine vit dans l'adresse. */

interface WeekNavigationButtonsProps {
  readonly navigation: WeekNavigation;
}

export function WeekNavigationButtons({ navigation }: WeekNavigationButtonsProps) {
  return (
    <s-stack direction="block" gap="small-200" accessibilityLabel="Changer de semaine">
      <s-grid gridTemplateColumns="minmax(0, 1fr) minmax(0, 1fr)" gap="small-200">
        <s-button {...FILL} href={`/app?vue=semaine&semaine=${navigation.previousStart}`} icon="chevron-left" accessibilityLabel="Semaine précédente">
          Précédente
        </s-button>
        <s-button {...FILL} href={`/app?vue=semaine&semaine=${navigation.nextStart}`} icon="chevron-right" accessibilityLabel="Semaine suivante">
          Suivante
        </s-button>
      </s-grid>
      {navigation.isCurrentWeek ? null : (
        <s-grid gridTemplateColumns="minmax(0, 1fr)">
          <s-button {...FILL} variant="tertiary" href="/app?vue=semaine">
            Revenir à cette semaine
          </s-button>
        </s-grid>
      )}
    </s-stack>
  );
}
