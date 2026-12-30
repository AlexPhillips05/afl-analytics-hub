import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { ThemeSwitcher } from "@/components/theme-switcher";
import { THEME_SCRIPT } from "@/lib/theme";

let deviceDark = false;
const listeners = new Set<() => void>();
const setDevice = (dark: boolean) => act(() => { deviceDark = dark; listeners.forEach((l) => l()); });

beforeEach(() => {
  localStorage.clear();
  document.documentElement.className = "";
  deviceDark = false;
  listeners.clear();
  vi.stubGlobal("matchMedia", () => ({
    get matches() { return deviceDark; },
    addEventListener: (_: string, l: () => void) => listeners.add(l),
    removeEventListener: (_: string, l: () => void) => listeners.delete(l),
  }));
});
afterEach(() => vi.unstubAllGlobals());

const radio = (name: string) => screen.getByRole("radio", { name });

test("light and dark only, showing the device's mode and following it", () => {
  render(<ThemeSwitcher />);
  expect(screen.getByRole("group", { name: "Colour mode" })).toBeInTheDocument();
  expect(screen.getAllByRole("radio")).toHaveLength(2);
  expect(radio("Light")).toBeChecked();
  setDevice(true);
  expect(radio("Dark")).toBeChecked();
  expect(localStorage.getItem("theme")).toBeNull();
});

test("the other mode is forced and remembered; the device's own goes back to following it", async () => {
  const user = userEvent.setup();
  render(<ThemeSwitcher />);

  await user.click(radio("Dark"));
  expect(document.documentElement).toHaveClass("dark");
  expect(localStorage.getItem("theme")).toBe("dark");
  expect(radio("Dark")).toBeChecked();

  await user.click(radio("Light"));
  expect(document.documentElement.className).toBe("");
  expect(localStorage.getItem("theme")).toBeNull();
  expect(radio("Light")).toBeChecked();
});

test("a remembered mode holds when the device changes", () => {
  localStorage.setItem("theme", "light");
  render(<ThemeSwitcher />);
  setDevice(true);
  expect(radio("Light")).toBeChecked();
});

test("the pre-paint script applies a saved choice and ignores anything else", () => {
  localStorage.setItem("theme", "dark");
  new Function(THEME_SCRIPT)();
  expect(document.documentElement).toHaveClass("dark");

  document.documentElement.className = "";
  localStorage.setItem("theme", "<script>");
  new Function(THEME_SCRIPT)();
  expect(document.documentElement.className).toBe("");
});
