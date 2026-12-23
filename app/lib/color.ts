function luminance(hex: string) {
  const [red, green, blue] = [1, 3, 5].map((offset) => {
    const channel = Number.parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return channel <= 0.04045
      ? channel / 12.92
      : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return red! * 0.2126 + green! * 0.7152 + blue! * 0.0722;
}

/** Black or white, whichever has the higher contrast on all given colors. */
export function readableOn(...backgrounds: string[]): "#000000" | "#ffffff" {
  const values = backgrounds.map(luminance);
  const onBlack = (Math.min(...values) + 0.05) / 0.05;
  const onWhite = 1.05 / (Math.max(...values) + 0.05);
  return onBlack > onWhite ? "#000000" : "#ffffff";
}
