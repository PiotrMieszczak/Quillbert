import type { ReactNode } from "react";
import { MemoryRouter, Route, Routes } from "react-router";
import { AtRecord } from "./AtRecord";

/** For tests: renders a page's parts at an address in campaign c1. A page that follows its
 *  address is given as a function of the record in it. */
export const inCampaign = (node: ReactNode | ((record: string | null) => ReactNode), at = "npcs") => (
  <MemoryRouter initialEntries={[`/c/c1/${at}`]}>
    <Routes>
      <Route path="/c/:campaignId/:view/:record?/*" element={typeof node === "function" ? <AtRecord page={node} /> : node} />
    </Routes>
  </MemoryRouter>
);
