import { Route } from "react-router";
import { ProtectedRoute } from "../auth/ProtectedRoute";
import { routes } from "./routes.config";

// Import all page components
import Home from "../pages/Home";
import Login from "../auth/Login";
import Dashboard from "../pages/Dashboard";
import Profile from "../pages/Profile";
import Settings from "../pages/Settings";
import MomentumLeaders from "../../stock-analysis/pages/MomentumLeaders";
import IndustryGroupExplorer from "../../stock-analysis/pages/IndustryGroupExplorer";
import Watchlist from "../../watchlist/pages/Watchlist";
import SectorRotation from "../../sector-rotation/pages/SectorRotation";
import ChartSandbox from "../../market-data/pages/ChartSandbox";
import { TradingJournal } from "../../brokerage/pages/TradingJournal";
import { PotentScan } from "../../potent-scan/pages/PotentScan";
import { ClusterDetail } from "../../potent-scan/pages/ClusterDetail";

// Map of path to component
const componentMap = {
  "/": Home,
  "/login": Login,
  "/dashboard": Dashboard,
  "/profile": Profile,
  "/settings": Settings,
  "/stock-analysis": MomentumLeaders,
  "/watchlists": Watchlist,
  "/sector-rotation": SectorRotation,
  "/industry-groups": IndustryGroupExplorer,
  "/potent-scan": PotentScan,
  "/potent-scan/clusters/:id": ClusterDetail,
  "/chart-sandbox": ChartSandbox,
  "/journal": TradingJournal,
} as const;

export function generateRoutes() {
  return routes
    .map((route) => {
      const Component = componentMap[route.path as keyof typeof componentMap];

      if (!Component) {
        console.warn(`No component found for route: ${route.path}`);
      }

      if (route.isProtected) {
        return (
          <Route
            key={route.path}
            path={route.path}
            element={
              <ProtectedRoute>
                <Component />
              </ProtectedRoute>
            }
          />
        );
      }

      return (
        <Route key={route.path} path={route.path} element={<Component />} />
      );
    })
    .filter(Boolean);
}
