/**
 * Flèche « Retour », à la place que Shopify lui réserve devant le titre de la page.
 * En bouton ordinaire, elle disparaissait dans le menu « … » sur un téléphone.
 */
export function BackLink({ href, children }: { readonly href: string; readonly children: string }) {
  return (
    <s-link slot="breadcrumb-actions" href={href}>
      {children}
    </s-link>
  );
}
