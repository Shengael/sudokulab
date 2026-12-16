import type { Cell, Chain, Difficulty, HintFailure } from "../contracts/game.ts";
import { blockIndex, conflictingCells, sharesUnit, structuralCandidates, validGridShape, type Geometry } from "./rules.ts";
import { solveExact } from "./solver.ts";

export type Mark = Cell & { digit: number };
type Link = NonNullable<Chain["links"]>[number];
type Unit = NonNullable<Chain["units"]>[number];
type Technique = keyof typeof names;
const names = {
  naked_single: "Single nu",
  hidden_single: "Single caché",
  pointing: "Pointing",
  claiming: "Claiming",
  skyscraper: "Skyscraper",
  remote_pair: "Paire distante",
  naked_pair: "Paire nue",
  hidden_pair: "Paire cachée",
  x_wing: "X-Wing",
  xy_wing: "XY-Wing",
};
export const techniqueName = (technique: Technique) => names[technique];
export type Deduction = {
  technique: Technique;
  placements: Mark[];
  eliminations: Mark[];
  cells: Cell[];
  links: Link[];
  units: Unit[];
  explanation: string;
};
type Candidates = number[][][];
const equal = (first: Cell, second: Cell) => first.row === second.row && first.column === second.column;
const sameMark = (first: Mark, second: Mark) => equal(first, second) && first.digit === second.digit;
const pairEquals = (first: number[], second: number[]) => first.length === 2 && second.length === 2 &&
  first[0] === second[0] && first[1] === second[1];

function cellsIn({ size }: Geometry): Cell[] {
  return Array.from({ length: size * size }, (_, index) => ({ row: Math.floor(index / size), column: index % size }));
}
function candidatesAt(candidates: Candidates, { row, column }: Cell) {
  return candidates[row]?.[column] ?? [];
}
function peers(geometry: Geometry, a: Cell, b: Cell) {
  return !equal(a, b) && sharesUnit(geometry, a.row, a.column, b.row, b.column);
}
function unitOf(geometry: Geometry, cell: Cell, kind: Unit["kind"]) {
  if (kind === "row") return cell.row;
  if (kind === "column") return cell.column;
  return blockIndex(geometry, cell.row, cell.column);
}
function unitCells({ size, blockRows, blockColumns }: Geometry, { kind, index }: Unit): Cell[] {
  if (kind === "row") return Array.from({ length: size }, (_, column) => ({ row: index, column }));
  if (kind === "column") return Array.from({ length: size }, (_, row) => ({ row, column: index }));
  const firstRow = Math.floor(index / (size / blockColumns)) * blockRows;
  const firstColumn = (index % (size / blockColumns)) * blockColumns;
  return Array.from({ length: size }, (_, offset) => ({
    row: firstRow + Math.floor(offset / blockColumns), column: firstColumn + offset % blockColumns,
  }));
}
function unitMark(geometry: Geometry, unit: Unit, digit: number, marks: Candidates) {
  return unitCells(geometry, unit).filter((cell) => candidatesAt(marks, cell).includes(digit));
}
function proof(
  technique: Technique, cells: Cell[], explanation: string,
  additions: Partial<Pick<Deduction, "placements" | "eliminations" | "links" | "units">> = {},
): Deduction {
  return { technique, cells, explanation, placements: [], eliminations: [], links: [], units: [], ...additions };
}

function candidateGrid(geometry: Geometry, grid: number[][], eliminated: Mark[]): Candidates {
  return structuralCandidates(geometry, grid).map((line, row) => line.map((digits, column) =>
    digits.filter((digit) => !eliminated.some((entry) => sameMark(entry, { row, column, digit })))));
}

