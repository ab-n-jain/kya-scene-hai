import { POSTER_BYTES } from "./event";
// Shrinks a picked image in the browser. Re-encoding also strips photo metadata
// such as location. Returns a JPEG data URL.
export async function preparePoster(file: File) {
  const source = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = source;
    await image.decode().catch(() => {
      throw Error("That image can't be opened. Try a JPG, PNG or WebP.");
    });
    const canvas = document.createElement("canvas");
    const draw = canvas.getContext("2d")!;
    for (const [longest, quality] of [
      [1600, 0.85],
      [1200, 0.75],
      [900, 0.6],
    ]) {
      const scale = Math.min(
        1,
        longest / Math.max(image.naturalWidth, image.naturalHeight),
      );
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      // JPEG has no transparency, so see-through areas become white.
      draw.fillStyle = "#fff";
      draw.fillRect(0, 0, canvas.width, canvas.height);
      draw.drawImage(image, 0, 0, canvas.width, canvas.height);
      const url = canvas.toDataURL("image/jpeg", quality);
      if (
        url.startsWith("data:image/jpeg") &&
        (url.length * 3) / 4 < POSTER_BYTES
      )
        return url;
    }
    throw Error("That image is too detailed. Try a smaller one.");
  } finally {
    URL.revokeObjectURL(source);
  }
}
