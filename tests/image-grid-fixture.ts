import type { Page } from "@playwright/test";

export const clues = "530070000600195000098000060800060003400803001700020006060000280000419005000080079";
export const corners = [[45, 28], [503, 28], [503, 486], [45, 486]];

export async function image(page: Page, photo: boolean) {
  return page.evaluate(({ clues, corners, photo }) => {
    const canvas = document.createElement("canvas");
    canvas.width = 550;
    canvas.height = 520;
    const context = canvas.getContext("2d")!;
    context.fillStyle = photo ? "#c0ad90" : "#f1f3f5";
    context.fillRect(0, 0, canvas.width, canvas.height);
    if (photo) context.transform(1, 0.075, -0.085, 0.96, 35, -10);
    const [[left, top], [right, bottom]] = [corners[0], corners[2]];
    const cell = (right - left) / 9;
    context.fillStyle = photo ? "#ede0c6" : "white";
    context.fillRect(left, top, right - left, bottom - top);
    context.strokeStyle = context.fillStyle = "#272a2e";
    for (let index = 0; index <= 9; index++) {
      const offset = index * cell;
      context.lineWidth = index % 3 ? 1 : 3;
      context.beginPath();
      context.moveTo(left + offset, top);
      context.lineTo(left + offset, bottom);
      context.moveTo(left, top + offset);
      context.lineTo(right, top + offset);
      context.stroke();
    }
    context.font = photo ? "bold 30px Georgia" : "32px Arial";
    context.textAlign = "center";
    context.textBaseline = "middle";
    [...clues].forEach((digit, index) => {
      if (digit !== "0") context.fillText(digit, left + (index % 9 + 0.5) * cell, top + (Math.floor(index / 9) + 0.5) * cell);
    });
    if (!photo) return canvas.toDataURL("image/png").split(",")[1];
    // Taper the image with depth to exercise perspective correction.
    const perspective = document.createElement("canvas");
    perspective.width = canvas.width;
    perspective.height = canvas.height;
    const target = perspective.getContext("2d")!;
    target.fillStyle = "#c0ad90";
    target.fillRect(0, 0, perspective.width, perspective.height);
    for (let y = 0; y < perspective.height; y++) {
      const sourceY = y / (1 - 0.00025 * y);
      if (sourceY >= canvas.height) break;
      const scale = 1 - 0.00025 * y;
      target.drawImage(canvas, 0, Math.floor(sourceY), canvas.width, 1, 275 * (1 - scale), y, canvas.width * scale, 1);
    }
    return perspective.toDataURL("image/jpeg", 0.74).split(",")[1];
  }, { clues, corners, photo });
}
