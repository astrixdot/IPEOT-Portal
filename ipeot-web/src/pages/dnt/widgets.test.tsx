import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ChangeRequestForm, DecisionPanel, FormRenderer, changeDestination, delayDays } from "./widgets";

describe("form renderer", () => {
  it("renders catalogue fields, including the business and project owner", () => {
    const html = renderToStaticMarkup(createElement(FormRenderer, {
      values: { business_owner: "Pipeline" },
      onChange: () => {},
      fields: [
        { page_name: "Plan", section_name: "Owners", field_key: "business_owner", label: "Business owner", field_type: "text", required: true, options: null },
        { page_name: "Plan", section_name: "Owners", field_key: "project_owner", label: "Project owner", field_type: "text", required: true, options: null },
        { page_name: "Plan", section_name: "Timeline and priority", field_key: "priority", label: "Priority", field_type: "select", required: false, options: ["HIGH", "MEDIUM", "LOW"] },
      ],
    }));
    expect(html).toContain("Business owner");
    expect(html).toContain("Project owner");
    expect(html).toContain("HIGH");
    expect(html).toContain("Pipeline");
  });
});

describe("decision panel", () => {
  it("asks for remarks except when the line is already decided", () => {
    const open = renderToStaticMarkup(createElement(DecisionPanel, {
      onDecide: () => {},
      line: { agenda_item_id: 1, proposal_no: "DNT/DI/26-27/0001", title: "Case", planned_end: "2027-06-30", cis_status: "CLEARED", ciso_status: null, carried_from_agenda_item_id: 9, decision: null },
    }));
    expect(open).toContain("Carried forward");
    expect(open).toContain("Record decision");
    const closed = renderToStaticMarkup(createElement(DecisionPanel, {
      onDecide: () => {},
      line: { agenda_item_id: 1, proposal_no: "DNT/DI/26-27/0001", title: "Case", planned_end: "2027-06-30", cis_status: null, ciso_status: null, carried_from_agenda_item_id: null, decision: "CLEARED" },
    }));
    expect(closed).toContain("Recorded: CLEARED");
    expect(closed).not.toContain("Record decision");
  });
});

describe("change request form", () => {
  it("shows whether the slip stays with the work centre or goes to Chief Digital", () => {
    expect(delayDays("2027-06-30", "2027-07-30")).toBe(30);
    expect(changeDestination(30, 30)).toBe("Work centre");
    expect(changeDestination(31, 30)).toBe("Chief Digital");
    const html = renderToStaticMarkup(createElement(ChangeRequestForm, { baselineEnd: "2027-06-30", tolerance: 30, onSubmit: () => {} }));
    expect(html).toContain("Baseline 1 ends 2027-06-30");
    expect(html).toContain("Enter a date to see the route.");
  });
});
