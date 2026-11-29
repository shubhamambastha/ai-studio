import { describe, expect, it } from "vitest";
import { addVersion, applyProposal, clock, makeProposal, sceneAt, type Scene } from "@/lib/editing";

const scene = (n: number, start: number, end: number): Scene => ({
  id: `s${n}`, n, start, end, summary: `Scene ${n}`, decisions: [], effects: [], broll: [], status: "unchanged",
});
const scenes = [scene(1, 0, 40), scene(2, 40, 130), scene(3, 130, 235)];

describe("clock", () => {
  it("formats seconds as mm:ss", () => {
    expect(clock(0)).toBe("00:00");
    expect(clock(65)).toBe("01:05");
    expect(clock(521)).toBe("08:41");
  });
});

describe("sceneAt", () => {
  it("finds the scene that contains a time, and falls back to the last one", () => {
    expect(sceneAt(scenes, 0).n).toBe(1);
    expect(sceneAt(scenes, 40).n).toBe(2);
    expect(sceneAt(scenes, 9999).n).toBe(3);
  });
});

describe("makeProposal", () => {
  it("picks the action from the words in the request", () => {
    expect(makeProposal("Make this section shorter", scenes, "s2").action).toBe("Shorten");
    expect(makeProposal("add a subtle zoom when I mention Proxmox", scenes, "s2").action).toBe("Add zoom");
    expect(makeProposal("Add B-roll showing a server rack", scenes, "s2").action).toBe("Add B-roll");
    expect(makeProposal("Remove the repeated explanation", scenes, "s2").action).toBe("Remove");
    expect(makeProposal("Add an animated diagram", scenes, "s2").action).toBe("Add graphic");
  });

  it("uses scene numbers named in the request", () => {
    expect(makeProposal("shorten scene 3", scenes, "s1").affected).toEqual(["s3"]);
    expect(makeProposal("add zoom in scenes 1 and 3", scenes).affected).toEqual(["s1", "s3"]);
  });

  it("falls back to the selected scene, then scene 1", () => {
    expect(makeProposal("make it shorter", scenes, "s2").affected).toEqual(["s2"]);
    expect(makeProposal("make it shorter", scenes).affected).toEqual(["s1"]);
  });

  it("ignores scene numbers that don't exist", () => {
    expect(makeProposal("shorten scene 9", scenes, "s2").affected).toEqual(["s2"]);
  });

  it("still returns a proposal when no action word matches", () => {
    const p = makeProposal("do something nice", scenes, "s2");
    expect(p.action).toBe("Edit");
    expect(p.changes).toHaveLength(1);
  });
});

describe("applyProposal", () => {
  it("marks only the affected scenes as modified, without changing the input", () => {
    const p = makeProposal("shorten scene 2", scenes);
    const out = applyProposal(scenes, p);
    expect(out.map((s) => s.status)).toEqual(["unchanged", "modified", "unchanged"]);
    expect(out[1].decisions).toEqual(p.changes);
    expect(scenes[1].status).toBe("unchanged");
    expect(scenes[1].decisions).toEqual([]);
  });
});

describe("addVersion", () => {
  it("adds to the end and keeps every earlier version as it was", () => {
    const v1 = addVersion([], scenes, "Initial plan", "10:00");
    const v2 = addVersion(v1, applyProposal(scenes, makeProposal("shorten scene 1", scenes)), "Shortened scene 1", "10:05");
    expect(v2.map((v) => v.id)).toEqual(["v1", "v2"]);
    expect(v2[0]).toBe(v1[0]);
    expect(v2[0].scenes[0].status).toBe("unchanged");
    expect(v2[1].scenes[0].status).toBe("modified");
  });
});
