export interface LatestRequestFence {
  begin(): number;
  isCurrent(request: number): boolean;
  invalidate(): void;
}

export function createLatestRequestFence(): LatestRequestFence {
  let generation = 0;
  return {
    begin() {
      generation += 1;
      return generation;
    },
    isCurrent(request) {
      return request === generation;
    },
    invalidate() {
      generation += 1;
    },
  };
}
