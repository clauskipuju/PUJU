import { createElement } from "react";
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import AdminModerationBoard from "../../components/admin/AdminModerationBoard.jsx";
import { filterAdminQueue } from "./adminQueue.js";

describe("admin queue helpers", () => {
  const listings = [
    { id: "p1", title: "Pending", moderationStatus: "pending", ownerId: "o1" },
    { id: "f1", title: "Flagged", moderationStatus: "flagged", ownerId: "o2" },
  ];
  const reports = [{ propertyId: "p1", reporterId: "u1" }];

  it("filters pending, flagged, and reported tabs", () => {
    expect(filterAdminQueue(listings, reports, "pending").map((item) => item.id)).toEqual([
      "p1",
    ]);
    expect(filterAdminQueue(listings, reports, "flagged").map((item) => item.id)).toEqual([
      "f1",
    ]);
    expect(filterAdminQueue(listings, reports, "reported").map((item) => item.id)).toEqual([
      "p1",
    ]);
    expect(
      filterAdminQueue(
        [{ id: "legacy", title: "Old room" }, ...listings],
        reports,
        "all"
      ).find((item) => item.id === "legacy")?.moderationStatus
    ).toBe("legacy");
    expect(
      filterAdminQueue([{ id: "legacy", title: "Old room" }], [], "approved")
    ).toEqual([]);
  });

  it("does not render the admin board for ordinary users", () => {
    const html = renderToStaticMarkup(
      createElement(AdminModerationBoard, {
        isAdmin: false,
        listings,
        reports,
      })
    );

    expect(html).toBe("");
  });
});
