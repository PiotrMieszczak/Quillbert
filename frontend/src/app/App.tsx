import { createBrowserRouter } from "react-router";
import { RouterProvider } from "react-router/dom";
import { clearDraftsBetweenCampaigns } from "./campaignDrafts";
import { routes } from "./routes";

const router = createBrowserRouter(routes);
clearDraftsBetweenCampaigns(router);

export function App() {
  return <RouterProvider router={router} />;
}
