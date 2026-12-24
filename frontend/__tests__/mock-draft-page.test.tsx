import { render, screen } from "@testing-library/react";
import { expect, test } from "vitest";

import MockDraftPage, { metadata } from "@/app/fantasy/mock-draft/page";

test("the Mock draft page is a coming-soon placeholder", () => {
  render(<MockDraftPage />);
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Mock draft");
  expect(screen.getByText("Coming soon")).toBeInTheDocument();
  expect(metadata.title).toBe("Mock draft");
});