function simple(geometry: Geometry, locations: Cell[], marks: Candidates): Deduction[] {
  const naked = locations.flatMap((cell) => {
    const values = candidatesAt(marks, cell);
    return values.length === 1 ? [proof("naked_single", [cell], "Un seul candidat reste dans la case.", {
      placements: [{ ...cell, digit: values[0] }],
    })] : [];
  });
  const units = (["row", "column", "block"] as const).flatMap((kind) =>
    Array.from({ length: geometry.size }, (_, index) => ({ kind, index })));
  const hidden: Deduction[] = [];
  const intersections: Deduction[] = [];
  for (const unit of units) {
    for (let digit = 1; digit <= geometry.size; digit++) {
      const positions = unitMark(geometry, unit, digit, marks);
      if (positions.length === 1) {
        hidden.push(proof("hidden_single", positions, "Dans cette unité, une seule case accepte ce chiffre.", {
          placements: [{ ...positions[0], digit }], units: [unit],
        }));
      }
      if (positions.length < 2) continue;
      const kinds = unit.kind === "block" ? ["row", "column"] as const : ["block"] as const;
      for (const kind of kinds) {
        const index = unitOf(geometry, positions[0], kind);
        if (!positions.every((cell) => unitOf(geometry, cell, kind) === index)) continue;
        const intersection = { kind, index };
        const eliminations = unitMark(geometry, intersection, digit, marks)
          .filter((cell) => unitOf(geometry, cell, unit.kind) !== unit.index).map((cell) => ({ ...cell, digit }));
        if (eliminations.length) intersections.push(proof(unit.kind === "block" ? "pointing" : "claiming", positions,
          "Les positions de ce chiffre dans l’unité de départ se trouvent toutes dans l’intersection.",
          { eliminations, units: [unit, intersection] }));
      }
    }
  }
  return [...naked, ...hidden, ...intersections];
}

export function skyscraperPatterns(geometry: Geometry, marks: Candidates, includingEmptyTargets = false): Deduction[] {
  const locations = cellsIn(geometry);
  const results: Deduction[] = [];
  for (const kind of ["row", "column"] as const) {
    const cross = kind === "row" ? "column" : "row";
    for (let digit = 1; digit <= geometry.size; digit++) {
      const pairs = Array.from({ length: geometry.size }, (_, index) =>
        unitMark(geometry, { kind, index }, digit, marks)).filter(({ length }) => length === 2);
      for (let a = 0; a < pairs.length; a++) {
        for (let b = a + 1; b < pairs.length; b++) {
          const first = pairs[a];
          const second = pairs[b];
          const base = first.filter((cell) => second.some((other) =>
            unitOf(geometry, other, cross) === unitOf(geometry, cell, cross)));
          if (base.length !== 1) continue;
          const otherBase = second.find((cell) => unitOf(geometry, cell, cross) === unitOf(geometry, base[0], cross))!;
          const top = first.find((cell) => !equal(cell, base[0]))!;
          const otherTop = second.find((cell) => !equal(cell, otherBase))!;
          const cells = [top, base[0], otherBase, otherTop];
          const eliminations = locations.filter((cell) => !cells.some((node) => equal(cell, node)) &&
            candidatesAt(marks, cell).includes(digit) && peers(geometry, cell, top) && peers(geometry, cell, otherTop))
            .map((cell) => ({ ...cell, digit }));
          if (eliminations.length || includingEmptyTargets) results.push(proof("skyscraper", cells,
            "Les deux liens forts partagent une base. Au moins un sommet contient le chiffre.", {
              links: cells.slice(1).map((cell, index) => ({
                from: { ...cells[index], digit }, to: { ...cell, digit }, strength: index === 1 ? "weak" : "strong",
              })),
              eliminations,
            }));
        }
      }
    }
  }
  return results;
}

function remoteEliminations(geometry: Geometry, locations: Cell[], marks: Candidates, chain: Cell[], digits: number[]) {
  return locations.filter((cell) => !chain.some((node) => equal(cell, node)) &&
    peers(geometry, cell, chain[0]) && peers(geometry, cell, chain.at(-1)!))
    .flatMap((cell) => digits.filter((digit) => candidatesAt(marks, cell).includes(digit)).map((digit) => ({ ...cell, digit })));
}

