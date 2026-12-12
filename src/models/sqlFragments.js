exports.cardColumns = (alias, prefix) => `
    ${alias}.id AS ${prefix}__id, ${alias}.name AS ${prefix}__name, ${alias}.set_id AS ${prefix}__set_id,
    ${alias}.set_name AS ${prefix}__set_name, ${alias}.set_total AS ${prefix}__set_total, ${alias}.number AS ${prefix}__number,
    ${alias}.type AS ${prefix}__type, ${alias}.rarity AS ${prefix}__rarity, ${alias}.reference_price AS ${prefix}__reference_price,
    ${alias}.image_small AS ${prefix}__image_small, ${alias}.image_large AS ${prefix}__image_large, ${alias}.active AS ${prefix}__active
`;

exports.itemColumns = (alias, prefix) => `
    ${alias}.id AS ${prefix}__id, ${alias}.card_condition AS ${prefix}__condition, ${alias}.language AS ${prefix}__language,
    ${alias}.quantity AS ${prefix}__quantity, ${alias}.verification AS ${prefix}__verification, ${alias}.photo_url AS ${prefix}__photo_url
`;

exports.profileColumns = (alias, ratingAlias, prefix) => `
    ${alias}.id AS ${prefix}__id, ${alias}.username AS ${prefix}__username, ${alias}.display_name AS ${prefix}__display_name,
    ${alias}.avatar_url AS ${prefix}__avatar_url, ${alias}.province AS ${prefix}__province, ${alias}.city AS ${prefix}__city,
    ${alias}.role AS ${prefix}__role, ${alias}.status AS ${prefix}__status, ${alias}.created_at AS ${prefix}__created_at,
    COALESCE(${ratingAlias}.average, 0) AS ${prefix}__rating_average, COALESCE(${ratingAlias}.total, 0) AS ${prefix}__rating_count
`;

exports.ratingJoin = (userAlias, ratingAlias) => `
    LEFT JOIN (
        SELECT reviewee_id, AVG(rating) AS average, COUNT(*) AS total
        FROM reviews
        GROUP BY reviewee_id
    ) ${ratingAlias} ON ${ratingAlias}.reviewee_id = ${userAlias}.id
`;
