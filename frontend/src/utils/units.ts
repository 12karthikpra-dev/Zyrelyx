import { MeasurementUnit } from '../types/roomfit';

export function toMeters(value: number, unit: MeasurementUnit): number {
  if (unit === 'ft') return Number((value * 0.3048).toFixed(2));
  if (unit === 'cm') return Number((value / 100).toFixed(2));
  return Number(value.toFixed(2));
}

export function fromMeters(meters: number, unit: MeasurementUnit): number {
  if (unit === 'ft') return Number((meters / 0.3048).toFixed(2));
  if (unit === 'cm') return Math.round(meters * 100);
  return Number(meters.toFixed(2));
}

export function formatLength(meters: number, unit: MeasurementUnit): string {
  const val = fromMeters(meters, unit);
  if (unit === 'cm') return `${val} cm`;
  return `${val.toFixed(2)} ${unit}`;
}

export function formatDimensions(
  widthM: number,
  lengthM: number,
  unit: MeasurementUnit
): string {
  const w = fromMeters(widthM, unit);
  const l = fromMeters(lengthM, unit);
  if (unit === 'cm') return `${w} × ${l} cm`;
  return `${w.toFixed(2)} × ${l.toFixed(2)} ${unit}`;
}

export function formatArea(widthM: number, lengthM: number, unit: MeasurementUnit): string {
  const sqM = widthM * lengthM;
  if (unit === 'ft') {
    const sqFt = sqM * 10.7639;
    return `${sqFt.toFixed(1)} sq ft`;
  }
  if (unit === 'cm') {
    return `${Math.round(sqM * 10000).toLocaleString()} cm²`;
  }
  return `${sqM.toFixed(2)} m²`;
}

export function unitLabel(unit: MeasurementUnit): string {
  if (unit === 'ft') return 'feet (ft)';
  if (unit === 'cm') return 'centimetres (cm)';
  return 'metres (m)';
}
