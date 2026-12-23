import { act, fireEvent, render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";

import { TrendsControls } from "@/components/trends-controls";
import { parseTrendsParams } from "@/lib/trends";

const push = vi.fn();
const replace = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, replace }) }));

test("typing in the search box updates the URL in place after a pause, without a limit", () => {
  vi.useFakeTimers();
  try {
    render(<TrendsControls params={parseTrendsParams({ limit: "60" })}
                           seasons={[{ season: 2026, source: "backtest", rounds: [4, 5] }]} season={2026} round={4} />);
    const box = screen.getByRole("searchbox", { name: "Search players" });
    fireEvent.change(box, { target: { value: "Daic" } });
    expect(replace).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(250));
    expect(replace).toHaveBeenCalledTimes(1);
    const href = replace.mock.calls[0][0] as string;
    expect(href).toMatch(/^\/fantasy\/trends\?/);
    expect(href).toContain("q=Daic");
    expect(href).not.toContain("limit");
  } finally {
    vi.useRealTimers();
  }
});
