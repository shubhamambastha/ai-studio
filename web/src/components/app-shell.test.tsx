import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, it, vi } from "vitest";
import { AppShell } from "./app-shell";
import { SidebarTrigger, useSidebar } from "./ui/sidebar";

let pathname = "/";
vi.mock("next/navigation", () => ({ usePathname: () => pathname }));

const State = () => <p>{useSidebar().state}</p>;
const ui = () => <AppShell><SidebarTrigger /><State /></AppShell>;
const toggle = () => userEvent.click(screen.getByRole("button", { name: "Toggle Sidebar" }));

beforeEach(() => {
  pathname = "/";
  localStorage.clear();
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("collapses, and is still collapsed on the next visit", async () => {
  render(ui());
  screen.getByText("expanded");
  await toggle();
  screen.getByText("collapsed");
  cleanup();
  render(ui());
  screen.getByText("collapsed");
});

it("starts slim on analytics, and opening it there leaves the remembered choice alone", async () => {
  localStorage.setItem("sidebar", "collapsed");
  pathname = "/youtube/analytics";
  const { rerender } = render(ui());
  screen.getByText("collapsed");
  await toggle();
  screen.getByText("expanded");
  pathname = "/";
  rerender(ui());
  screen.getByText("collapsed");
});
