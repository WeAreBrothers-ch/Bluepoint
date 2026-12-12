import { Link, useLocation, useNavigation } from "react-router";
import { currentMenuHref, MENU } from "../../lib/menu";

/**
 * Les cinq pages sous le pouce, sur téléphone. Sans elle, changer de page demande d'ouvrir le menu déroulant de Shopify,
 * tout en haut de l'écran, puis de choisir : deux touchers hors de portée d'une main occupée par un carton.
 * Sur un ordinateur, elle n'existe pas (voir `mobile-style.ts`) : le menu de Shopify est déjà à gauche.
 */
export function BottomNav() {
  const { pathname } = useLocation();
  // La case touchée s'allume tout de suite, sans attendre que la page soit lue dans Shopify.
  const next = useNavigation().location?.pathname;
  const current = currentMenuHref(next ?? pathname);
  return (
    <nav className="bp-menu" aria-label="Menu de l’application">
      {MENU.map(({ href, label, shortLabel, icon }) => (
        <Link key={href} to={href} className="bp-menu-link" aria-label={label} {...(href === current ? { "aria-current": "page" as const } : {})}>
          <s-icon type={icon} />
          {shortLabel}
        </Link>
      ))}
    </nav>
  );
}
