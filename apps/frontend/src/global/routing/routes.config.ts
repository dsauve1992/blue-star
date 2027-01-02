export interface RouteConfig {
  path: string;
  label: string;
  isProtected: boolean;
  showInNavigation: boolean;
  navigationPath?: string;
}

export const routes: RouteConfig[] = [
  {
    path: "/",
    label: "Home",
    isProtected: false,
    showInNavigation: true,
  },
  {
    path: "/login",
    label: "Login",
    isProtected: false,
    showInNavigation: false,
  },
  {
    path: "/dashboard",
    label: "Dashboard",
    isProtected: true,
    showInNavigation: true,
  },
  {
    path: "/profile",
    label: "Profile",
    isProtected: true,
    showInNavigation: true,
  },
  {
    path: "/settings",
    label: "Settings",
    isProtected: true,
    showInNavigation: true,
  },
  {
    path: "/stock-analysis",
    label: "Stock Analysis",
    isProtected: true,
    showInNavigation: true,
  },
  {
    path: "/watchlists",
    label: "Watchlists",
    isProtected: true,
    showInNavigation: true,
  },
  {
    path: "/sector-rotation",
    label: "Sector Rotation",
    isProtected: true,
    showInNavigation: true,
  },
  {
    path: "/industry-groups",
    label: "Industry Groups",
    isProtected: true,
    showInNavigation: true,
  },
  {
    path: "/potent-scan",
    label: "Potent",
    isProtected: true,
    showInNavigation: true,
  },
  {
    path: "/potent-scan/clusters/:id",
    label: "Cluster",
    isProtected: true,
    showInNavigation: false,
  },
  {
    path: "/journal",
    label: "Trading Journal",
    isProtected: true,
    showInNavigation: true,
  },
  {
    path: "/chart-sandbox",
    label: "Chart Sandbox",
    isProtected: true,
    showInNavigation: true,
  },
];

export const getPublicRoutes = () =>
  routes.filter((route) => !route.isProtected);
export const getProtectedRoutes = () =>
  routes.filter((route) => route.isProtected);
export const getNavigationRoutes = (isAuthenticated: boolean) =>
  routes.filter(
    (route) =>
      route.showInNavigation && (!route.isProtected || isAuthenticated),
  );
