import type { Action, Chain, Puzzle } from "../contracts/game.ts";

type Save = Extract<Action, { type: "SAVE_HYPOTHESIS" }>;
type Annotate = Extract<Action, { type: "SET_ANNOTATION" }>;

export type Hypothesis = Pick<Save, "chain" | "comment" | "technique" | "confidence"> & {
  id: string;
  status: "draft" | "abandoned" | "applied";
  boardRevision: number;
  referenceSequence: number;
};
export type Annotation = Pick<Annotate, "comment"> & {
  id: string;
  boardRevision: number;
  chain: Chain;
};

export function chainInGrid(chain: Chain, puzzle: Puzzle) {
  const links = chain.links ?? [];
  const references = [
    ...(chain.cells ?? []), ...(chain.candidates ?? []), ...(chain.targets ?? []),
    ...links.flatMap(({ from, to }) => [from, to]),
  ];
  return references.every((reference) => reference.row < puzzle.size && reference.column < puzzle.size &&
    (!("digit" in reference) || (typeof reference.digit === "number" && reference.digit <= puzzle.size))) &&
    (chain.units ?? []).every((unit) => unit.index < puzzle.size);
}

export function updateHypothesis(hypotheses: Hypothesis[], updated: Hypothesis): Hypothesis[] {
  return hypotheses.some(({ id }) => id === updated.id)
    ? hypotheses.map((item) => item.id === updated.id ? updated : item)
    : [...hypotheses, updated];
}

export function updateAnnotation(annotations: Annotation[], id: string, value: Annotation | null): Annotation[] {
  if (value === null) return annotations.filter((item) => item.id !== id);
  return annotations.some((item) => item.id === id)
    ? annotations.map((item) => item.id === id ? value : item)
    : [...annotations, value];
}
