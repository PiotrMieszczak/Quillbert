// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Message } from "../../model/types";
import { TalkBubble, type TalkView } from "./TalkBubble";

afterEach(cleanup);

const line = (role: Message["role"], content: string, changes: Partial<Message> = {}): Message => ({ id: "9", role, content, citations: [], ...changes });

const view = (changes: Partial<TalkView> = {}): TalkView => ({ name: "Vespera", portrait: null, onCheck: vi.fn(), onKeep: vi.fn(), ...changes });

describe("TalkBubble", () => {
  it("shows the GM's asides as GM chips", () => {
    render(<TalkBubble message={line("user", "[Insight — success] Who else has it?")} talk={view()} last />);
    expect(screen.getByText("GM")).toBeTruthy();
    expect(screen.getByText("Insight — success")).toBeTruthy();
    expect(screen.getByText("Who else has it?")).toBeTruthy();
  });

  it("offers the check's outcomes on the last reply and sends the GM's pick", () => {
    const talk = view();
    const reply = line("assistant", '*Pauses.*\n"A courier."\n[Insight DC 15 — success] Rehearsed.\n[failure] Calm.');
    render(<TalkBubble message={reply} talk={talk} last />);

    expect(screen.getByText("Pauses.").className).toMatch(/gesture/);
    expect(screen.getByText('"A courier."').className).toMatch(/speech/);
    expect(screen.getByRole("region", { name: "Insight DC 15 check" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Passed" }));
    expect(talk.onCheck).toHaveBeenCalledWith("[Insight — success]");
  });

  it("offers no pick on an older reply, and keeps a reply in the notes", () => {
    const talk = view();
    const reply = line("assistant", '"A courier."\n[Insight — success] Rehearsed.\n[failure] Calm.');
    render(<TalkBubble message={reply} talk={talk} last={false} />);

    expect(screen.queryByRole("button", { name: "Passed" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Keep in notes" }));
    expect(talk.onKeep).toHaveBeenCalledWith(reply.content);
  });

  it("shows what the reply made up apart from the speech", () => {
    render(<TalkBubble message={line("assistant", '"Bring me the ledger."\n[New: the dyers’ ledger; 40 gold]')} talk={view()} last />);
    expect(screen.getByText("New · not canon")).toBeTruthy();
    expect(screen.getByText("the dyers’ ledger; 40 gold")).toBeTruthy();
    expect(screen.queryByText(/\[New/)).toBeNull();
  });

  it("says when the provider's content filter stopped the reply", () => {
    render(<TalkBubble message={line("assistant", '"The rite begins at"', { filtered: true })} talk={view()} last />);
    expect(screen.getByText(/content filter stopped this reply/)).toBeTruthy();
  });

  it("names what it is doing before the first words", () => {
    render(<TalkBubble message={line("assistant", "", { phase: "waiting" })} talk={view()} last />);
    expect(screen.getByText("Reading Vespera’s record")).toBeTruthy();
  });
});
