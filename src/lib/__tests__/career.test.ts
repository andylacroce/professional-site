import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import careerData from "@/data/career.json";
import {
  LINKEDIN_DESCRIPTION_LIMIT,
  allPositions,
  formatMonth,
  formatRange,
  linkedinDescription,
  monthIndex,
  renderLinkedIn,
  validateCareer,
  type Career,
} from "@/lib/career";

const career = careerData as Career;
const clone = (): Career => JSON.parse(JSON.stringify(career));
const read = (file: string) => readFileSync(path.join(process.cwd(), file), "utf8");

describe("career data", () => {
  it("is internally consistent", () => {
    expect(validateCareer(career)).toEqual([]);
  });

  it("has generated career/ files that match the data (run `npm run career:sync`)", () => {
    expect(read("career/linkedin.md")).toBe(renderLinkedIn(career));
  });

  it("keeps every LinkedIn description within the character limit", () => {
    for (const { position } of allPositions(career)) {
      expect(linkedinDescription(position).length).toBeLessThanOrEqual(LINKEDIN_DESCRIPTION_LIMIT);
    }
  });
});

describe("validateCareer", () => {
  it("flags overlapping stints", () => {
    const bad = clone();
    bad.companies[0].positions[0].start = "2023-01";
    expect(validateCareer(bad).some((p) => p.includes("overlaps"))).toBe(true);
  });

  it("flags a stint that ends before it starts", () => {
    const bad = clone();
    bad.companies[0].positions[0].end = "2020-01";
    expect(validateCareer(bad).some((p) => p.includes("ends before it starts"))).toBe(true);
  });

  it("spells out Senior in every job title", () => {
    const titles = career.companies.flatMap((c) => c.positions.map((p) => p.title));
    expect(titles.filter((t) => /\bSr\b/.test(t))).toEqual([]);
  });

  it("flags forbidden titles", () => {
    const bad = clone();
    bad.companies[0].positions[0].title = "Lead Technical Project Manager";
    expect(validateCareer(bad).some((p) => p.includes("forbidden title"))).toBe(true);
  });

  it("flags oversized LinkedIn descriptions", () => {
    const bad = clone();
    bad.companies[0].positions[0].bullets = ["x".repeat(LINKEDIN_DESCRIPTION_LIMIT + 1)];
    expect(validateCareer(bad).some((p) => p.includes("exceeds"))).toBe(true);
  });

  it("flags companies and positions that are not newest first", () => {
    const swapped = clone();
    swapped.companies.reverse();
    expect(validateCareer(swapped)).toContain("Companies are not ordered newest first");

    const reordered = clone();
    const comcast = reordered.companies.find((c) => c.id === "comcast")!;
    comcast.positions.reverse();
    expect(validateCareer(reordered).some((p) => p.includes("not newest first"))).toBe(true);
  });
});

describe("formatting", () => {
  it("formats months and ranges", () => {
    expect(formatMonth("2024-04")).toBe("Apr 2024");
    expect(formatMonth("2024-04", true)).toBe("April 2024");
    expect(formatRange({ start: "2024-04", end: "2025-06" })).toBe("Apr 2024 – Jun 2025");
    expect(formatRange({ start: "2024-04", end: null })).toBe("Apr 2024 – Present");
    expect(monthIndex("2024-02") - monthIndex("2024-01")).toBe(1);
  });

  it("rejects malformed months", () => {
    expect(() => formatMonth("2024-13")).toThrow();
  });

  it("builds LinkedIn descriptions from description and bullets", () => {
    expect(linkedinDescription({ title: "t", start: "2020-01", end: null, bullets: [] })).toBe("");
    expect(
      linkedinDescription({ title: "t", start: "2020-01", end: null, description: "d", bullets: ["a", "b"] }),
    ).toBe("d\n\n• a\n• b");
  });

  it("tells Andy how to enter remote roles and which certifications to add", () => {
    const doc = renderLinkedIn(career);
    expect(doc).toContain("Location: Seattle, Washington | Location type: Remote");
    const noCity = clone();
    noCity.companies[0].positions[0].location = undefined;
    expect(renderLinkedIn(noCity)).toContain("Location: (not set) | Location type: Remote");
    expect(doc).toContain(career.profile.headline);
    for (const paragraph of career.profile.linkedinOnlyAbout) expect(doc).toContain(paragraph);
    for (const paragraph of career.profile.siteOnlyAbout) expect(doc).not.toContain(paragraph);
    expect(doc).toContain("Minor in Computer Science");

    const pending = clone();
    expect(doc).toContain("No action. All certifications are already on LinkedIn.");
    pending.certifications = [{ name: "Test Cert", issuer: "Acme", issued: "2024-02", onLinkedIn: false }];
    expect(renderLinkedIn(pending)).toContain("- Test Cert, issued by Acme, February 2024");
    pending.certifications = [{ name: "Test Cert", issuer: "Acme", onLinkedIn: false }];
    expect(renderLinkedIn(pending)).toContain("- Test Cert, issued by Acme\n");

    const done = clone();
    done.certifications.forEach((c) => { c.onLinkedIn = true; });
    expect(renderLinkedIn(done)).toContain("No action. All certifications are already on LinkedIn.");

    const noMinor = clone();
    noMinor.education[0].minor = undefined;
    expect(renderLinkedIn(noMinor)).not.toContain("Minor in");
  });

  it("marks missing locations and current roles in generated docs", () => {
    const withCurrent = clone();
    withCurrent.companies[0].positions[0].end = null;
    expect(renderLinkedIn(withCurrent)).toContain("to Present");

    const noLocation = clone();
    noLocation.companies.find((c) => c.id === "lrn")!.positions[0].location = undefined;
    noLocation.companies.find((c) => c.id === "lrn")!.positions[0].locationType = undefined;
    expect(renderLinkedIn(noLocation)).toContain("Location: (not set)\n");
  });
});
