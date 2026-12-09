import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, test } from "vitest";

import { ThemeSwitcher } from "@/components/theme-switcher";
import { THEME_SCRIPT } from "@/lib/theme";

beforeEach(() => {
  localStorage.clear();
  document.documentElement.className = "";
});

test("defaults to matching the device", () => {
  render(<ThemeSwitcher />);

  expect(screen.getByRole("group", { name: "Colour mode" })).toBeInTheDocument();
  expect(screen.getByRole("radio", { name: "Match device" })).toBeChecked();
});

test("forcing dark or light sets the class on <html> and remembers it; device clears both", async () => {
  const user = userEvent.setup();
  render(<ThemeSwitcher />);

  await user.click(screen.getByRole("radio", { name: "Dark" }));
  expect(document.documentElement).toHaveClass("dark");
  expect(localStorage.getItem("theme")).toBe("dark");
  expect(screen.getByRole("radio", { name: "Dark" })).toBeChecked();

  await user.click(screen.getByRole("radio", { name: "Light" }));
  expect(document.documentElement).toHaveClass("light");
  expect(document.documentElement).not.toHaveClass("dark");

  await user.click(screen.getByRole("radio", { name: "Match device" }));
  expect(document.documentElement.className).toBe("");
  expect(localStorage.getItem("theme")).toBeNull();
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
