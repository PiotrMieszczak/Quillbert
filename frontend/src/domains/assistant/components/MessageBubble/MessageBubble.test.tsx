// @vitest-environment jsdom
import { cleanup, fireEvent, render as mount, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { inCampaign } from "../../../../lib/inCampaign";
import type { Message } from "../../model/types";
import { MessageBubble } from "./MessageBubble";
import { paragraphs } from "./paragraphs";

afterEach(cleanup);

const render = (node: React.ReactNode) => mount(inCampaign(node));

const reply = (changes: Partial<Message>): Message => ({
  id: "57",
  role: "assistant",
  content: "Not in your material.",
  citations: [],
  searched: "Searched 2 documents · 0 passages",
  ...changes,
});

describe("MessageBubble", () => {
  it("names each draft while the reply writes it", () => {
    const live = reply({ content: "", phase: "streaming", drafting: ["Yae", "a character"] });
    render(<MessageBubble message={live} onLeave={vi.fn()} onAddDocuments={vi.fn()} />);

    expect(screen.getByText("Drafted Yae")).toBeTruthy();
    expect(screen.getByText("Drafting a character…")).toBeTruthy();
    expect(screen.queryByText("Writing the answer")).toBeNull();
  });

  it("says which draft is on its way under text already written", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    const live = reply({ content: "Here they are.", phase: "streaming", drafting: ["Eihei"] });
    render(<MessageBubble message={live} onLeave={vi.fn()} onAddDocuments={vi.fn()} />);

    expect(screen.getByText("Drafting Eihei…")).toBeTruthy();
    vi.unstubAllGlobals();
  });

  it("offers next steps under a refused reply", () => {
    const onAddDocuments = vi.fn();
    render(<MessageBubble message={reply({ refused: true })} onLeave={vi.fn()} onAddDocuments={onAddDocuments} />);

    expect(screen.getByText("Searched 2 documents · 0 passages")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Add documents" }));
    expect(onAddDocuments).toHaveBeenCalledOnce();
  });

  it("draws bold text and lists instead of their Markdown marks", () => {
    const content = "**Idea:** **The Crown** waits.\n- **The bargain:** a map\n- The road\n\n## The crypt\nIt is old [S1].";
    const citation = { label: "S1", documentId: "4", filename: "notes.md", page: null, heading: null, attribution: null };
    const { container } = render(<MessageBubble message={reply({ content, citations: [citation as Message["citations"][number]] })} onLeave={vi.fn()} onAddDocuments={vi.fn()} />);

    expect(container.textContent).not.toMatch(/\*|#|Idea:/);
    expect(screen.getByText("The Crown").tagName).toBe("STRONG");
    expect(screen.getAllByRole("listitem").slice(0, 2).map((item) => item.textContent)).toEqual(["The bargain: a map", "The road"]);
    expect(container.querySelectorAll("sup")).toHaveLength(1);
  });

  it("does not call Quillbert's questions ideas, but still marks a claim", () => {
    const marks = (content: string) => paragraphs(content, new Set()).map(({ idea }) => idea);
    expect(marks("Let’s find the right adventure.\n\n- What mood? (a heist, horror)\n- How long should it run?")).toEqual([false, false]);
    expect(marks("Tell me more:\n- What mood?\n- How long?")).toEqual([false]);
    expect(marks("Selma works for the Vales. Shall she lie?")).toEqual([true]);
    expect(marks("Three hooks:\n- Selma lies.\n- Who burned the pier?")).toEqual([true]);
    expect(marks("Idea: ask them\n- Who?\n- Why?")).toEqual([true]);
  });

  it("shows no next steps under an answer", () => {
    render(<MessageBubble message={reply({ content: "A grapple is… [S1]" })} onLeave={vi.fn()} onAddDocuments={vi.fn()} />);

    expect(screen.queryByRole("button", { name: "Add documents" })).toBeNull();
  });

  it("says when the provider's content filter stopped the reply", () => {
    render(<MessageBubble message={reply({ content: "Idea: the rite", filtered: true })} onLeave={vi.fn()} onAddDocuments={vi.fn()} />);

    expect(screen.getByText(/content filter stopped this reply/)).toBeTruthy();
    expect(screen.queryByText(/Cut off at the length limit/)).toBeNull();
  });

  it("says when the length limit cut the reply", () => {
    render(
      <MessageBubble message={reply({ content: "Idea: the gate opens onto", truncated: true })} onLeave={vi.fn()} onAddDocuments={vi.fn()} />,
    );

    expect(screen.getByText(/Cut off at the length limit/)).toBeTruthy();
  });

  it("says nothing about length under a finished reply", () => {
    render(<MessageBubble message={reply({ content: "A grapple is… [S1]" })} onLeave={vi.fn()} onAddDocuments={vi.fn()} />);

    expect(screen.queryByText(/Cut off/)).toBeNull();
  });

  it("names a citation marker for screen readers", () => {
    const { container } = render(
      <MessageBubble message={reply({ content: "A grapple is… [S2]" })} onLeave={vi.fn()} onAddDocuments={vi.fn()} />,
    );

    expect(container.querySelector("sup")?.textContent).toBe("source 2");
  });

  it("marks a paragraph with no resolved citation as an idea", () => {
    const citation = { label: "S1", documentId: "7", filename: "SRD.pdf", page: 177, heading: null, attribution: null };
    render(
      <MessageBubble
        message={reply({
          content: "Grappling uses Athletics. [S1]\n\nIdea: let the ogre grapple twice.\n\nSee also [S9].",
          citations: [citation],
        })}
        onLeave={vi.fn()}
        onAddDocuments={vi.fn()}
      />,
    );

    expect(screen.getAllByText("Idea — not from your material")).toHaveLength(2);
    expect(screen.getByText("let the ogre grapple twice.")).toBeTruthy();
  });

  it("labels Crucible's numbers as the engine's, not as an idea", () => {
    render(
      <MessageBubble
        message={reply({ content: "The party wins 592 of 1,000 fights. [S1] [Crucible]", citations: [] })}
        onLeave={vi.fn()}
        onAddDocuments={vi.fn()}
      />,
    );

    expect(screen.getByText("From Crucible")).toBeTruthy();
    expect(screen.getByText("The party wins 592 of 1,000 fights.")).toBeTruthy();
    expect(screen.queryByText("Idea — not from your material")).toBeNull();
  });

  it("labels what comes from the open page, not as an idea", () => {
    render(<MessageBubble message={reply({ content: "Yae wants the bell. [Screen]", citations: [] })} onLeave={vi.fn()} onAddDocuments={vi.fn()} />);

    expect(screen.getByText("From your screen")).toBeTruthy();
    expect(screen.getByText("Yae wants the bell.")).toBeTruthy();
    expect(screen.queryByText("Idea — not from your material")).toBeNull();
  });

  it("does not mark a refusal as an idea, only the ideas after it", () => {
    render(
      <MessageBubble
        message={reply({ refused: true, content: "Not in your material.\n\nIdea: about 400 people." })}
        onLeave={vi.fn()}
        onAddDocuments={vi.fn()}
      />,
    );

    expect(screen.getAllByText("Idea — not from your material")).toHaveLength(1);
    expect(screen.getByText("Not in your material.")).toBeTruthy();
  });
});

describe("paragraphs", () => {
  it("treats only resolved labels as cited", () => {
    const blocks = paragraphs("A [S1, S2]\n\nB [S3]\n\n  \n\nC\n\nIdea: D [S2]", new Set(["S2"]));

    expect(blocks).toEqual([
      { text: "A [S1, S2]", idea: false },
      { text: "B [S3]", idea: true },
      { text: "C", idea: true },
      // The model called it an idea; a citation on it does not make it a fact.
      { text: "Idea: D [S2]", idea: true },
    ]);
  });

  it("splits an idea off the cited line right above it", () => {
    const blocks = paragraphs("- The gate is sealed. [S1]\nIdea: Vessa left it open.\n\nThe ring opens it. [S1]", new Set(["S1"]));

    expect(blocks).toEqual([
      { text: "- The gate is sealed. [S1]", idea: false },
      { text: "Idea: Vessa left it open.", idea: true },
      { text: "The ring opens it. [S1]", idea: false },
    ]);
  });

  it("marks Crucible's numbers as the engine's, without labels", () => {
    const blocks = paragraphs("The party wins 592. [S1] [Crucible]\n\nIdea: Rest first. [Crucible]\n\nGrapples use Athletics. [S1]", new Set(["S1"]));
    expect(blocks).toEqual([
      { text: "The party wins 592.", idea: false, from: "crucible" },
      { text: "Idea: Rest first.", idea: true },
      { text: "Grapples use Athletics. [S1]", idea: false },
    ]);
  });

  it("does not split on idea in the middle of a line", () => {
    const blocks = paragraphs("Her idea: keep the ring. [S1]", new Set(["S1"]));

    expect(blocks).toEqual([{ text: "Her idea: keep the ring. [S1]", idea: false }]);
  });

  it("reads a title line above cited text as a title, not an idea (#226)", () => {
    const only = (text: string) => paragraphs(text, new Set(["S1"]))[0];

    expect(only("Paal NPC page\n\nSelma runs the port at Paal. [S1]")).toEqual({ text: "Paal NPC page", idea: false, title: true });
    expect(only("## The people who run the port at Paal\n\nSelma. [S1]").text).toBe("The people who run the port at Paal");
    // A short claim the cited text does not make keeps the label (BND-008).
    expect(only("Selma secretly works for the Vales\n\nSelma runs the port. [S1]").idea).toBe(true);
    // A sentence, a list item, "Idea:" and a line above an idea all keep the label.
    expect(only("Selma is a spy.\n\nShe runs the port. [S1]").idea).toBe(true);
    expect(only("- Selma, secretly a spy\n\nShe runs the port. [S1]").idea).toBe(true);
    expect(only("Idea: a spy ring\n\nShe runs the port. [S1]").idea).toBe(true);
    expect(only("Paal NPC page\n\nSelma is a spy.").idea).toBe(true);
  });

  it("links a cited document to its address, but not a passage from outside the campaign", () => {
    const citation = { label: "S1", documentId: "7", filename: "SRD.pdf", page: 177, heading: null, attribution: null };
    const outside = { ...citation, label: "S2", filename: "Rules.pdf", attribution: "The GM’s library" };
    const onLeave = vi.fn();
    render(<MessageBubble message={reply({ content: "Athletics. [S1] [S2]", citations: [citation, outside] })} onLeave={onLeave} onAddDocuments={vi.fn()} />);

    const link = screen.getByRole("link", { name: /SRD.pdf/ });
    expect(link.getAttribute("href")).toBe("/c/c1/documents/7");
    fireEvent.click(link);
    expect(onLeave).toHaveBeenCalledOnce();
    expect(screen.queryByRole("link", { name: /Rules.pdf/ })).toBeNull();
  });
});
