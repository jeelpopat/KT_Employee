export const extractEmployeeRequestList = (payload, collectionFields = []) => {
  const pending = [payload];
  const visited = new Set();
  const fields = [...collectionFields, 'data', 'results', 'items'];
  let emptyList = null;

  while (pending.length > 0) {
    const current = pending.shift();
    if (Array.isArray(current)) {
      if (current.length > 0) return current;
      emptyList = current;
      continue;
    }
    if (!current || typeof current !== 'object' || visited.has(current)) continue;
    visited.add(current);
    fields.forEach((field) => {
      if (current[field] !== undefined) pending.push(current[field]);
    });
  }

  return emptyList || [];
};
