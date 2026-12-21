import type { Screen } from "./types";

/** Master data in the sidebar. A section with several registers shows them as tabs on the page. */
export const SECTIONS: Array<{ id: string; label: string; sub: string; screens: Screen[] }> = [
  { id: "home", label: "Overview", sub: "At a glance", screens: ["home"] },
  { id: "approvals", label: "Approvals", sub: "I/C PCC and L-II", screens: ["approvals"] },
  { id: "people", label: "People", sub: "Users, delegation", screens: ["users", "delegation"] },
  { id: "organisation", label: "Organisation", sub: "Departments, centres, labs", screens: ["departments", "centres", "labs"] },
  { id: "studies", label: "Proposals", sub: "Categories, studies, templates", screens: ["categories", "types", "templates"] },
  { id: "workflow", label: "Workflow", sub: "Route, committees, calendar", screens: ["routes", "committees", "holidays", "years", "lookups"] },
  { id: "log", label: "Audit", sub: "Change log", screens: ["log"] },
];

export const TITLES: Record<Screen, string> = {
  home: "Master data", approvals: "Approvals", users: "Users and roles", delegation: "Delegation", departments: "Departments", centres: "Work centres", labs: "Laboratories",
  categories: "Categories", types: "Study types", templates: "Templates", routes: "Approval route", committees: "Committees", holidays: "Holidays", years: "Financial years", lookups: "Code lists", log: "Change log",
};

export const screenOf = (search: string): Screen => {
  const asked = new URLSearchParams(search).get("screen");
  return asked && asked in TITLES ? (asked as Screen) : "home";
};

export const sectionOf = (screen: Screen) => SECTIONS.find((section) => section.screens.includes(screen)) || SECTIONS[0];
