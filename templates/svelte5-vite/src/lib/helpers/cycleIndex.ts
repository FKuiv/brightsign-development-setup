export function cycleIndex(
  direction: "next" | "prev",
  currentIndex: number,
  totalItems: number
): number {
  if (totalItems <= 0) return 0;
  if (direction === "next") {
    return (currentIndex + 1) % totalItems;
  }
  return (currentIndex - 1 + totalItems) % totalItems;
}
