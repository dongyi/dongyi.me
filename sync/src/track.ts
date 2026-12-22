const SEMICIRCLE = 180 / 2 ** 31;
const MAX_POINTS = 64;

type FitField = {
	number: number;
	size: number;
	baseType: number;
};

type FitDefinition = {
	littleEndian: boolean;
	global: number;
	fields: FitField[];
	devSize: number;
};

function readInt(view: DataView, offset: number, size: number, littleEndian: boolean, signed: boolean): number | null {
	if (size === 1) return signed ? view.getInt8(offset) : view.getUint8(offset);
	if (size === 2) return signed ? view.getInt16(offset, littleEndian) : view.getUint16(offset, littleEndian);
	if (size === 4) return signed ? view.getInt32(offset, littleEndian) : view.getUint32(offset, littleEndian);
	return null;
}

function invalidValue(baseType: number, value: number): boolean {
	const type = baseType & 0x1f;
	if (type === 0x01) return value === 0x7f;
	if (type === 0x02) return value === 0xff;
	if (type === 0x83) return value === 0x7fff;
	if (type === 0x84) return value === 0xffff;
	if (type === 0x85) return value === 0x7fffffff;
	if (type === 0x86) return value === 0xffffffff;
	return false;
}

export function gpsFromFit(bytes: Uint8Array): Array<[number, number]> {
	if (bytes.byteLength < 14) return [];
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	const headerSize = view.getUint8(0);
	if (headerSize !== 12 && headerSize !== 14) return [];
	const dataSize = view.getUint32(4, true);
	const end = Math.min(bytes.byteLength, headerSize + dataSize);
	const defs = new Map<number, FitDefinition>();
	const points: Array<[number, number]> = [];
	let offset = headerSize;

	while (offset < end) {
		const header = view.getUint8(offset);
		offset += 1;
		const compressed = (header & 0x80) !== 0;
		const local = compressed ? (header >> 5) & 0x03 : header & 0x0f;

		if (!compressed && (header & 0x40) !== 0) {
			if (offset + 5 > end) break;
			const littleEndian = view.getUint8(offset + 1) === 0;
			const global = view.getUint16(offset + 2, littleEndian);
			const fieldCount = view.getUint8(offset + 4);
			offset += 5;
			const fields: FitField[] = [];
			for (let i = 0; i < fieldCount; i++) {
				if (offset + 3 > end) return points;
				fields.push({
					number: view.getUint8(offset),
					size: view.getUint8(offset + 1),
					baseType: view.getUint8(offset + 2),
				});
				offset += 3;
			}
			let devSize = 0;
			if ((header & 0x20) !== 0) {
				if (offset >= end) break;
				const devCount = view.getUint8(offset);
				offset += 1;
				for (let i = 0; i < devCount; i++) {
					if (offset + 3 > end) return points;
					devSize += view.getUint8(offset + 1);
					offset += 3;
				}
			}
			defs.set(local, { littleEndian, global, fields, devSize });
			continue;
		}

		const def = defs.get(local);
		if (!def) break;
		let lat: number | null = null;
		let lon: number | null = null;
		for (const field of def.fields) {
			if (offset + field.size > end) return points;
			if (def.global === 20 && (field.number === 0 || field.number === 1) && field.size === 4) {
				const raw = readInt(view, offset, 4, def.littleEndian, true);
				if (raw != null && !invalidValue(field.baseType, raw)) {
					if (field.number === 0) lat = raw * SEMICIRCLE;
					else lon = raw * SEMICIRCLE;
				}
			}
			offset += field.size;
		}
		offset += def.devSize;
		if (lat != null && lon != null && Math.abs(lat) <= 90 && Math.abs(lon) <= 180) {
			points.push([lat, lon]);
		}
	}
	return points;
}

function perpendicularDistance(point: [number, number], start: [number, number], end: [number, number]): number {
	const dx = end[0] - start[0];
	const dy = end[1] - start[1];
	if (dx === 0 && dy === 0) return Math.hypot(point[0] - start[0], point[1] - start[1]);
	const t = ((point[0] - start[0]) * dx + (point[1] - start[1]) * dy) / (dx * dx + dy * dy);
	const clamped = Math.max(0, Math.min(1, t));
	return Math.hypot(point[0] - (start[0] + clamped * dx), point[1] - (start[1] + clamped * dy));
}

