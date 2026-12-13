CREATE DATABASE IF NOT EXISTS riolup_tcg CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE riolup_tcg;

SET FOREIGN_KEY_CHECKS = 0;
DROP TABLE IF EXISTS reports;
DROP TABLE IF EXISTS reviews;
DROP TABLE IF EXISTS messages;
DROP TABLE IF EXISTS conversations;
DROP TABLE IF EXISTS claims;
DROP TABLE IF EXISTS listings;
DROP TABLE IF EXISTS collection_items;
DROP TABLE IF EXISTS cards;
DROP TABLE IF EXISTS users;
SET FOREIGN_KEY_CHECKS = 1;

CREATE TABLE users (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  username VARCHAR(20) NOT NULL UNIQUE,
  display_name VARCHAR(40) NOT NULL,
  email VARCHAR(120) NOT NULL UNIQUE,
  password VARCHAR(100) NOT NULL,
  role ENUM('admin', 'coleccionista') NOT NULL DEFAULT 'coleccionista',
  status ENUM('activo', 'suspendido') NOT NULL DEFAULT 'activo',
  province VARCHAR(40) NULL,
  city VARCHAR(60) NULL,
  bio VARCHAR(280) NOT NULL DEFAULT '',
  avatar_url VARCHAR(500) NULL,
  last_login_at DATETIME NULL,
  notifications_seen_at DATETIME NULL,
  password_changed_at DATETIME NULL,
  token_version INT UNSIGNED NOT NULL DEFAULT 0,
  suspended_at DATETIME NULL,
  suspended_by INT UNSIGNED NULL,
  suspension_reason VARCHAR(300) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_users_suspended_by FOREIGN KEY (suspended_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE = InnoDB;

CREATE TABLE cards (
  id VARCHAR(30) PRIMARY KEY,
  name VARCHAR(60) NOT NULL,
  set_id VARCHAR(12) NOT NULL,
  set_name VARCHAR(60) NOT NULL,
  set_total SMALLINT UNSIGNED NOT NULL,
  number VARCHAR(8) NOT NULL,
  type VARCHAR(20) NOT NULL,
  rarity VARCHAR(30) NOT NULL,
  reference_price INT UNSIGNED NOT NULL,
  image_small VARCHAR(500) NULL,
  image_large VARCHAR(500) NULL,
  active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_cards_set_number (set_id, number),
  KEY idx_cards_name (name)
) ENGINE = InnoDB;

CREATE TABLE collection_items (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  card_id VARCHAR(30) NOT NULL,
  quantity SMALLINT UNSIGNED NOT NULL DEFAULT 1,
  card_condition ENUM('mint', 'near_mint', 'excellent', 'good', 'played', 'poor') NOT NULL,
  language ENUM('ES', 'EN', 'JP') NOT NULL DEFAULT 'ES',
  notes VARCHAR(300) NOT NULL DEFAULT '',
  photo_url VARCHAR(500) NULL,
  verification ENUM('none', 'pending', 'verified', 'rejected') NOT NULL DEFAULT 'none',
  verification_requested_at DATETIME NULL,
  verified_at DATETIME NULL,
  verified_by INT UNSIGNED NULL,
  verification_note VARCHAR(300) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_collection_variant (user_id, card_id, card_condition, language),
  CONSTRAINT fk_collection_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_collection_card FOREIGN KEY (card_id) REFERENCES cards (id),
  CONSTRAINT fk_collection_verified_by FOREIGN KEY (verified_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE = InnoDB;

CREATE TABLE listings (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  card_id VARCHAR(30) NOT NULL,
  collection_item_id INT UNSIGNED NULL,
  intent ENUM('vender', 'cambiar', 'busco') NOT NULL,
  price INT UNSIGNED NULL,
  currency CHAR(3) NOT NULL DEFAULT 'ARS',
  description VARCHAR(500) NOT NULL DEFAULT '',
  status ENUM('disponible', 'reservado', 'completado', 'cancelado') NOT NULL DEFAULT 'disponible',
  province VARCHAR(40) NULL,
  moderated_at DATETIME NULL,
  moderated_by INT UNSIGNED NULL,
  moderation_reason VARCHAR(300) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_listings_status_intent (status, intent),
  KEY idx_listings_card (card_id),
  CONSTRAINT fk_listings_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_listings_card FOREIGN KEY (card_id) REFERENCES cards (id),
  CONSTRAINT fk_listings_item FOREIGN KEY (collection_item_id) REFERENCES collection_items (id) ON DELETE SET NULL,
  CONSTRAINT fk_listings_moderated_by FOREIGN KEY (moderated_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE = InnoDB;

CREATE TABLE claims (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  listing_id INT UNSIGNED NOT NULL,
  claimant_id INT UNSIGNED NOT NULL,
  status ENUM('active', 'cancelled', 'completed') NOT NULL DEFAULT 'active',
  cancelled_by INT UNSIGNED NULL,
  closed_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_claims_listing_status (listing_id, status),
  CONSTRAINT fk_claims_listing FOREIGN KEY (listing_id) REFERENCES listings (id) ON DELETE CASCADE,
  CONSTRAINT fk_claims_claimant FOREIGN KEY (claimant_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_claims_cancelled_by FOREIGN KEY (cancelled_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE = InnoDB;

CREATE TABLE conversations (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_one_id INT UNSIGNED NOT NULL,
  user_two_id INT UNSIGNED NOT NULL,
  listing_id INT UNSIGNED NULL,
  claim_id INT UNSIGNED NULL,
  last_message_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_conversations_users (user_one_id, user_two_id),
  CONSTRAINT fk_conversations_user_one FOREIGN KEY (user_one_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_conversations_user_two FOREIGN KEY (user_two_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_conversations_listing FOREIGN KEY (listing_id) REFERENCES listings (id) ON DELETE SET NULL,
  CONSTRAINT fk_conversations_claim FOREIGN KEY (claim_id) REFERENCES claims (id) ON DELETE SET NULL
) ENGINE = InnoDB;

CREATE TABLE messages (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  conversation_id INT UNSIGNED NOT NULL,
  sender_id INT UNSIGNED NOT NULL,
  body VARCHAR(1000) NOT NULL,
  read_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_messages_conversation (conversation_id, created_at),
  CONSTRAINT fk_messages_conversation FOREIGN KEY (conversation_id) REFERENCES conversations (id) ON DELETE CASCADE,
  CONSTRAINT fk_messages_sender FOREIGN KEY (sender_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE = InnoDB;

CREATE TABLE reviews (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  listing_id INT UNSIGNED NOT NULL,
  claim_id INT UNSIGNED NOT NULL,
  reviewer_id INT UNSIGNED NOT NULL,
  reviewee_id INT UNSIGNED NOT NULL,
  rating TINYINT UNSIGNED NOT NULL,
  tags JSON NOT NULL,
  comment VARCHAR(500) NOT NULL DEFAULT '',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_reviews_claim_reviewer (claim_id, reviewer_id),
  KEY idx_reviews_reviewee (reviewee_id),
  CONSTRAINT chk_reviews_rating CHECK (rating BETWEEN 1 AND 5),
  CONSTRAINT fk_reviews_listing FOREIGN KEY (listing_id) REFERENCES listings (id),
  CONSTRAINT fk_reviews_claim FOREIGN KEY (claim_id) REFERENCES claims (id),
  CONSTRAINT fk_reviews_reviewer FOREIGN KEY (reviewer_id) REFERENCES users (id),
  CONSTRAINT fk_reviews_reviewee FOREIGN KEY (reviewee_id) REFERENCES users (id)
) ENGINE = InnoDB;

CREATE TABLE reports (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  listing_id INT UNSIGNED NOT NULL,
  reporter_id INT UNSIGNED NOT NULL,
  reason ENUM('fake', 'misleading', 'price', 'spam', 'other') NOT NULL,
  details VARCHAR(300) NOT NULL DEFAULT '',
  status ENUM('pending', 'dismissed', 'actioned') NOT NULL DEFAULT 'pending',
  resolved_at DATETIME NULL,
  resolved_by INT UNSIGNED NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_reports_status (status),
  CONSTRAINT fk_reports_listing FOREIGN KEY (listing_id) REFERENCES listings (id) ON DELETE CASCADE,
  CONSTRAINT fk_reports_reporter FOREIGN KEY (reporter_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_reports_resolved_by FOREIGN KEY (resolved_by) REFERENCES users (id) ON DELETE SET NULL
) ENGINE = InnoDB;

INSERT INTO users (id, username, display_name, email, password, role, status, province, city, bio, avatar_url, last_login_at, suspended_at, suspended_by, suspension_reason, created_at) VALUES
  (1, 'riolup_admin', 'Equipo Riolup', 'admin@riolup.com', '$2b$10$fpgr.ilhcODmHfS2R258bOXYLiwetf8mselh12qyrsIyXUqk3Pa5K', 'admin', 'activo', 'CABA', 'Palermo', 'Cuenta oficial de moderación de Riolup TCG.', NULL, NULL, NULL, NULL, NULL, '2026-08-01 12:00:00'),
  (2, 'mati_holo', 'Matías Ríos', 'mati@riolup.com', '$2b$10$.A6MUnOCjBDayK9SOBghye9Qy88uJ4mcHPAVU5L1YLUwIWoLXdUq6', 'coleccionista', 'activo', 'Córdoba', 'Córdoba Capital', 'Coleccionista de Base Set desde chico. Siempre abierto a cambios.', NULL, NULL, NULL, NULL, NULL, '2026-08-05 15:30:00'),
  (3, 'cami.cards', 'Camila Sosa', 'camila@riolup.com', '$2b$10$QhKmfDCw5J9E45ZGrkHdOOTAB6WQ1cbWMK87oW.KOVOLSuflfbNWa', 'coleccionista', 'activo', 'Buenos Aires', 'La Plata', 'Fan de las eeveelutions. Busco cartas de Jungle en buen estado.', NULL, NULL, NULL, NULL, NULL, '2026-08-09 18:10:00'),
  (4, 'nico_charizard', 'Nicolás Gómez', 'nico@riolup.com', '$2b$10$ImdbGwEa7EOrHOAZopUSuOPSbi6ReninMauyHy6crgaT0sqtqWoVC', 'coleccionista', 'activo', 'Santa Fe', 'Rosario', 'Completando todos los Charizard. Respondo rápido.', NULL, NULL, NULL, NULL, NULL, '2026-08-14 20:45:00'),
  (5, 'flor_pokeball', 'Florencia Díaz', 'flor@riolup.com', '$2b$10$x9KOgQ4F7mB5NfISQD.YI.UUYbz3UCCfltv81tVmfEQH.bXnOhFYa', 'coleccionista', 'activo', 'Mendoza', 'Godoy Cruz', 'Juego competitivo y colecciono cartas japonesas.', NULL, NULL, NULL, NULL, NULL, '2026-08-20 13:00:00'),
  (6, 'tomi_trader', 'Tomás Herrera', 'tomi@riolup.com', '$2b$10$Th8SdT42vvXeRx7ok3oHaeC1Lo1y7FUc.tiyyRUrMPCe.yHj3WKnq', 'coleccionista', 'activo', 'CABA', 'Caballito', 'Compro, vendo y cambio. Envíos a todo el país.', NULL, NULL, NULL, NULL, NULL, '2026-09-02 10:20:00'),
  (7, 'juli_fossil', 'Julieta Paz', 'juli@riolup.com', '$2b$10$bR4qDwYo6K8xHIh.S48qQ.V4LVbnohQ7W2CcEiZftprVuu/TKtOFe', 'coleccionista', 'suspendido', 'Tucumán', 'San Miguel de Tucumán', 'Coleccionista de Fossil.', NULL, NULL, '2026-09-14 12:00:00', 1, 'Publicó un Zapdos primera edición falso. Varios usuarios lo reportaron con fotos.', '2026-09-11 16:40:00');

INSERT INTO cards (id, name, set_id, set_name, set_total, number, type, rarity, reference_price, image_small, image_large, active) VALUES
  ('base1-1', 'Alakazam', 'base1', 'Base Set', 102, '1', 'Psíquico', 'Holo Rara', 180000, 'https://images.pokemontcg.io/base1/1.png', 'https://images.pokemontcg.io/base1/1_hires.png', 1),
  ('base1-2', 'Blastoise', 'base1', 'Base Set', 102, '2', 'Agua', 'Holo Rara', 420000, 'https://images.pokemontcg.io/base1/2.png', 'https://images.pokemontcg.io/base1/2_hires.png', 1),
  ('base1-3', 'Chansey', 'base1', 'Base Set', 102, '3', 'Incoloro', 'Holo Rara', 150000, 'https://images.pokemontcg.io/base1/3.png', 'https://images.pokemontcg.io/base1/3_hires.png', 1),
  ('base1-4', 'Charizard', 'base1', 'Base Set', 102, '4', 'Fuego', 'Holo Rara', 1350000, 'https://images.pokemontcg.io/base1/4.png', 'https://images.pokemontcg.io/base1/4_hires.png', 1),
  ('base1-6', 'Gyarados', 'base1', 'Base Set', 102, '6', 'Agua', 'Holo Rara', 160000, 'https://images.pokemontcg.io/base1/6.png', 'https://images.pokemontcg.io/base1/6_hires.png', 1),
  ('base1-8', 'Machamp', 'base1', 'Base Set', 102, '8', 'Lucha', 'Holo Rara', 90000, 'https://images.pokemontcg.io/base1/8.png', 'https://images.pokemontcg.io/base1/8_hires.png', 1),
  ('base1-10', 'Mewtwo', 'base1', 'Base Set', 102, '10', 'Psíquico', 'Holo Rara', 230000, 'https://images.pokemontcg.io/base1/10.png', 'https://images.pokemontcg.io/base1/10_hires.png', 1),
  ('base1-15', 'Venusaur', 'base1', 'Base Set', 102, '15', 'Planta', 'Holo Rara', 380000, 'https://images.pokemontcg.io/base1/15.png', 'https://images.pokemontcg.io/base1/15_hires.png', 1),
  ('base1-16', 'Zapdos', 'base1', 'Base Set', 102, '16', 'Eléctrico', 'Holo Rara', 170000, 'https://images.pokemontcg.io/base1/16.png', 'https://images.pokemontcg.io/base1/16_hires.png', 1),
  ('base1-58', 'Pikachu', 'base1', 'Base Set', 102, '58', 'Eléctrico', 'Común', 25000, 'https://images.pokemontcg.io/base1/58.png', 'https://images.pokemontcg.io/base1/58_hires.png', 1),
  ('base2-3', 'Flareon', 'base2', 'Jungle', 64, '3', 'Fuego', 'Holo Rara', 120000, 'https://images.pokemontcg.io/base2/3.png', 'https://images.pokemontcg.io/base2/3_hires.png', 1),
  ('base2-4', 'Jolteon', 'base2', 'Jungle', 64, '4', 'Eléctrico', 'Holo Rara', 125000, 'https://images.pokemontcg.io/base2/4.png', 'https://images.pokemontcg.io/base2/4_hires.png', 1),
  ('base2-10', 'Scyther', 'base2', 'Jungle', 64, '10', 'Planta', 'Holo Rara', 110000, 'https://images.pokemontcg.io/base2/10.png', 'https://images.pokemontcg.io/base2/10_hires.png', 1),
  ('base2-11', 'Snorlax', 'base2', 'Jungle', 64, '11', 'Incoloro', 'Holo Rara', 135000, 'https://images.pokemontcg.io/base2/11.png', 'https://images.pokemontcg.io/base2/11_hires.png', 1),
  ('base2-12', 'Vaporeon', 'base2', 'Jungle', 64, '12', 'Agua', 'Holo Rara', 130000, 'https://images.pokemontcg.io/base2/12.png', 'https://images.pokemontcg.io/base2/12_hires.png', 1),
  ('base3-2', 'Articuno', 'base3', 'Fossil', 62, '2', 'Agua', 'Holo Rara', 115000, 'https://images.pokemontcg.io/base3/2.png', 'https://images.pokemontcg.io/base3/2_hires.png', 1),
  ('base3-4', 'Dragonite', 'base3', 'Fossil', 62, '4', 'Incoloro', 'Holo Rara', 190000, 'https://images.pokemontcg.io/base3/4.png', 'https://images.pokemontcg.io/base3/4_hires.png', 1),
  ('base3-5', 'Gengar', 'base3', 'Fossil', 62, '5', 'Psíquico', 'Holo Rara', 210000, 'https://images.pokemontcg.io/base3/5.png', 'https://images.pokemontcg.io/base3/5_hires.png', 1),
  ('base3-7', 'Hitmonlee', 'base3', 'Fossil', 62, '7', 'Lucha', 'Holo Rara', 70000, 'https://images.pokemontcg.io/base3/7.png', 'https://images.pokemontcg.io/base3/7_hires.png', 1),
  ('base3-10', 'Lapras', 'base3', 'Fossil', 62, '10', 'Agua', 'Holo Rara', 95000, 'https://images.pokemontcg.io/base3/10.png', 'https://images.pokemontcg.io/base3/10_hires.png', 1),
  ('base3-12', 'Moltres', 'base3', 'Fossil', 62, '12', 'Fuego', 'Holo Rara', 120000, 'https://images.pokemontcg.io/base3/12.png', 'https://images.pokemontcg.io/base3/12_hires.png', 1),
  ('base3-15', 'Zapdos', 'base3', 'Fossil', 62, '15', 'Eléctrico', 'Holo Rara', 105000, 'https://images.pokemontcg.io/base3/15.png', 'https://images.pokemontcg.io/base3/15_hires.png', 1),
  ('swsh7-215', 'Umbreon VMAX', 'swsh7', 'Evolving Skies', 203, '215', 'Siniestro', 'Secreta', 1900000, 'https://images.pokemontcg.io/swsh7/215.png', 'https://images.pokemontcg.io/swsh7/215_hires.png', 1),
  ('sv3pt5-199', 'Charizard ex', 'sv3pt5', '151', 165, '199', 'Fuego', 'Ilustración Especial', 520000, 'https://images.pokemontcg.io/sv3pt5/199.png', 'https://images.pokemontcg.io/sv3pt5/199_hires.png', 1);

INSERT INTO collection_items (id, user_id, card_id, quantity, card_condition, language, notes, photo_url, verification, verification_requested_at, created_at) VALUES
  (1, 2, 'base1-2', 1, 'near_mint', 'ES', '', NULL, 'verified', NULL, '2026-08-06 10:00:00'),
  (2, 2, 'base1-15', 1, 'excellent', 'ES', '', NULL, 'none', NULL, '2026-08-06 10:05:00'),
  (3, 2, 'base1-58', 3, 'good', 'ES', 'Una tiene el borde gastado.', NULL, 'none', NULL, '2026-08-07 11:00:00'),
  (4, 2, 'base3-5', 1, 'near_mint', 'EN', '', NULL, 'pending', '2026-10-20 19:00:00', '2026-10-20 19:00:00'),
  (5, 2, 'base2-11', 1, 'excellent', 'ES', '', NULL, 'none', NULL, '2026-09-15 14:00:00'),
  (6, 2, 'base1-6', 1, 'played', 'ES', '', NULL, 'none', NULL, '2026-09-18 09:30:00'),
  (7, 3, 'base2-3', 1, 'mint', 'ES', '', NULL, 'verified', NULL, '2026-08-10 12:00:00'),
  (8, 3, 'base2-12', 1, 'near_mint', 'ES', '', NULL, 'verified', NULL, '2026-08-10 12:10:00'),
  (9, 3, 'base1-10', 1, 'excellent', 'ES', '', NULL, 'none', NULL, '2026-08-22 17:00:00'),
  (10, 3, 'base3-2', 1, 'good', 'ES', '', NULL, 'none', NULL, '2026-09-03 15:00:00'),
  (11, 4, 'base1-4', 1, 'excellent', 'ES', 'Sin rayones en el holo.', NULL, 'verified', NULL, '2026-08-15 21:00:00'),
  (12, 4, 'sv3pt5-199', 1, 'mint', 'ES', '', NULL, 'pending', '2026-10-22 22:00:00', '2026-10-22 22:00:00'),
  (13, 4, 'base1-16', 1, 'near_mint', 'ES', '', NULL, 'none', NULL, '2026-08-30 18:00:00'),
  (14, 4, 'base3-4', 1, 'good', 'ES', '', NULL, 'none', NULL, '2026-09-09 13:00:00'),
  (15, 5, 'swsh7-215', 1, 'mint', 'JP', '', NULL, 'verified', NULL, '2026-08-21 11:00:00'),
  (16, 5, 'base1-1', 1, 'near_mint', 'JP', '', NULL, 'none', NULL, '2026-08-28 16:00:00'),
  (17, 5, 'base2-10', 1, 'excellent', 'ES', '', NULL, 'none', NULL, '2026-09-12 10:00:00'),
  (18, 6, 'base1-3', 2, 'good', 'ES', '', NULL, 'none', NULL, '2026-09-03 12:00:00'),
  (19, 6, 'base1-8', 1, 'excellent', 'ES', '', NULL, 'none', NULL, '2026-09-04 12:00:00'),
  (20, 6, 'base3-10', 1, 'near_mint', 'ES', '', NULL, 'pending', '2026-10-25 20:00:00', '2026-10-25 20:00:00'),
  (21, 6, 'base3-12', 1, 'played', 'ES', '', NULL, 'none', NULL, '2026-09-20 12:00:00'),
  (22, 6, 'base2-4', 1, 'near_mint', 'ES', '', NULL, 'none', NULL, '2026-09-21 12:00:00'),
  (23, 7, 'base3-15', 1, 'excellent', 'ES', '', NULL, 'rejected', NULL, '2026-09-12 10:00:00'),
  (24, 7, 'base3-7', 1, 'good', 'ES', '', NULL, 'none', NULL, '2026-09-12 10:10:00');

INSERT INTO listings (id, user_id, card_id, collection_item_id, intent, price, currency, description, status, province, created_at, updated_at) VALUES
  (1, 2, 'base1-2', 1, 'vender', 450000, 'ARS', 'Blastoise verificado, near mint. Entrego en mano en Córdoba Capital o envío.', 'disponible', 'Córdoba', '2026-10-10 18:00:00', '2026-10-10 18:00:00'),
  (2, 2, 'base1-6', 6, 'cambiar', NULL, 'ARS', 'Lo cambio por cualquier holo de Jungle.', 'disponible', 'Córdoba', '2026-10-12 15:00:00', '2026-10-12 15:00:00'),
  (3, 3, 'base1-10', 9, 'vender', 240000, 'ARS', 'Mewtwo excelente estado. Ideal para completar el Base Set.', 'reservado', 'Buenos Aires', '2026-10-05 12:00:00', '2026-10-21 16:00:00'),
  (4, 3, 'base1-4', NULL, 'busco', 1200000, 'ARS', 'Busco Charizard Base Set en estado excelente o mejor. Pago hasta el precio indicado.', 'disponible', 'Buenos Aires', '2026-10-18 20:00:00', '2026-10-18 20:00:00'),
  (5, 4, 'base1-4', 11, 'vender', 1400000, 'ARS', 'Charizard Base Set verificado. Solo entrega en mano en Rosario.', 'disponible', 'Santa Fe', '2026-10-19 21:30:00', '2026-10-19 21:30:00'),
  (6, 4, 'base3-4', 14, 'cambiar', NULL, 'ARS', 'Cambio Dragonite por Gengar o Articuno de Fossil.', 'disponible', 'Santa Fe', '2026-10-02 14:00:00', '2026-10-02 14:00:00'),
  (7, 5, 'swsh7-215', 15, 'vender', 1950000, 'ARS', 'Umbreon VMAX alt art japonesa, mint. Sale con sleeve y toploader.', 'disponible', 'Mendoza', '2026-10-24 11:00:00', '2026-10-24 11:00:00'),
  (8, 5, 'base2-3', NULL, 'busco', 110000, 'ARS', 'Busco Flareon de Jungle para completar las eeveelutions.', 'disponible', 'Mendoza', '2026-10-26 09:00:00', '2026-10-26 09:00:00'),
  (9, 6, 'base1-8', 19, 'vender', 85000, 'ARS', 'Machamp holo, excelente.', 'completado', 'CABA', '2026-09-10 12:00:00', '2026-09-25 18:00:00'),
  (10, 6, 'base2-4', 22, 'vender', 120000, 'ARS', 'Jolteon near mint. Envíos por correo a todo el país.', 'disponible', 'CABA', '2026-10-14 17:00:00', '2026-10-14 17:00:00'),
  (11, 6, 'base1-3', 18, 'vender', 140000, 'ARS', 'Chansey holo, buen estado.', 'completado', 'CABA', '2026-09-08 12:00:00', '2026-09-20 15:00:00'),
  (12, 2, 'base2-11', 5, 'vender', 130000, 'ARS', 'Snorlax holo de Jungle.', 'cancelado', 'Córdoba', '2026-09-16 12:00:00', '2026-09-30 12:00:00'),
  (13, 7, 'base3-15', 23, 'vender', 400000, 'ARS', 'Zapdos Fossil primera edición.', 'cancelado', 'Tucumán', '2026-09-13 12:00:00', '2026-09-14 12:00:00'),
  (14, 5, 'base1-1', 16, 'vender', 175000, 'ARS', 'Alakazam japonés near mint. Envío por correo con folio y toploader.', 'completado', 'Mendoza', '2026-10-15 13:00:00', '2026-10-24 19:30:00'),
  (15, 2, 'swsh7-215', NULL, 'busco', 1800000, 'ARS', 'Busco Umbreon VMAX alternativo en near mint o mejor. Pago por transferencia.', 'disponible', 'Córdoba', '2026-10-27 12:00:00', '2026-10-27 12:00:00'),
  (16, 4, 'base1-15', NULL, 'busco', 400000, 'ARS', 'Me falta el Venusaur para cerrar los tres iniciales del Base Set.', 'disponible', 'Santa Fe', '2026-10-28 08:30:00', '2026-10-28 08:30:00');

INSERT INTO claims (id, listing_id, claimant_id, status, closed_at, created_at) VALUES
  (1, 3, 2, 'active', NULL, '2026-10-21 16:00:00'),
  (2, 9, 4, 'completed', '2026-09-25 18:00:00', '2026-09-18 12:00:00'),
  (3, 11, 3, 'completed', '2026-09-20 15:00:00', '2026-09-15 12:00:00'),
  (4, 14, 2, 'completed', '2026-10-24 19:30:00', '2026-10-16 21:00:00');

INSERT INTO conversations (id, user_one_id, user_two_id, listing_id, claim_id, last_message_at, created_at) VALUES
  (1, 2, 3, 3, 1, '2026-10-27 21:15:00', '2026-10-21 16:00:00'),
  (2, 4, 6, 9, 2, '2026-09-25 18:00:00', '2026-09-18 12:00:00'),
  (3, 2, 6, NULL, NULL, '2026-10-26 14:40:00', '2026-10-26 14:00:00'),
  (4, 2, 4, 5, NULL, '2026-10-28 10:05:00', '2026-10-28 09:50:00'),
  (5, 2, 5, 14, 4, '2026-10-24 19:35:00', '2026-10-16 21:00:00');

INSERT INTO messages (id, conversation_id, sender_id, body, read_at, created_at) VALUES
  (1, 1, 2, '¡Hola Camila! Te reservé el Mewtwo, ¿sigue disponible?', '2026-10-21 16:01:00', '2026-10-21 16:01:00'),
  (2, 1, 3, '¡Hola! Sí, es tuyo. ¿Preferís envío o nos vemos?', '2026-10-21 16:20:00', '2026-10-21 16:20:00'),
  (3, 1, 2, 'Envío por correo así no viajo. ¿Te transfiero hoy?', '2026-10-21 16:25:00', '2026-10-21 16:25:00'),
  (4, 1, 3, 'Dale, te paso el CBU por acá. Lo despacho el lunes.', NULL, '2026-10-27 21:15:00'),
  (5, 2, 4, 'Buenas Tomás, me interesa el Machamp.', '2026-09-18 12:00:00', '2026-09-18 12:00:00'),
  (6, 2, 6, 'Genial, te lo reservo. ¿Sos de Rosario?', '2026-09-18 12:30:00', '2026-09-18 12:30:00'),
  (7, 2, 4, 'Sí, mandalo por Andreani porfa.', '2026-09-18 12:32:00', '2026-09-18 12:32:00'),
  (8, 2, 4, '¡Me llegó perfecto! Gracias.', '2026-09-25 18:00:00', '2026-09-25 18:00:00'),
  (9, 3, 6, 'Hola Mati, vi que tenés un Gyarados para cambiar.', '2026-10-26 14:00:00', '2026-10-26 14:00:00'),
  (10, 3, 2, 'Sí, ¿qué me ofrecés?', '2026-10-26 14:22:00', '2026-10-26 14:22:00'),
  (11, 3, 6, 'Tengo un Jolteon de Jungle near mint, ¿te sirve?', NULL, '2026-10-26 14:40:00'),
  (12, 4, 2, 'Hola Nico, ¿aceptás algo de cambio por el Charizard?', '2026-10-28 09:50:00', '2026-10-28 09:50:00'),
  (13, 4, 4, 'Solo venta por ahora, pero escucho ofertas 😄', NULL, '2026-10-28 10:05:00'),
  (14, 5, 2, '¡Hola! Acabo de reservar tu Alakazam. ¿Cómo coordinamos el pago y la entrega?', '2026-10-16 21:00:00', '2026-10-16 21:00:00'),
  (15, 5, 5, '¡Hola Matías! Te paso el alias por acá y lo despacho apenas se acredite.', '2026-10-16 21:12:00', '2026-10-16 21:12:00'),
  (16, 5, 2, 'Listo, transferido 🙌', '2026-10-16 21:30:00', '2026-10-16 21:30:00'),
  (17, 5, 2, '¡Me llegó hoy, impecable! Gracias Flor.', '2026-10-24 19:20:00', '2026-10-24 19:20:00'),
  (18, 5, 5, '¡Qué bueno! Ya la marqué como completada. ¡Gracias a vos!', '2026-10-24 19:35:00', '2026-10-24 19:35:00');

INSERT INTO reviews (id, listing_id, claim_id, reviewer_id, reviewee_id, rating, tags, comment, created_at) VALUES
  (1, 9, 2, 4, 6, 5, '[]', 'Envío rápido y la carta tal cual la descripción. ¡Recomendado!', '2026-09-25 18:10:00'),
  (2, 9, 2, 6, 4, 5, '[]', 'Pagó al instante, excelente comprador.', '2026-09-25 19:00:00'),
  (3, 11, 3, 3, 6, 4, '[]', 'Todo bien, tardó un par de días más en despachar.', '2026-09-20 16:00:00'),
  (4, 11, 3, 6, 3, 5, '[]', 'Muy buena onda, todo claro desde el principio.', '2026-09-20 17:00:00'),
  (5, 14, 4, 5, 2, 5, '["Pago al instante","Buena comunicación"]', 'Transfirió en minutos y respondió todo rápido. ¡Un placer!', '2026-10-24 20:00:00');

INSERT INTO reports (id, listing_id, reporter_id, reason, details, status, resolved_at, resolved_by, created_at) VALUES
  (1, 10, 3, 'misleading', 'La foto de la publicación no coincide con el estado que dice. Se ve un doblez en la esquina.', 'pending', NULL, NULL, '2026-10-26 15:20:00'),
  (2, 10, 2, 'price', '', 'pending', NULL, NULL, '2026-10-27 11:05:00'),
  (3, 6, 5, 'spam', 'Publicó lo mismo varias veces en grupos y acá.', 'dismissed', '2026-10-11 10:00:00', 1, '2026-10-10 09:00:00');