function remotePairs(geometry: Geometry, locations: Cell[], marks: Candidates): Deduction[] {
  const bivalue = locations.filter((cell) => candidatesAt(marks, cell).length === 2);
  const results: Deduction[] = [];
  let budget = 5_000;
  function extend(chain: Cell[], digits: number[]) {
    if (--budget < 0) return;
    if (chain.length >= 4 && chain.length % 2 === 0) {
      const eliminations = remoteEliminations(geometry, locations, marks, chain, digits);
      if (eliminations.length) results.push(proof("remote_pair", chain,
        "Les paires alternent. Les deux extrémités prennent des valeurs opposées.", {
          eliminations,
          links: chain.slice(1).flatMap((cell, index) => digits.map((digit) => ({
            from: { ...chain[index], digit }, to: { ...cell, digit }, strength: "weak",
          }))),
        }));
    }
    if (chain.length >= 8) return;
    for (const next of bivalue) {
      if (peers(geometry, chain.at(-1)!, next) && !chain.some((cell) => equal(cell, next)) &&
          pairEquals(digits, candidatesAt(marks, next))) extend([...chain, next], digits);
    }
  }
  for (const cell of bivalue) extend([cell], candidatesAt(marks, cell));
  return results;
}

function* nakedPairs(geometry: Geometry, marks: Candidates): Generator<Deduction, undefined> {
  for (const kind of ["row", "column", "block"] as const) {
    for (let index = 0; index < geometry.size; index++) {
      const unit = { kind, index };
      const cells = unitCells(geometry, unit);
      for (const [position, first] of cells.entries()) {
        const digits = candidatesAt(marks, first);
        if (digits.length !== 2) continue;
        const second = cells.slice(position + 1).find((cell) => pairEquals(digits, candidatesAt(marks, cell)));
        if (!second) continue;
        const eliminations = cells.filter((cell) => !equal(cell, first) && !equal(cell, second))
          .flatMap((cell) => digits.filter((digit) => candidatesAt(marks, cell).includes(digit)).map((digit) => ({ ...cell, digit })));
        if (eliminations.length) yield proof("naked_pair", [first, second],
          "Ces deux cases se partagent les mêmes deux chiffres. Ils peuvent être retirés des autres cases de l’unité.",
          { units: [unit], eliminations });
      }
    }
  }
  return undefined;
}

function hiddenPairs(geometry: Geometry, marks: Candidates): Deduction[] {
  const results: Deduction[] = [];
  for (const kind of ["row", "column", "block"] as const) {
    for (let index = 0; index < geometry.size; index++) {
      const unit = { kind, index };
      const pairs = new Map<string, number>();
      for (let digit = 1; digit <= geometry.size; digit++) {
        const cells = unitMark(geometry, unit, digit, marks);
        if (cells.length !== 2) continue;
        const key = cells.map(({ row, column }) => row * geometry.size + column).join(",");
        const partner = pairs.get(key);
        pairs.set(key, digit);
        if (partner === undefined) continue;
        const eliminations = cells.flatMap((cell) => candidatesAt(marks, cell)
          .filter((candidate) => candidate !== partner && candidate !== digit)
          .map((digit) => ({ ...cell, digit })));
        if (eliminations.length) results.push(proof("hidden_pair", cells,
          `Dans cette unité, seuls ces deux emplacements acceptent ${partner} et ${digit}. Retire les autres candidats de ces deux cases.`,
          { units: [unit], eliminations }));
      }
    }
  }
  return results;
}

function xWings(geometry: Geometry, marks: Candidates): Deduction[] {
  const results: Deduction[] = [];
  for (const kind of ["row", "column"] as const) {
    const cross = kind === "row" ? "column" : "row";
    for (let digit = 1; digit <= geometry.size; digit++) {
      const pairs = new Map<string, { unit: Unit; cells: Cell[] }[]>();
      for (let index = 0; index < geometry.size; index++) {
        const unit = { kind, index };
        const cells = unitMark(geometry, unit, digit, marks);
        if (cells.length !== 2) continue;
        const offsets = cells.map((cell) => unitOf(geometry, cell, cross));
        const key = offsets.join(",");
        const aligned = pairs.get(key) ?? [];
        for (const first of aligned) {
          const eliminations = offsets.flatMap((offset) => unitMark(geometry, { kind: cross, index: offset }, digit, marks)
            .filter((cell) => ![first.unit.index, index].includes(unitOf(geometry, cell, kind)))
            .map((cell) => ({ ...cell, digit })));
          if (eliminations.length) results.push(proof("x_wing", [...first.cells, ...cells],
            `Le ${digit} occupe une des deux diagonales. Dans chaque ${cross === "column" ? "colonne" : "ligne"} du rectangle, retire-le en dehors des quatre coins.`,
            { units: [first.unit, unit], eliminations }));
        }
        pairs.set(key, [...aligned, { unit, cells }]);
      }
    }
  }
  return results;
}

