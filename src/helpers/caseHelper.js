const toCamel = (key) => key.replace(/_([a-z])/g, (match, letter) => letter.toUpperCase());

exports.mapRow = (row) => {
    if (!row) return null;
    return Object.fromEntries(Object.entries(row).map(([key, value]) => [toCamel(key), value]));
}

exports.mapRows = (rows) => rows.map(exports.mapRow);
