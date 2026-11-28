import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { GatePanel } from "@/components/gate-panel";

afterEach(cleanup);

const setup = (props: Partial<React.ComponentProps<typeof GatePanel>> = {}) => {
  const onApprove = vi.fn();
  const onReject = vi.fn();
  const onCancel = vi.fn();
  render(
    <GatePanel title="Approve rough cut" onApprove={onApprove} onReject={onReject} onCancel={onCancel} {...props}>
      <div>Preview: 12 clips</div>
    </GatePanel>,
  );
  return { onApprove, onReject, onCancel, user: userEvent.setup() };
};

describe("GatePanel", () => {
  it("shows the preview and both decisions", () => {
    setup();
    expect(screen.getByText("Preview: 12 clips")).toBeTruthy();
    expect(screen.getByRole("button", { name: /approve/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /reject with note/i })).toBeTruthy();
  });

  it("approves without needing a note", async () => {
    const { user, onApprove } = setup();
    await user.click(screen.getByRole("button", { name: /approve/i }));
    expect(onApprove).toHaveBeenCalledTimes(1);
  });

  it("won't reject without a note", async () => {
    const { user, onReject } = setup();
    await user.click(screen.getByRole("button", { name: /reject with note/i }));
    expect(screen.getByRole("alert").textContent).toBe("A note is required to reject.");
    expect(onReject).not.toHaveBeenCalled();
    await user.type(screen.getByLabelText(/note/i), "   "); // spaces only still count as empty
    await user.click(screen.getByRole("button", { name: /reject with note/i }));
    expect(onReject).not.toHaveBeenCalled();
  });

  it("rejects with the trimmed note and clears the field", async () => {
    const { user, onReject } = setup();
    const field = screen.getByLabelText(/note/i) as HTMLTextAreaElement;
    await user.type(field, "  trim the intro ");
    await user.click(screen.getByRole("button", { name: /reject with note/i }));
    expect(onReject).toHaveBeenCalledWith("trim the intro");
    await waitFor(() => expect(field.value).toBe(""));
  });

  it("keeps the typed note when the request fails", async () => {
    const { user } = setup({ onReject: vi.fn().mockRejectedValue(new Error("network")) });
    const field = screen.getByLabelText(/note/i) as HTMLTextAreaElement;
    await user.type(field, "keep me");
    await user.click(screen.getByRole("button", { name: /reject with note/i }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toMatch(/note is kept/i));
    expect(field.value).toBe("keep me");
  });

  it("disables the buttons while a request is in flight", async () => {
    let finish: () => void = () => {};
    const { user } = setup({ onApprove: () => new Promise<void>((r) => { finish = r; }) });
    await user.click(screen.getByRole("button", { name: /approve/i }));
    expect((screen.getByRole("button", { name: /approve/i }) as HTMLButtonElement).disabled).toBe(true);
    finish();
    await waitFor(() => expect((screen.getByRole("button", { name: /approve/i }) as HTMLButtonElement).disabled).toBe(false));
  });

  it("shows the rework count", () => {
    setup({ rework: 1 });
    expect(screen.getByText("Rework 1 of 2")).toBeTruthy();
  });

  it("after the last rework, only approve or cancel remain", () => {
    setup({ rework: 2 });
    expect(screen.queryByRole("button", { name: /reject with note/i })).toBeNull();
    expect(screen.queryByLabelText(/note/i)).toBeNull();
    expect(screen.getByRole("button", { name: /approve/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /cancel run/i })).toBeTruthy();
  });

  it("asks before cancelling", async () => {
    const { user, onCancel } = setup({ rework: 2 });
    await user.click(screen.getByRole("button", { name: /^cancel run$/i }));
    expect(onCancel).not.toHaveBeenCalled();
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog.textContent).toMatch(/finished steps are kept/i);
  });
});
