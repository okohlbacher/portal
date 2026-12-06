export function vertexOf(step : number, maxStep : number, axisIndex : number, axisCount : number, radius : number) {
    const angle = -Math.PI / 2 + (2 * Math.PI * axisIndex) / axisCount;
    const length = maxStep ? (radius * step) / maxStep : 0;

    return { x: length * Math.cos(angle), y: length * Math.sin(angle) };
}
export function stepFromPoint(x : number, y : number, maxStep : number, axisIndex : number, axisCount : number, radius : number) {
    const angle = -Math.PI / 2 + (2 * Math.PI * axisIndex) / axisCount;

    return Math.max(0, Math.min(maxStep, Math.round((maxStep * (x * Math.cos(angle) + y * Math.sin(angle))) / radius)));
}