function* xyWings(geometry: Geometry, locations: Cell[], marks: Candidates): Generator<Deduction, undefined> {
  const bivalue = locations.filter((cell) => candidatesAt(marks, cell).length === 2);
  for (const pivot of bivalue) {
    const [x, y] = candidatesAt(marks, pivot);
    const wings = bivalue.filter((cell) => peers(geometry, pivot, cell));
    for (const left of wings) {
      const pair = candidatesAt(marks, left);
      const z = pair.find((digit) => digit !== x && digit !== y);
      if (!z || !pair.includes(x)) continue;
      for (const right of wings) {
        const pair = candidatesAt(marks, right);
        if (!pair.includes(y) || !pair.includes(z)) continue;
        const eliminations = locations.filter((cell) => peers(geometry, cell, left) &&
          peers(geometry, cell, right) && candidatesAt(marks, cell).includes(z)).map((cell) => ({ ...cell, digit: z }));
        if (eliminations.length) yield proof("xy_wing", [pivot, left, right],
          "Quel que soit le choix au pivot, l’une des deux ailes contient leur candidat commun.",
          { eliminations });
      }
    }
  }
  return undefined;
}

function deductionsFor(geometry: Geometry, grid: number[][], eliminated: Mark[], deduplicate = true) {
  const locations = cellsIn(geometry);
  const marks = candidateGrid(geometry, grid, eliminated);
  const seen = new Set<string>();
  const result = [
    ...simple(geometry, locations, marks), ...skyscraperPatterns(geometry, marks), ...remotePairs(geometry, locations, marks),
    ...nakedPairs(geometry, marks), ...xyWings(geometry, locations, marks),
    ...hiddenPairs(geometry, marks), ...xWings(geometry, marks),
  ].filter((deduction) => {
    const key = JSON.stringify([deduction.technique, deduction.placements, deduction.eliminations]);
    if (deduplicate && seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return { result, marks };
}

export function inspectDeductions(geometry: Geometry, grid: number[][], eliminated: Mark[] = []):
  { issue: HintFailure; cell?: Cell } | { deductions: Deduction[] } {
  if (!validGridShape(geometry, grid)) return { issue: "hint_contradiction" };
  if (conflictingCells(geometry, grid).size) return { issue: "hint_conflict" };
  const allowed = candidateGrid(geometry, grid, eliminated);
  const cell = cellsIn(geometry).find(({ row, column }) => grid[row][column] === 0 && allowed[row][column].length === 0);
  if (cell) return { issue: "hint_contradiction", cell };
  const exact = solveExact(geometry, grid, { limit: 1, allowed, budget: { remaining: 40_000 } });
  if (exact.kind === "budget_exhausted") return { issue: "hint_search_limit" };
  if (exact.kind !== "searched" || !exact.count) return { issue: "hint_contradiction" };
  return { deductions: deductionsFor(geometry, grid, eliminated).result };
}

export function findDeductions(geometry: Geometry, grid: number[][], eliminated: Mark[] = []): Deduction[] {
  const inspected = inspectDeductions(geometry, grid, eliminated);
  return "deductions" in inspected ? inspected.deductions : [];
}

export function validateReasoning(geometry: Geometry, grid: number[][], technique: string | undefined, chain: Chain, eliminated: Mark[] = []) {
  const unknownProof = "not_evaluated";
  if (!validGridShape(geometry, grid)) return { proof: unknownProof, conclusion: "inconsistent_board" } as const;
  const marks = candidateGrid(geometry, grid, eliminated);
  const budget = { remaining: 100_000 };
  const exact = solveExact(geometry, grid, { limit: 1, allowed: marks, budget });
  if (exact.kind === "budget_exhausted") return { proof: unknownProof, conclusion: "not_evaluated" } as const;
  if (exact.kind !== "searched" || !exact.count) return { proof: unknownProof, conclusion: "inconsistent_board" } as const;
  const targets = chain.targets ?? [];
  if (!targets.length) return { proof: unknownProof, conclusion: "not_evaluated" } as const;

  let conclusion: "valid" | "invalid" | "not_evaluated" = "valid";
  for (const target of targets) {
    const { row, column, digit, effect } = target;
    if (!candidatesAt(marks, target).includes(digit)) {
      conclusion = "invalid";
      break;
    }
    const allowed = marks.map((line) => line.slice());
    allowed[row][column] = effect === "eliminate" ? [digit] : marks[row][column].filter((value) => value !== digit);
    const counterexample = solveExact(geometry, grid, { limit: 1, allowed, budget });
    if (counterexample.kind === "budget_exhausted") {
      conclusion = "not_evaluated";
      break;
    }
    if (counterexample.kind !== "searched" || counterexample.count > 0) {
      conclusion = "invalid";
      break;
    }
  }

  let justification: "valid" | "invalid" | "not_evaluated" = unknownProof;
  if (technique === "remote_pair") {
    const route = chain.candidates ?? [];
    const pair = route.length ? candidatesAt(marks, route[0]) : [];
    const distinct = new Set(route.map(({ row, column }) => `${row},${column}`));
    const validRoute = route.length >= 4 && route.length % 2 === 0 && distinct.size === route.length &&
      route.every((cell, index) => pair.includes(cell.digit) && pairEquals(pair, candidatesAt(marks, cell)) &&
        (index === 0 || peers(geometry, cell, route[index - 1])));
    const eliminations = validRoute ? remoteEliminations(geometry, cellsIn(geometry), marks, route, pair) : [];
    const declaredLinks = chain.links ?? [];
    const validLinks = declaredLinks.every((link) => link.strength !== "arrow" && link.from.digit === link.to.digit &&
      pair.includes(link.from.digit) && route.slice(1).some((cell, index) =>
        (equal(link.from, route[index]) && equal(link.to, cell)) || (equal(link.to, route[index]) && equal(link.from, cell))));
    justification = validLinks && targets.every((target) => target.effect === "eliminate" &&
      eliminations.some((mark) => sameMark(mark, target))) ? "valid" : "invalid";
  } else if (technique && Object.hasOwn(names, technique)) {
    const identified = chain.candidates ?? [];
    const cells = chain.cells ?? [];
    const units = chain.units ?? [];
    const links = chain.links ?? [];
    justification = deductionsFor(geometry, grid, eliminated, false).result.some((deduction) => deduction.technique === technique &&
      deduction.cells.every((cell) => [...identified, ...cells].some((item) => equal(item, cell))) &&
      identified.every((mark) => candidatesAt(marks, mark).includes(mark.digit) &&
        [...deduction.placements, ...deduction.eliminations].some(({ digit }) => digit === mark.digit)) &&
      (technique !== "hidden_single" || units.length > 0) &&
      units.every((unit) => deduction.units.some((item) => item.kind === unit.kind && item.index === unit.index)) &&
      links.every((link) => deduction.links.some((item) => item.strength === link.strength &&
        ((sameMark(item.from, link.from) && sameMark(item.to, link.to)) ||
          (sameMark(item.from, link.to) && sameMark(item.to, link.from))))) &&
      targets.every((target) => (target.effect === "place" ? deduction.placements : deduction.eliminations)
        .some((mark) => sameMark(mark, target)))) ? "valid" : "invalid";
  }
  return { proof: justification, conclusion };
}

export function progressiveHint(deduction: Deduction, level: number) {
  const first = deduction.placements[0] ?? deduction.eliminations[0];
  return {
    zone: deduction.units[0] ?? { kind: "row", index: deduction.cells[0].row },
    ...(level >= 2 ? { digit: first.digit } : {}),
    ...(level >= 3 ? { technique: deduction.technique, name: names[deduction.technique] } : {}),
    ...(level >= 4 ? { cells: deduction.cells, links: deduction.links, explanation: deduction.explanation } : {}),
    ...(level >= 5 ? { targets: [...deduction.placements, ...deduction.eliminations].map(({ row, column }) => ({ row, column })) } : {}),
    ...(level >= 6 ? { placements: deduction.placements, eliminations: deduction.eliminations } : {}),
  };
}

const techniqueLevel: Record<Technique, Difficulty> = {
  naked_single: "easy", hidden_single: "easy", pointing: "intermediate", claiming: "intermediate",
  skyscraper: "hard", remote_pair: "hard", naked_pair: "intermediate", hidden_pair: "intermediate",
  x_wing: "hard", xy_wing: "expert",
};

export function gradePuzzle(geometry: Geometry, givenGrid: number[][], ceiling: Difficulty = "hard") {
  const grid = givenGrid.map((line) => line.slice());
  const techniques: Partial<Record<Technique, number>> = {};
  const eliminated: Mark[] = [];
  if (!validGridShape(geometry, grid)) return { solved: false, level: null, techniques };
  const exact = solveExact(geometry, grid, { limit: 1, budget: { remaining: 80_000 } });
  if (exact.kind !== "searched" || !exact.count) return { solved: false, level: null, techniques };
  const cells = cellsIn(geometry);
  let hardest: Difficulty = "easy";
  for (let step = 0; step < 300 && grid.some((line) => line.includes(0)); step++) {
    const marks = candidateGrid(geometry, grid, eliminated);
    let next = simple(geometry, cells, marks).find(({ technique }) => ceiling !== "easy" || techniqueLevel[technique] === "easy");
    if (!next && ceiling === "hard") {
      next = skyscraperPatterns(geometry, marks)[0] ?? remotePairs(geometry, cells, marks)[0];
    }
    if (!next) break;
    for (const mark of next.placements) grid[mark.row][mark.column] = mark.digit;
    eliminated.push(...next.eliminations);
    techniques[next.technique] = (techniques[next.technique] ?? 0) + 1;
    const level = techniqueLevel[next.technique];
    if (level === "hard" || (level === "intermediate" && hardest === "easy")) hardest = level;
  }
  const solved = grid.every((line) => line.every(Boolean));
  return { solved, level: solved ? hardest : null, techniques };
}

// Score the work along a deterministic logical path. Placing all available
// singles in a round captures how often the player has few places to look.
export function scoreChallenge(geometry: Geometry, initialGrid: number[][]): number | null {
  const grid = initialGrid.map((line) => line.slice());
  const locations = cellsIn(geometry);
  const eliminated: Mark[] = [];
  let score = 0;
  for (let turn = 0; turn < 512; turn++) {
    if (grid.every((line) => line.every(Boolean))) return score;
    const marks = candidateGrid(geometry, grid, eliminated);
    const deductions = simple(geometry, locations, marks);
    const placements = new Map<number, Mark>();
    for (const { placements: found } of deductions) {
      for (const mark of found) placements.set(mark.row * geometry.size + mark.column, mark);
    }
    if (placements.size) {
      score += Math.ceil(12 / placements.size);
      for (const { row, column, digit } of placements.values()) grid[row][column] = digit;
      continue;
    }
    const next = deductions[0] ?? nakedPairs(geometry, marks).next().value ?? skyscraperPatterns(geometry, marks)[0] ??
      remotePairs(geometry, locations, marks)[0] ?? xyWings(geometry, locations, marks).next().value;
    if (!next) return null;
    score += { easy: 1, intermediate: 18, hard: 37, expert: 54 }[techniqueLevel[next.technique]];
    eliminated.push(...next.eliminations);
  }
  return null;
}
