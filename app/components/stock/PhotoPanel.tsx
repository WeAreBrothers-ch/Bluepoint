import { useState } from "react";
import type { StockItem } from "../../lib/stock/stock";
import { ChoiceButtons } from "../ChoiceButtons";
import { FILL } from "../fill";
import { PhotoPicker } from "./PhotoPicker";

/** « Ajouter / Changer la photo » d'un vin : la photo du site, choisie puis enregistrée. */

interface PhotoPanelProps {
  readonly item: StockItem;
  readonly busy: boolean;
  readonly onSubmit: (photo: File) => void;
  readonly onCancel: () => void;
}

export function PhotoPanel({ item, busy, onSubmit, onCancel }: PhotoPanelProps) {
  const [photo, setPhoto] = useState<File | null>(null);
  return (
    <s-box padding="base" background="subdued" borderRadius="base">
      <s-stack direction="block" gap="small-200">
        <PhotoPicker photo={photo} onChange={setPhoto} currentUrl={item.imageUrl} disabled={busy} />
        <ChoiceButtons>
          <s-button
            {...FILL}
            variant="primary"
            icon="check"
            onClick={() => (photo === null ? undefined : onSubmit(photo))}
            {...(busy ? { loading: true } : {})}
            {...(photo === null ? { disabled: true } : {})}
          >
            Enregistrer la photo
          </s-button>
          <s-button {...FILL} icon="x" onClick={onCancel} {...(busy ? { disabled: true } : {})}>
            Annuler
          </s-button>
        </ChoiceButtons>
      </s-stack>
    </s-box>
  );
}
