const toCamel = (key) => key.replace(/_([a-z])/g, (match, letter) => letter.toUpperCase());

exports.mapRow = (row) => {
    if (!row) return null;
    return Object.fromEntries(Object.entries(row).map(([key, value]) => [toCamel(key), value]));
}

exports.mapRows = (rows) => rows.map(exports.mapRow);

exports.splitRow = (row) => {
    const base = {};
    const nested = {};
    for (const [key, value] of Object.entries(row)) {
        const separator = key.indexOf('__');
        if (separator === -1) {
            base[key] = value;
        } else {
            const prefix = key.slice(0, separator);
            nested[prefix] = nested[prefix] ?? {};
            nested[prefix][key.slice(separator + 2)] = value;
        }
    }
    return { base, nested };
}
