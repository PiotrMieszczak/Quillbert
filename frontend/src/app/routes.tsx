import { Navigate, type RouteObject } from "react-router";
import { Message } from "../screens/message/Message";
import { CampaignRoute } from "./CampaignRoute";
import { Campaigns, Home, Library, NotFound, Root, SettingsRoute } from "./pages";

/** Every address in the app (ADR-0052). An address only says what to show: what the GM may read
 *  is checked by the server on every request. */
export const routes: RouteObject[] = [
  {
    element: <Root />,
    errorElement: <Message title="Something went wrong" text="Reload the page to carry on." onRetry={() => window.location.reload()} />,
    children: [
      { index: true, element: <Home /> },
      // Signed out, Root shows the sign-in form here as at any address.
      { path: "login", element: <Navigate to="/campaigns" replace /> },
      { path: "campaigns", element: <Campaigns /> },
      { path: "library", element: <Library /> },
      { path: "settings/:tab?", element: <SettingsRoute /> },
      // One route, so the chat stays mounted between a page and what is open on it.
      { path: "c/:campaignId/:view?/:part?/:recordId?", element: <CampaignRoute /> },
      { path: "*", element: <NotFound /> },
    ],
  },
];
