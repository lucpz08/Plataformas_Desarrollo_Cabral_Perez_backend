exports.ROLES = {
    ADMIN: 'admin',
    COLECCIONISTA: 'coleccionista'
};

exports.USER_STATUSES = ['activo', 'suspendido'];

exports.PROVINCES = [
    'Buenos Aires', 'CABA', 'Catamarca', 'Chaco', 'Chubut', 'Córdoba', 'Corrientes', 'Entre Ríos',
    'Formosa', 'Jujuy', 'La Pampa', 'La Rioja', 'Mendoza', 'Misiones', 'Neuquén', 'Río Negro',
    'Salta', 'San Juan', 'San Luis', 'Santa Cruz', 'Santa Fe', 'Santiago del Estero', 'Tierra del Fuego', 'Tucumán'
];

exports.CARD_TYPES = ['Fuego', 'Agua', 'Planta', 'Eléctrico', 'Psíquico', 'Lucha', 'Siniestro', 'Incoloro'];

exports.CARD_RARITIES = ['Común', 'Poco común', 'Rara', 'Holo Rara', 'Ultra Rara', 'Secreta', 'Ilustración Especial'];

exports.MAX_REFERENCE_PRICE = 100000000;

exports.OPEN_LISTING_STATUSES = ['disponible', 'reservado'];

exports.CONDITIONS = ['mint', 'near_mint', 'excellent', 'good', 'played', 'poor'];

exports.LANGUAGES = ['ES', 'EN', 'JP'];

exports.COLLECTION_MAX_QUANTITY = 99;
exports.COLLECTION_NOTES_MAX_LENGTH = 200;

exports.INTENTS = ['vender', 'cambiar', 'busco'];

exports.LISTING_MAX_PRICE = 100000000;
exports.LISTING_MAX_DESCRIPTION = 500;
exports.LISTING_BULK_MAX = 50;

exports.MESSAGE_MAX_LENGTH = 1000;

exports.PASSWORD_MIN_LENGTH = 6;
exports.PROFILE_BIO_MAX_LENGTH = 280;

exports.REVIEW_COMMENT_MAX_LENGTH = 500;
exports.REVIEW_LOW_RATING_MIN_COMMENT = 10;
exports.REVIEW_TAGS = [
    'Carta como se describió',
    'Buena comunicación',
    'Envío rápido',
    'Pago al instante',
    'Embalaje cuidado',
    'Puntual en el encuentro'
];
