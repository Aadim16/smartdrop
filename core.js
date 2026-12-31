const rad = (degrees) => (degrees * Math.PI) / 180;

export function metres(a, b) {
  const h =
    Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(rad(a.lat)) *
      Math.cos(rad(b.lat)) *
      Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 12742000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function decode(s) {
  if (typeof s !== "string" || !s.length) {
    return [];
  }

  let i = 0;
  let lat = 0;
  let lng = 0;
  const out = [];

  const next = () => {
    let result = 0;
    let shift = 0;
    let byte;
    do {
      if (i >= s.length) {
        throw new Error("Malformed polyline.");
      }
      byte = s.charCodeAt(i++) - 63;
      result |= (byte & 31) << shift;
      shift += 5;
    } while (byte >= 32);
    return result & 1 ? ~(result >> 1) : result >> 1;
  };

  while (i < s.length) {
    lat += next();
    lng += next();
    out.push({ lat: lat / 1e5, lng: lng / 1e5 });
  }
  return out;
}

export function measure(pts) {
  if (!Array.isArray(pts) || pts.length < 2) {
    throw new Error("Route must contain at least two valid points.");
  }

  let distance = 0;
  return pts.map((point, index) => ({
    ...point,
    along: index ? (distance += metres(pts[index - 1], point)) : 0,
  }));
}

export function pointAt(line, d) {
  let index = line.findIndex((point) => point.along >= d);
  if (index < 0) {
    index = line.length - 1;
  }
  index = Math.max(index, 1);

  const a = line[index - 1];
  const b = line[index];
  const t = b.along > a.along ? (d - a.along) / (b.along - a.along) : 0;
  const heading = Math.round(
    ((Math.atan2((b.lng - a.lng) * Math.cos(rad(a.lat)), b.lat - a.lat) * 180) /
      Math.PI +
      360) %
      360,
  );

  return {
    lat: a.lat + (b.lat - a.lat) * t,
    lng: a.lng + (b.lng - a.lng) * t,
    along: d,
    heading,
  };
}

// matrix(points) resolves to [{distance, duration} | null] in the same order.
export async function optimize(
  line,
  matrix,
  { step = 500, budget = 600, onProgress = () => {} } = {},
) {
  if (!Array.isArray(line) || line.length < 2) {
    throw new Error("Route must contain at least two points.");
  }

  const total = line.at(-1).along;
  if (!(total > 0)) {
    throw new Error("Route has zero length.");
  }

  const seen = new Set();
  const found = [];

  async function evaluate(distances) {
    const todo = [];
    for (const raw of distances) {
      const d = Math.min(total, Math.max(0, raw));
      const key = Math.round(d / 25);
      if (!seen.has(key) && seen.size < budget) {
        seen.add(key);
        todo.push(pointAt(line, d));
      }
    }

    for (let i = 0; i < todo.length; i += 50) {
      const chunk = todo.slice(i, i + 50);
      const result = await matrix(chunk);
      if (Array.isArray(result)) {
        result.forEach((route, index) => {
          if (route && Number.isFinite(route.distance)) {
            found.push({ ...chunk[index], ...route });
          }
        });
      }
      onProgress(seen.size);
    }

    found.sort((a, b) => a.distance - b.distance || a.duration - b.duration);
  }

  // Coarse pass keeps part of the budget for refinement.
  let spacing = Math.max(step, total / (budget * 0.6));
  const count = Math.ceil(total / spacing);
  await evaluate(
    Array.from({ length: count + 1 }, (_, index) => (index * total) / count),
  );

  for (const next of [Math.min(250, spacing / 2), 75]) {
    const around = found.slice(0, 3).flatMap((candidate) => {
      const out = [];
      for (
        let d = candidate.along - spacing;
        d <= candidate.along + spacing;
        d += next
      ) {
        out.push(d);
      }
      return out;
    });
    await evaluate(around);
    spacing = next;
  }

  return { ranked: found, checked: seen.size };
}