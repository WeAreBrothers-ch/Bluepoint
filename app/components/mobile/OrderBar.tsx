import { useEffect, useState, type RefObject } from "react";
import { createPortal } from "react-dom";

/**
 * Sur téléphone, dès qu'un vin est choisi : le total reste visible en bas de l'écran, avec un bouton qui mène à la suite.
 * La liste des vins est longue ; sans cette barre, il faut descendre jusqu'au bout pour connaître le prix ou enregistrer.
 *
 * La barre prend la place du menu du bas tant que la commande n'est pas enregistrée : un toucher à côté
 * ne fait pas perdre les vins déjà choisis. Elle s'efface quand la suite est déjà à l'écran.
 */

interface OrderBarProps {
  /** Ex. « 18 bouteilles ». */
  readonly summary: string;
  /** Ex. « CHF 648.00 », ou « Calcul du prix… » ; `null` quand le total n'est calculé qu'à l'enregistrement. */
  readonly amount: string | null;
  readonly action: string;
  /** La partie de la page où mène le bouton. */
  readonly target: RefObject<HTMLElement>;
  /** La fin du formulaire : une fois à l'écran, la barre ne sert plus. */
  readonly end: RefObject<HTMLElement>;
}

function useOnScreen(ref: RefObject<HTMLElement>): boolean {
  const [onScreen, setOnScreen] = useState(false);
  useEffect(() => {
    const element = ref.current;
    if (element === null) return undefined;
    const observer = new IntersectionObserver(([entry]) => setOnScreen(entry?.isIntersecting ?? false));
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);
  return onScreen;
}

export function OrderBar({ summary, amount, action, target, end }: OrderBarProps) {
  const finished = useOnScreen(end);
  const goOn = () => {
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    target.current?.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "start" });
  };

  // Posée directement dans <body> : à l'intérieur d'un composant Polaris, « fixée en bas » pourrait vouloir dire
  // en bas de la page et non de l'écran. N'apparaît qu'après un toucher, donc jamais côté serveur.
  return createPortal(
    <div className="bp-order-started">
      {finished ? null : (
        <div className="bp-total" role="region" aria-label="Commande en cours">
          <div className="bp-total-text">
            {amount === null ? null : <span className="bp-total-amount">{amount}</span>}
            <span>{summary}</span>
          </div>
          <s-button variant="primary" onClick={goOn}>
            {action}
          </s-button>
        </div>
      )}
    </div>,
    document.body,
  );
}
