/** The band of a verse on one printed line, in pixels */
export interface Band {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/**
 * SVG path around the bands of a verse, one band a line from top to bottom, with every corner
 * rounded. Lines that touch become one shape; lines with no overlap stay apart.
 */
export function highlightPath(bands: Band[], radius = 12): string {
  const groups: Band[][] = [];
  for (const band of bands) {
    const above = groups.at(-1)?.at(-1);
    const isJoined = above && band.y0 - above.y1 < 1 && Math.min(above.x1, band.x1) - Math.max(above.x0, band.x0) > 2 * radius;
    if (isJoined) groups.at(-1)!.push({ ...band, y0: above.y1 });
    else groups.push([{ ...band }]);
  }
  return groups.map((group) => outline(group, radius)).join('');
}

function outline(group: Band[], radius: number): string {
  // Edges too close for two corners take the outer one, so a full line and its neighbour stay level
  const level = (a: Band, b: Band) => {
    if (Math.abs(a.x0 - b.x0) < 1.5 * radius) a.x0 = b.x0 = Math.min(a.x0, b.x0);
    if (Math.abs(a.x1 - b.x1) < 1.5 * radius) a.x1 = b.x1 = Math.max(a.x1, b.x1);
  };
  for (let i = 1; i < group.length; i++) level(group[i - 1], group[i]);
  for (let i = group.length - 1; i > 0; i--) level(group[i - 1], group[i]);
  const corners: [number, number][] = [];
  for (const { x1, y0, y1 } of group) corners.push([x1, y0], [x1, y1]);
  for (const { x0, y0, y1 } of [...group].reverse()) corners.push([x0, y1], [x0, y0]);
  const points = corners.filter(([x, y], i) => {
    const [px, py] = corners.at(i - 1)!;
    const [nx, ny] = corners[(i + 1) % corners.length];
    return !(px === x && nx === x) && !(px === x && py === y) && !(py === y && ny === y);
  });
  const toward = ([x, y]: [number, number], [tx, ty]: [number, number]) => {
    const length = Math.hypot(tx - x, ty - y);
    const r = Math.min(radius, length / 2);
    return `${(x + ((tx - x) / length) * r).toFixed(1)},${(y + ((ty - y) / length) * r).toFixed(1)}`;
  };
  return (
    points
      .map((point, i) => {
        const from = toward(point, points.at(i - 1)!);
        const to = toward(point, points[(i + 1) % points.length]);
        return `${i ? 'L' : 'M'}${from}Q${point[0].toFixed(1)},${point[1].toFixed(1)} ${to}`;
      })
      .join('') + 'Z'
  );
}
