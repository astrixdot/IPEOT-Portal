import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { BadgeCheck, Building2, ChevronRight, FileText, Flag, History, LayoutGrid, Users } from "lucide-react";
import { SECTIONS, TITLES, screenOf, sectionOf } from "../pages/masters/sections";
import { cx } from "../lib/format";

const GROUP_ICONS: Record<string, typeof LayoutGrid> = {
  home: LayoutGrid,
  approvals: BadgeCheck,
  people: Users,
  organisation: Building2,
  studies: FileText,
  workflow: Flag,
  log: History,
};

/** Master data groups under the sidebar item: a group opens to list its registers. */
export function MasterDataNav({
  basePath,
  approver,
  pending,
  onNavigate,
}: {
  basePath: "/pcc/masters" | "/admin/masters";
  approver: boolean;
  pending: number;
  onNavigate?: () => void;
}) {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const asked = screenOf(params.toString());
  const mdScreen = asked === "approvals" && !approver ? "home" : asked;
  const mdSection = sectionOf(mdScreen).id;
  const [mdOpen, setMdOpen] = useState<string | null>(mdSection);
  useEffect(() => setMdOpen(mdSection), [mdSection]);

  const go = (screen: string) => {
    onNavigate?.();
    navigate(screen === "home" ? basePath : `${basePath}?screen=${screen}`);
  };

  return (
    <ul className="md-side" aria-label="Master data">
      {SECTIONS.filter((group) => group.id !== "approvals" || approver).map((group) => {
        const Icon = GROUP_ICONS[group.id] || LayoutGrid;
        const single = group.screens.length === 1;
        const open = !single && mdOpen === group.id;
        const here = mdSection === group.id;
        const count = group.id === "approvals" ? pending : single ? 0 : group.screens.length;
        return (
          <li key={group.id}>
            <button
              type="button"
              className={cx("md-side-group", here && "here", single && here && "on")}
              aria-expanded={single ? undefined : open}
              aria-current={single && here ? "page" : undefined}
              onClick={() => (single ? go(group.screens[0]) : setMdOpen(open ? null : group.id))}
            >
              <Icon className="size-[17px] shrink-0 text-[#6b5320]" strokeWidth={1.8} />
              <span className="flex-1 whitespace-nowrap">{group.label}</span>
              {count ? <span className={cx("md-side-n", group.id === "approvals" && "gold")}>{count}</span> : null}
              {single ? null : <ChevronRight className={cx("size-[14px] shrink-0 text-wc-ink3 transition-transform", open && "rotate-90")} />}
            </button>
            {open ? (
              <ul>
                {group.screens.map((id) => (
                  <li key={id}>
                    <button type="button" className={cx("md-side-item", mdScreen === id && "on")} aria-current={mdScreen === id ? "page" : undefined} onClick={() => go(id)}>
                      {TITLES[id]}
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
