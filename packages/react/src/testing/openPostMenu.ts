import { fireEvent, screen } from "@testing-library/react";

/** Opens the "⋯" menu of a post card, which holds its publish toggle, Edit and Delete. */
export async function openPostMenu(): Promise<void> {
  fireEvent.click(await screen.findByRole("button", { name: "More actions" }));
}
