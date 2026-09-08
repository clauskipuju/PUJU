import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";

import App from "./App";
import "./index.css";

import { ActivityCountsProvider } from "./context/ActivityCountsContext";
import { AuthProvider } from "./context/AuthContext";
import { LanguageProvider } from "./context/LanguageContext";
import { LatestListingsProvider } from "./context/LatestListingsContext";
import { PageAppearanceProvider } from "./context/PageAppearanceContext";
import { UnreadMessagesProvider } from "./context/UnreadMessagesContext";

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <LanguageProvider>
          <UnreadMessagesProvider>
            <ActivityCountsProvider>
              <LatestListingsProvider>
                <PageAppearanceProvider>
                  <App />
                </PageAppearanceProvider>
              </LatestListingsProvider>
            </ActivityCountsProvider>
          </UnreadMessagesProvider>
        </LanguageProvider>
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>
);
