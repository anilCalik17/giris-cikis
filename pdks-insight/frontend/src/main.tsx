import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import "@fontsource/instrument-sans/400.css";
import "@fontsource/instrument-sans/500.css";
import "@fontsource/instrument-sans/600.css";
import "@fontsource/instrument-sans/700.css";
import "./styles.css";
import { FilterProvider } from "@/lib/filters";
import { Layout } from "@/components/Layout";
import Overview from "@/pages/Overview";
import Discipline from "@/pages/Discipline";
import WorkHours from "@/pages/WorkHours";
import OffDays from "@/pages/OffDays";
import Units from "@/pages/Units";
import Person from "@/pages/Person";
import Compare from "@/pages/Compare";

const qc = new QueryClient({ defaultOptions: { queries: { refetchOnWindowFocus: false, staleTime: 5 * 60_000 } } });

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <QueryClientProvider client={qc}>
      <BrowserRouter>
        <FilterProvider>
          <Routes>
            <Route element={<Layout />}>
              <Route index element={<Overview />} />
              <Route path="mesai" element={<Discipline />} />
              <Route path="sure" element={<WorkHours />} />
              <Route path="tatil" element={<OffDays />} />
              <Route path="birimler" element={<Units />} />
              <Route path="kisi/:id" element={<Person />} />
              <Route path="karsilastir" element={<Compare />} />
            </Route>
          </Routes>
        </FilterProvider>
      </BrowserRouter>
    </QueryClientProvider>
  </React.StrictMode>,
);
