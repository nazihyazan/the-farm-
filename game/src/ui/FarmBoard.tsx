import type { Frame } from "../farm/world";

interface Props {
  width: number;
  height: number;
  frame: Frame | undefined;
}

// Draws the farm for one frame. Pure rendering: the simulation lives in farm/world.ts.
export function FarmBoard({ width, height, frame }: Props) {
  if (!frame) {
    return <div className="board-empty">Write some Rust to see the farm react.</div>;
  }
  const tiles = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const ground = frame.ground[i];
      const crop = frame.crops[i];
      const ripe = crop && frame.tick - crop.plantedAt >= (crop.kind === "Grass" ? 2 : 3);
      const isDrone = frame.x === x && frame.y === y;
      tiles.push(
        <div key={`${x}-${y}`} className={`tile ${ground === "Soil" ? "soil" : "grass"}`}>
          {crop && (
            <div className={`crop ${crop.kind.toLowerCase()} ${ripe ? "ripe" : "growing"}`} title={`${crop.kind}${ripe ? " (ripe)" : ""}`}>
              {crop.kind === "Carrot" ? "🥕" : "🌿"}
            </div>
          )}
          {isDrone && <div className="drone" aria-label="drone">🚁</div>}
          <span className="coord">{x},{y}</span>
        </div>,
      );
    }
  }
  return (
    <div className="board" style={{ gridTemplateColumns: `repeat(${width}, 1fr)` }}>
      {tiles}
    </div>
  );
}