function simplify(points: Array<[number, number]>, epsilon: number): Array<[number, number]> {
	if (points.length <= 2) return points;
	let maxDistance = 0;
	let index = 0;
	const last = points.length - 1;
	for (let i = 1; i < last; i++) {
		const distance = perpendicularDistance(points[i], points[0], points[last]);
		if (distance > maxDistance) {
			maxDistance = distance;
			index = i;
		}
	}
	if (maxDistance <= epsilon) return [points[0], points[last]];
	const left = simplify(points.slice(0, index + 1), epsilon);
	const right = simplify(points.slice(index), epsilon);
	return left.slice(0, -1).concat(right);
}

function project(points: Array<[number, number]>): Array<[number, number]> {
	const lat0 = (points[0][0] * Math.PI) / 180;
	return points.map(([lat, lon]) => [
		(lon - points[0][1]) * Math.cos(lat0) * 111320,
		(lat - points[0][0]) * 110540,
	]);
}

function bounds(points: Array<[number, number]>) {
	let minX = Infinity;
	let minY = Infinity;
	let maxX = -Infinity;
	let maxY = -Infinity;
	for (const [x, y] of points) {
		if (x < minX) minX = x;
		if (y < minY) minY = y;
		if (x > maxX) maxX = x;
		if (y > maxY) maxY = y;
	}
	return { minX, minY, maxX, maxY, span: Math.max(maxX - minX, maxY - minY) };
}

function firstPass(points: Array<[number, number]>, cell: number): Array<[number, number]> {
	const kept: Array<[number, number]> = [];
	const seen = new Set<string>();
	for (const point of points) {
		const key = `${Math.round(point[0] / cell)}:${Math.round(point[1] / cell)}`;
		if (seen.has(key)) continue;
		seen.add(key);
		kept.push(point);
	}
	return kept;
}

function splitGaps(points: Array<[number, number]>, maxGap: number): Array<Array<[number, number]>> {
	const segments: Array<Array<[number, number]>> = [];
	let current: Array<[number, number]> = [];
	for (const point of points) {
		const previous = current.at(-1);
		if (previous && Math.hypot(point[0] - previous[0], point[1] - previous[1]) > maxGap) {
			if (current.length > 1) segments.push(current);
			current = [];
		}
		current.push(point);
	}
	if (current.length > 1) segments.push(current);
	return segments;
}

function limitPoints(points: Array<[number, number]>, epsilon: number): Array<[number, number]> {
	let simplified = simplify(points, epsilon);
	if (simplified.length <= MAX_POINTS) return simplified;
	const step = (simplified.length - 1) / (MAX_POINTS - 1);
	return Array.from({ length: MAX_POINTS }, (_, index) => simplified[Math.round(index * step)]);
}

export function shapeFromGps(points: Array<[number, number]>): number[][][] | null {
	if (points.length < 2) return null;
	const projected = project(points);
	const box = bounds(projected);
	if (box.span < 20) return null;
	const cell = Math.max(8, box.span / 72);
	const traced = firstPass(projected, cell);
	const segments = splitGaps(traced, cell * 6)
		.map((segment) => limitPoints(segment, Math.max(6, box.span / 120)))
		.filter((segment) => segment.length > 1);
	if (!segments.length) return null;
	const pad = 8;
	const scale = (100 - pad * 2) / box.span;
	const offsetX = (100 - (box.maxX - box.minX) * scale) / 2;
	const offsetY = (100 - (box.maxY - box.minY) * scale) / 2;
	return segments.map((segment) =>
		segment.map(([x, y]) => [
			Math.round((offsetX + (x - box.minX) * scale) * 10) / 10,
			Math.round((offsetY + (box.maxY - y) * scale) * 10) / 10,
		]),
	);
}

export function trackFromFit(bytes: Uint8Array): number[][][] | null {
	return shapeFromGps(gpsFromFit(bytes));
}
