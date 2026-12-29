import { shownCheck } from "./store";

/** The AG-UI context entry for the check on screen (ADR-0053): the findings in the order shown, so
 *  "the second hole" means the same to Quillbert. The server reads only these keys, cut short. */
export function reviewView(): { description: string; value: string }[] {
  const check = shownCheck();
  if (!check || check.status === "failed") return [];
  const entry = (value: object) => [{ description: "review_view", value: JSON.stringify(value) }];
  if (check.status === "checking") return entry({ checking: true });
  const { holes, hooks, scenes, ideas } = check.review;
  const { picked, making } = check;
  return entry({
    holes: holes.map(({ kind, problem, idea, scene, quotes }, at) => ({ picked: picked.holes.includes(at), kind, problem, idea, scene: scene === null ? null : scenes[scene]?.title, page: quotes[0]?.pageFrom })),
    hooks: hooks.map(({ title, missing, quote }) => ({ title, missing, page: quote.pageFrom })),
    newHooks: ideas.map((idea, at) => ({ picked: picked.ideas.includes(at), idea })),
    making: making?.status ?? null,
  });
}
