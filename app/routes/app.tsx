import type { HeadersFunction, LoaderFunctionArgs } from "react-router";
import { isRouteErrorResponse, Outlet, useLoaderData, useRouteError, useRouteLoaderData } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { AppProvider } from "@shopify/shopify-app-react-router/react";
import { authenticate } from "../shopify.server";
import { BottomNav } from "../components/mobile/BottomNav";
import { ProblemPanel } from "../components/ProblemPage";
import { readRequiredEnv } from "../lib/core/env.server";
import { MENU } from "../lib/menu";

/** Coque de l'app intégrée : authentification, App Bridge et les deux menus (celui de Shopify, et la barre du bas sur téléphone). */

interface AppLoaderData {
  readonly apiKey: string;
}

export const loader = async ({ request }: LoaderFunctionArgs): Promise<AppLoaderData> => {
  await authenticate.admin(request);
  // La clé API (publique) est nécessaire à App Bridge ; le secret ne quitte jamais le serveur.
  return { apiKey: readRequiredEnv("SHOPIFY_API_KEY") };
};

function AppNav() {
  return (
    <s-app-nav>
      {/*
        Cinq pages seulement, le travail de tous les jours. Les autres se trouvent là où on les cherche :
        « Toutes les commandes » dans Livraisons (onglet « Toutes »), « Litres vendus » dans Stock,
        « Informations de l'entreprise » dans Factures.
      */}
      {MENU.map(({ href, label }) => (
        <s-link key={href} href={href}>
          {label}
        </s-link>
      ))}
    </s-app-nav>
  );
}

export default function App() {
  const { apiKey } = useLoaderData<typeof loader>();

  return (
    <AppProvider apiKey={apiKey}>
      <AppNav />
      <Outlet />
      <BottomNav />
    </AppProvider>
  );
}

/**
 * Les réponses lancées par l'authentification Shopify passent par `boundary.error` (elle en a besoin).
 * Une vraie panne d'une page garde le menu et affiche un message simple en français.
 */
export function ErrorBoundary() {
  const error = useRouteError();
  const data = useRouteLoaderData<typeof loader>("routes/app");
  const notFound = isRouteErrorResponse(error) && error.status === 404;
  if (isRouteErrorResponse(error) && !notFound) return boundary.error(error);
  // Sans clé API, pas de menu possible : la page d'erreur générale prend le relais.
  if (data === undefined) throw error;
  return (
    <AppProvider apiKey={data.apiKey}>
      <AppNav />
      <ProblemPanel notFound={notFound} />
      <BottomNav />
    </AppProvider>
  );
}

export const headers: HeadersFunction = (headersArgs) => boundary.headers(headersArgs);
