export function age(posted, long) {
  const minutes = Math.max(0, Math.floor((Date.now() - Date.parse(posted)) / 60000));
  const [n, unit, word] = minutes < 60 ? [Math.max(1, minutes), "m", "minute"] : minutes < 1440 ? [Math.floor(minutes / 60), "h", "hour"] : [Math.floor(minutes / 1440), "d", "day"];
  return long ? n + " " + word + (n > 1 ? "s" : "") + " ago" : n + unit;
}
