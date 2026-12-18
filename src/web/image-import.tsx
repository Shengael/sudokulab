import { useRef, useState } from "react";
import type { Puzzle } from "../contracts/game.ts";
import { conflictingCells } from "../sudoku/rules.ts";
import { gameGeometry } from "../sudoku/sizes.ts";
import { detectCorners, readGrid, validCorners, type Point, type Reading } from "./image-grid.ts";
import { Popup } from "./popup.tsx";
import "./image-import.css";

type Source = { url: string; pixels: ImageData };
const cornersNames = ["haut gauche", "haut droit", "bas droit", "bas gauche"];
const geometry = gameGeometry(9);

export function ImageImport({ disabled, openPuzzle, message }: {
  disabled: boolean;
  openPuzzle: (puzzle: Puzzle) => Promise<boolean>;
  message: string;
}) {
  const [open, setOpen] = useState(false);
  return <Popup title="Importer une grille" disabled={disabled} onOpenChange={setOpen}>{(close) =>
    open && <ImportForm openPuzzle={openPuzzle} close={close} message={message} />}
  </Popup>;
}

function ImportForm({ openPuzzle, close, message }: {
  openPuzzle: (puzzle: Puzzle) => Promise<boolean>;
  close: () => void;
  message: string;
}) {
  const [source, setSource] = useState<Source | null>(null);
  const [corners, setCorners] = useState<Point[]>([]);
  const [readings, setReadings] = useState<Reading[] | null>(null);
  const [error, setError] = useState("");
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const request = useRef(0);

  async function load(file: File) {
    const id = ++request.current;
    setBusy(true);
    setError("");
    setFailed(false);
    setSource(null);
    setReadings(null);
    setCorners([]);
    try {
      if (file.size > 25 * 1024 * 1024) throw new Error("Image trop volumineuse");
      const bitmap = await createImageBitmap(file);
      const canvas = document.createElement("canvas");
      try {
        const scale = Math.min(1, 1200 / Math.max(bitmap.width, bitmap.height));
        canvas.width = Math.max(1, Math.round(bitmap.width * scale));
        canvas.height = Math.max(1, Math.round(bitmap.height * scale));
        const context = canvas.getContext("2d", { willReadFrequently: true })!;
        context.fillStyle = "white";
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      } finally {
        bitmap.close();
      }
      if (id !== request.current) return;
      const pixels = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height);
      setSource({ url: canvas.toDataURL(), pixels });
      setCorners(detectCorners(pixels) ?? []);
    } catch {
      if (id === request.current) setError("Impossible d’ouvrir cette image. Essaie une image PNG ou JPEG de moins de 25 Mo.");
    } finally {
      if (id === request.current) setBusy(false);
    }
  }

  async function play() {
    if (!readings || busy) return;
    const initialGrid = Array.from({ length: 9 }, (_, row) => readings.slice(row * 9, row * 9 + 9).map(({ value }) => value));
    setError("");
    setFailed(false);
    if (!readings.some(({ value }) => value) || conflictingCells(geometry, initialGrid).size) {
      setError("Vérifie les chiffres. La grille doit contenir des chiffres de départ et aucun doublon dans une ligne, une colonne ou un bloc.");
      return;
    }
    setBusy(true);
    try {
      const puzzle: Puzzle = { ...geometry, seed: `image-${crypto.randomUUID()}`, generatorVersion: 1, initialGrid };
      if (await openPuzzle(puzzle)) close();
      else setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return <div className="image-import popup-fields" onPaste={(event) => {
    const image = Array.from(event.clipboardData.files).find((file) => file.type.startsWith("image/"));
    if (!image || busy) return;
    event.preventDefault();
    void load(image);
  }}>
    <p>Colle une capture d’écran ou ajoute une photo d’un sudoku 9 × 9.</p>
    <div className="image-import-files">
      <label>Choisir une image<input type="file" accept="image/*" disabled={busy} onChange={(event) => {
        const file = event.currentTarget.files?.[0];
        event.currentTarget.value = "";
        if (file) void load(file);
      }} /></label>
      <label>Prendre une photo<input type="file" accept="image/*" capture="environment" disabled={busy} onChange={(event) => {
        const file = event.currentTarget.files?.[0];
        event.currentTarget.value = "";
        if (file) void load(file);
      }} /></label>
    </div>
    <textarea aria-label="Coller une capture d’écran" value="" onChange={() => {}} rows={1} placeholder="Colle l’image ici" />
    {source && <>
      <p role="status">{corners.length < 4 ? `Place le coin ${cornersNames[corners.length]} de la grille.` :
        validCorners(corners) ? "Vérifie le contour avant de lire les chiffres." : "Replace les quatre coins dans l’ordre indiqué."}</p>
      <div className="image-import-preview">
        <img src={source.url} alt="Image à recadrer" onClick={(event) => {
          if (busy || corners.length >= 4) return;
          const { left, top, width, height } = event.currentTarget.getBoundingClientRect();
          setCorners([...corners, {
            x: (event.clientX - left) * source.pixels.width / width,
            y: (event.clientY - top) * source.pixels.height / height,
          }]);
        }} />
        <svg aria-hidden="true" viewBox={`0 0 ${source.pixels.width} ${source.pixels.height}`}>
          <polyline points={[...corners, ...(corners.length === 4 ? [corners[0]] : [])].map(({ x, y }) => `${x},${y}`).join(" ")} />
          {corners.map(({ x, y }, index) => <circle key={index} cx={x} cy={y} r={source.pixels.width / 100} />)}
        </svg>
      </div>
      <div className="buttons">
        <button type="button" disabled={busy} onClick={() => {
          setCorners([]); setReadings(null); setError(""); setFailed(false);
        }}>Replacer les coins</button>
        <button type="button" disabled={busy || !validCorners(corners)} onClick={() => {
          setError(""); setFailed(false);
          setReadings(readGrid(source.pixels, corners));
        }}>Lire les chiffres</button>
      </div>
    </>}
    {readings && <>
      <p>Compare les chiffres avec l’image. Vérifie en priorité les cases marquées « à vérifier ».</p>
      <div className="image-import-grid" role="group" aria-label="Grille reconnue">
        {readings.map(({ value, uncertain }, index) => <input key={index} type="text" inputMode="numeric"
          aria-label={`L${Math.floor(index / 9) + 1}C${index % 9 + 1}${uncertain ? ", à vérifier" : ""}`}
          data-uncertain={uncertain} disabled={busy} value={value || ""} onFocus={(event) => event.currentTarget.select()}
          onChange={(event) => {
            const digit = event.target.value.match(/[0-9]$/)?.[0];
            setReadings(readings.map((reading, offset) => index === offset ? { value: Number(digit ?? 0), uncertain: false } : reading));
            setError(""); setFailed(false);
          }} />)}
      </div>
      <button className="primary" type="button" disabled={busy} onClick={() => void play()}>Jouer cette grille</button>
    </>}
    {(error || failed) && <p className="notice" role="alert">{error || message || "Impossible d’importer cette grille."}</p>}
  </div>;
}
