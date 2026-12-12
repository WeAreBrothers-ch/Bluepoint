import { FILL } from "./fill";
import { phoneDisplay, phoneHref } from "../lib/agenda/contact";

/**
 * Appeler, écrire, y aller : deux boutons par ligne, assez larges pour le pouce. Un bouton seul sur sa ligne la remplit.
 * Rien n'est affiché pour ce qu'on ne connaît pas (pas de numéro, pas d'adresse).
 */
interface ContactButtonsProps {
  readonly phone?: string | null;
  readonly email?: string | null;
  /** Lien d'itinéraire (`directionsUrl`). */
  readonly directions?: string | null;
}

export function ContactButtons({ phone = null, email = null, directions = null }: ContactButtonsProps) {
  const call = phoneHref(phone);
  const buttons = [
    directions === null ? null : (
      <s-button key="route" {...FILL} href={directions} target="_blank" icon="location">
        Itinéraire
      </s-button>
    ),
    call === null || phone === null ? null : (
      <s-button key="call" {...FILL} href={call} target="_blank" icon="phone" accessibilityLabel={`Appeler le ${phoneDisplay(phone)}`}>
        Appeler
      </s-button>
    ),
    email === null ? null : (
      <s-button key="mail" {...FILL} href={`mailto:${email}`} target="_blank" icon="email" accessibilityLabel={`Écrire à ${email}`}>
        Écrire
      </s-button>
    ),
  ].filter((button) => button !== null);
  if (buttons.length === 0) return null;
  const alone = buttons.length % 2 === 1 ? buttons.length - 1 : -1;
  return (
    <s-grid gridTemplateColumns="minmax(0, 1fr) minmax(0, 1fr)" gap="small-200">
      {buttons.map((button, index) => (
        <s-grid-item key={button.key ?? index} gridColumn={index === alone ? "span 2" : "auto"}>
          <s-grid gridTemplateColumns="minmax(0, 1fr)">{button}</s-grid>
        </s-grid-item>
      ))}
    </s-grid>
  );
}
