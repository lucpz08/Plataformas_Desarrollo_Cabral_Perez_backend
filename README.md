# Riolup TCG — Backend

API REST de Riolup TCG, consumida por la aplicación de la carpeta `frontend`.
Final de Plataformas de Desarrollo (comisión ACN4BV) — Cabral, Pérez.

Construida con Node.js y Express. Los datos se guardan en MariaDB (compatible con MySQL).

## Requisitos

- Node.js 20.6 o superior (para `--env-file`)
- XAMPP con MariaDB encendido (botón **Start** de MySQL en el panel de XAMPP)

## Cómo correrlo

```bash
npm install
cp .env.example .env   # y completar los valores
npm run db:setup       # crea la base riolup_tcg con las tablas y los datos de prueba
npm run dev            # servidor con reinicio automático en http://localhost:8888
npm start              # servidor sin reinicio automático
```

Para comprobar que está funcionando: `GET http://localhost:8888/api/health`.
Responde `"database": "conectada"` si la API llega a MariaDB.

`npm run db:setup` borra y vuelve a crear todas las tablas, así que también sirve para
volver a los datos de prueba. Como alternativa, se puede importar `database/riolup_tcg.sql`
desde phpMyAdmin.

## Usuarios de prueba

| Rol | Email | Contraseña | Para probar |
|---|---|---|---|
| Administrador | `admin@riolup.com` | `admin123` | Rutas `/api/admin` |
| Coleccionista | `mati@riolup.com` | `demo123` | Álbum, chats, coincidencias y una reseña pendiente |
| Coleccionista | `nico@riolup.com` | `demo123` | Vende un Charizard reservable |
| Coleccionista | `camila@riolup.com` | `demo123` | Tiene una carta reservada |
| Coleccionista | `flor@riolup.com` | `demo123` | Vendió un Alakazam a Mati |
| Coleccionista | `tomi@riolup.com` | `demo123` | Tiene publicaciones denunciadas |
| Suspendida | `juli@riolup.com` | `demo123` | No puede ingresar (`403`) |

## Probar la API con Postman

En `postman/Riolup_TCG_API.postman_collection.json` está la colección con todas las rutas, ordenadas
en carpetas. Para usarla: en Postman, **Import** → elegir el archivo.

- La variable `baseUrl` apunta a `http://localhost:8888/api`.
- Los pedidos **Login** guardan solos el access token y el refresh token; la colección manda el
  access token como `Authorization: Bearer` en cada pedido.
- Las carpetas están pensadas para correrse en orden (también con **Run collection**). La carpeta
  **Administración** empieza mostrando que un coleccionista recibe `403` y después hace el login de
  administrador.
- Al terminar, `npm run db:setup` vuelve a los datos de prueba.

## Autenticación y roles

Hay dos tipos de usuario: **coleccionista** y **administrador**. El registro siempre crea
coleccionistas; los administradores los crea otro administrador.

1. `POST /api/auth/login` devuelve un **access token** (dura 15 minutos) y un **refresh token**
   (dura 7 días), firmados con claves distintas.
2. Las rutas protegidas reciben el access token en el header `Authorization: Bearer <token>`.
   El middleware `requireAuth` lo verifica y vuelve a leer el usuario de la base en cada pedido,
   así que una suspensión o un cambio de rol se aplican al instante.
3. Las rutas `/api/admin` además pasan por `requireAdmin`, que responde `403` a un coleccionista.
4. Cuando el access token vence, `GET /api/auth/refresh-token` (con el refresh token como Bearer)
   devuelve uno nuevo.
5. Al cambiar la contraseña aumenta el `token_version` del usuario, y los tokens emitidos antes
   dejan de servir.

| Código | Cuándo |
|---|---|
| `400` | Datos inválidos (`field` indica cuál) |
| `401` | Sin token, token inválido o vencido (`code: "TOKEN_EXPIRED"` si solo venció) |
| `403` | Cuenta suspendida (`code: "ACCOUNT_SUSPENDED"`) o el rol no alcanza |
| `404` | El recurso no existe o el usuario no puede verlo |
| `409` | Conflicto con el estado actual (por ejemplo, la carta ya fue reservada) |

## Variables de entorno

| Variable | Para qué sirve | Ejemplo |
|---|---|---|
| `PORT` | Puerto del servidor | `8888` |
| `FRONTEND_URL` | Origen permitido por CORS | `http://localhost:5173` |
| `DB_HOST` | Servidor de la base de datos | `localhost` |
| `DB_PORT` | Puerto de la base de datos | `3306` |
| `DB_USER` | Usuario de la base de datos | `root` |
| `DB_PASSWORD` | Contraseña (en XAMPP viene vacía) | |
| `DB_NAME` | Nombre de la base | `riolup_tcg` |
| `JWT_ACCESS_TOKEN_SECRET` | Clave para firmar los access token | una cadena larga y aleatoria |
| `JWT_REFRESH_TOKEN_SECRET` | Clave para firmar los refresh token (distinta de la anterior) | otra cadena larga y aleatoria |
| `JWT_ACCESS_TOKEN_EXPIRES_IN` | Duración del access token | `15m` |
| `JWT_REFRESH_TOKEN_EXPIRES_IN` | Duración del refresh token | `7d` |

Para generar una clave: `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"`.

## Autenticación

| Método | Ruta | Acceso | Qué hace |
|---|---|---|---|
| `POST` | `/api/auth/register` | Público | Crea una cuenta de coleccionista y devuelve los tokens |
| `POST` | `/api/auth/login` | Público | Valida email y contraseña y devuelve los tokens |
| `GET` | `/api/auth/refresh-token` | Refresh token | Devuelve un access token nuevo |
| `GET` | `/api/auth/username-available?username=` | Público | Indica si un nombre de usuario está libre |
| `GET` | `/api/auth/me` | Access token | Devuelve el usuario de la sesión |

Las rutas protegidas reciben el token en la cabecera `Authorization: Bearer <token>`.
El access token dura 15 minutos y el refresh token 7 días. Cuando el access token vence,
la API responde `401` con `"code": "TOKEN_EXPIRED"` y el frontend pide uno nuevo con el refresh token.

En cada petición protegida se vuelve a consultar el usuario en la base: si una cuenta se
suspende o se elimina, sus tokens dejan de servir al instante. El rol también se toma de la
base, así un cambio de rol se aplica sin esperar a que venza el token.

## Catálogo de cartas

| Método | Ruta | Acceso | Qué hace |
|---|---|---|---|
| `GET` | `/api/cards?query=&setId=&type=` | Público | Cartas visibles del catálogo, con filtros opcionales |
| `GET` | `/api/cards/sets` | Público | Expansiones disponibles |
| `GET` | `/api/cards/:ID` | Público | Detalle de una carta (por ejemplo `base1-4`) |
| `GET` | `/api/cards/:ID/market` | Público | Cuántas hay en venta, para cambio, buscadas y el menor precio |
| `GET` | `/api/admin/cards?query=&setId=&type=&status=&sort=` | Admin | Todas las cartas, con cuántos coleccionistas y publicaciones las usan |
| `GET` | `/api/admin/cards/stats` | Admin | Totales del catálogo |
| `POST` | `/api/admin/cards` | Admin | Crea una carta |
| `PUT` | `/api/admin/cards/:ID` | Admin | Modifica nombre, tipo, rareza, precio, imágenes y visibilidad |
| `PATCH` | `/api/admin/cards/:ID/active` | Admin | Oculta o muestra una carta (`{ "active": false }`) |
| `DELETE` | `/api/admin/cards/:ID` | Admin | Elimina una carta que nadie usa |
| `POST` | `/api/admin/cards/adjust-prices` | Admin | Ajusta un porcentaje los precios de referencia (`{ "setId": "base2", "percent": 10 }`) |

`status` acepta `active` o `inactive`; `sort` acepta `set`, `name`, `price_desc` o `usage`.

## Álbum

Todas las rutas requieren access token y trabajan sobre el álbum del usuario de la sesión.

| Método | Ruta | Qué hace |
|---|---|---|
| `GET` | `/api/collection` | Cartas del álbum, con los datos de la carta y su publicación abierta si la tiene |
| `GET` | `/api/collection/stats` | Cartas únicas, totales, verificadas, publicadas y valor de referencia |
| `POST` | `/api/collection` | Agrega una carta (`cardId`, `condition`, `language`, `quantity`, `notes`, `requestVerification`) |
| `PATCH` | `/api/collection/:ID/verification` | Pide la verificación de una carta |
| `DELETE` | `/api/collection` | Elimina varias cartas (`{ "ids": [1, 2] }`) |

Si se agrega una carta que ya está en el álbum con el mismo estado e idioma, se suma la cantidad
y la respuesta trae `"merged": true`. Las cartas con una publicación abierta no se eliminan: la
respuesta indica cuántas se eliminaron (`removed`), cuántas quedaron por estar publicadas (`blocked`)
y cuántas no eran del usuario (`notFound`).

## Publicaciones

| Método | Ruta | Acceso | Qué hace |
|---|---|---|---|
| `GET` | `/api/listings` | Público | Publicaciones disponibles de usuarios activos, con filtros |
| `GET` | `/api/listings/summary` | Público | Cantidad de publicaciones, vendedores y provincias activas |
| `GET` | `/api/listings/:ID` | Público | Detalle con la carta, el vendedor, el mercado de la carta y publicaciones relacionadas |
| `GET` | `/api/listings/my-wanted` | Access token | Cartas que el usuario ya está buscando |
| `POST` | `/api/listings/bulk` | Access token | Publica una o varias cartas del álbum para vender o cambiar |
| `POST` | `/api/listings/wanted` | Access token | Publica que el usuario busca una carta del catálogo |
| `PUT` | `/api/listings/:ID` | Dueño | Edita tipo, precio, descripción y provincia |
| `PATCH` | `/api/listings/:ID/close` | Dueño | Da de baja una publicación disponible |

Filtros de `GET /api/listings`: `query` (carta o expansión), `intent` (`vender`, `cambiar`, `busco`),
`province`, `condition`, `minPrice`, `maxPrice`, `verified=1` y `sort` (`recent`, `price_asc`, `price_desc`).

Ejemplo de publicación en lote:

```json
{
  "intent": "vender",
  "description": "Entrego en mano o envío por correo",
  "province": "Córdoba",
  "entries": [
    { "collectionItemId": 2, "price": 300000 },
    { "collectionItemId": 3, "price": 25000 }
  ]
}
```

La publicación en lote es todo o nada: si una carta no es del usuario o ya está publicada,
no se crea ninguna. Los datos del vendedor que viajan en cada publicación son solo los
públicos (nunca el email). Las publicaciones de cuentas suspendidas solo las ven su dueño y los
administradores.

## Reservas

| Método | Ruta | Acceso | Qué hace |
|---|---|---|---|
| `POST` | `/api/listings/:ID/claim` | Access token | Reserva la publicación y abre el chat con un mensaje inicial |
| `PATCH` | `/api/claims/:ID/cancel` | Quien reservó o el dueño | Cancela la reserva y la publicación vuelve a estar disponible |
| `PATCH` | `/api/claims/:ID/complete` | Dueño | Marca la transacción como completada y cierra la publicación |

La primera persona que reserva se queda con la carta: la reserva corre dentro de una transacción
que bloquea la publicación (`SELECT ... FOR UPDATE`), así que si dos usuarios reservan a la vez uno
recibe `201` y el otro `409`. El detalle de una publicación incluye `activeClaim` y `lastClaim`;
quién reservó solo lo ven el dueño, quien reservó y los administradores.

## Chats

Todas las rutas requieren access token y solo muestran conversaciones en las que participa el usuario.

| Método | Ruta | Qué hace |
|---|---|---|
| `GET` | `/api/chats` | Conversaciones del usuario con el otro participante, la publicación, el último mensaje y los no leídos |
| `GET` | `/api/chats/unread-count` | Total de mensajes sin leer |
| `GET` | `/api/chats/contacts?query=` | Coleccionistas activos para iniciar un chat |
| `POST` | `/api/chats` | Abre un chat con `peerId` (y opcionalmente `listingId`) o devuelve el que ya existe |
| `GET` | `/api/chats/:ID` | Detalle de la conversación con sus mensajes |
| `PATCH` | `/api/chats/:ID/read` | Marca como leídos los mensajes recibidos |
| `POST` | `/api/chats/:ID/messages` | Envía un mensaje (`body`, hasta 1000 caracteres) |

No se puede chatear con uno mismo ni abrir un chat nuevo con una cuenta suspendida, y a una cuenta
suspendida no se le pueden enviar mensajes. El chat de una conversación ajena responde `404`.

## Perfiles

| Método | Ruta | Acceso | Qué hace |
|---|---|---|---|
| `GET` | `/api/users/:ID/profile` | Público | Perfil con publicaciones, álbum, reseñas recibidas y estadísticas |
| `GET` | `/api/users/me/claims` | Access token | Reservas que hizo el usuario, con la publicación y el chat |
| `PUT` | `/api/users/me` | Access token | Edita nombre, usuario, email, bio, ubicación y avatar |
| `PATCH` | `/api/users/me/password` | Access token | Cambia la contraseña y devuelve tokens nuevos |

El perfil público nunca incluye el email. El historial de publicaciones y las notas del álbum solo
los ve el dueño (el historial también el administrador). Si la cuenta está suspendida, los demás solo
ven la cabecera y las estadísticas (`hidden: true`).

Al cambiar la contraseña, los tokens emitidos antes del cambio dejan de funcionar: si alguien tenía la
sesión abierta en otro dispositivo, tiene que volver a ingresar. Para eso cada usuario tiene un
`token_version` que viaja dentro del token y aumenta con cada cambio de contraseña.

## Reseñas

| Método | Ruta | Acceso | Qué hace |
|---|---|---|---|
| `GET` | `/api/reviews/pending` | Access token | Transacciones completadas que el usuario todavía no calificó |
| `GET` | `/api/claims/:ID/feedback` | Access token | Contexto de la reseña: rol, contraparte y reseñas de cada uno (`null` si no participó) |
| `POST` | `/api/claims/:ID/reviews` | Participante | Califica a la otra persona con `rating` (1 a 5), `tags` y `comment` |

Solo se califican transacciones completadas, una vez por persona. Con 1 o 2 estrellas el comentario
es obligatorio (al menos 10 caracteres) y las etiquetas que no están en la lista se descartan.

## Matches, notificaciones y valuación

| Método | Ruta | Acceso | Qué hace |
|---|---|---|---|
| `GET` | `/api/matches` | Access token | Ofertas de las cartas que busca el usuario (`wanted`) y pedidos de cartas que tiene en su álbum (`demand`) |
| `GET` | `/api/matches/count` | Access token | Cantidad de matches para el menú |
| `GET` | `/api/notifications` | Access token | Últimas 12 novedades (matches, pedidos, reservas, reseñas pendientes y mensajes) con `unreadCount` |
| `PATCH` | `/api/notifications/seen` | Access token | Marca todas las notificaciones como vistas |
| `GET` | `/api/collection/valuation` | Access token | Valor estimado del álbum por estado, expansión y carta |

La valuación parte del precio de referencia de cada carta y lo ajusta según el estado
(de Mint ×1,15 a Mala ×0,2), con un 5 % extra si la carta está verificada.

## Denuncias

| Método | Ruta | Acceso | Qué hace |
|---|---|---|---|
| `POST` | `/api/listings/:ID/reports` | Access token | Denuncia una publicación activa con `reason` (`fake`, `misleading`, `price`, `spam`, `other`) y `details` |

No se puede denunciar la propia publicación ni denunciar dos veces la misma mientras siga pendiente.
El detalle de la publicación incluye `reportedByMe` para mostrar que ya se denunció.

## Administración

Todas estas rutas requieren access token de un usuario con rol `admin`; un coleccionista recibe `403`.

| Método | Ruta | Qué hace |
|---|---|---|
| `GET` | `/api/admin/dashboard` | Indicadores, publicaciones por semana, tipos, provincias, pendientes, top coleccionistas y actividad |
| `GET` | `/api/admin/users` | Usuarios con filtros `query`, `role`, `status` y `sort` (`recent`, `name`, `rating`, `lastLogin`) |
| `GET` | `/api/admin/users/counts` | Totales por estado y rol |
| `POST` | `/api/admin/users` | Crea un usuario con rol y contraseña |
| `PUT` | `/api/admin/users/:ID` | Edita datos, rol y, opcionalmente, la contraseña |
| `PATCH` | `/api/admin/users/:ID/role` | Cambia el rol |
| `PATCH` | `/api/admin/users/:ID/suspend` | Suspende con un motivo y cancela sus reservas activas |
| `PATCH` | `/api/admin/users/:ID/reactivate` | Reactiva la cuenta |
| `DELETE` | `/api/admin/users/:ID` | Elimina una cuenta sin transacciones ni reseñas |
| `GET` | `/api/admin/moderation/counts` | Pendientes de cada cola de moderación |
| `GET` | `/api/admin/moderation/verifications` | Verificaciones pendientes y últimas resueltas |
| `PATCH` | `/api/admin/moderation/verifications/:ID/approve` | Aprueba una verificación |
| `PATCH` | `/api/admin/moderation/verifications/:ID/reject` | Rechaza una verificación con `note` |
| `GET` | `/api/admin/moderation/reports` | Denuncias pendientes agrupadas por publicación |
| `PATCH` | `/api/admin/moderation/listings/:ID/dismiss-reports` | Descarta las denuncias de una publicación |
| `PATCH` | `/api/admin/moderation/listings/:ID/take-down` | Da de baja una publicación con `reason` |
| `GET` | `/api/admin/moderation/listings` | Publicaciones activas con alertas (precio, denuncias, vendedor suspendido) |
| `GET` | `/api/admin/moderation/stale-reservations` | Reservas activas hace más de 7 días |
| `PATCH` | `/api/admin/moderation/claims/:ID/release` | Libera una reserva trabada |

Un administrador no puede cambiar su propio rol, suspenderse ni eliminarse, y siempre tiene que
quedar al menos un administrador activo. Las cuentas con transacciones o reseñas no se eliminan:
se suspenden. Suspender, dar de baja y liberar reservas corren dentro de transacciones.

## Modelo de datos

| Tabla | Contenido |
|---|---|
| `users` | Coleccionistas y administradores, con la contraseña cifrada con bcrypt |
| `cards` | Catálogo de cartas con su precio de referencia |
| `collection_items` | Cartas del álbum de cada usuario, con estado y verificación |
| `listings` | Publicaciones para vender, cambiar o buscar una carta |
| `claims` | Reservas de publicaciones |
| `conversations` y `messages` | Chats entre dos usuarios |
| `reviews` | Calificaciones de transacciones completadas |
| `reports` | Denuncias de publicaciones |

Las fechas se guardan en UTC.

## Estructura

```
backend/
├── app.js                # Configuración de Express, CORS y rutas
├── db.js                 # Conexión a MariaDB (pool de mysql2)
├── database/
│   ├── riolup_tcg.sql    # Tablas y datos de prueba
│   └── setup.js          # Importa el .sql (npm run db:setup)
├── postman/
│   └── Riolup_TCG_API.postman_collection.json
├── src/
│   ├── controllers/      # Reciben la petición, validan y arman la respuesta
│   ├── helpers/          # Errores HTTP, tokens, transacciones, validaciones y constantes
│   ├── middleware/       # Autenticación (requireAuth, optionalAuth, requireAdmin), 404 y errores
│   ├── models/           # Consultas a la base de datos
│   └── routes/           # Definición de las URL
├── .env.example          # Variables de entorno de ejemplo
└── package.json
```

## Formato de las respuestas

Todas las respuestas son JSON con el campo `success`:

```json
{ "success": true, "results": [] }
{ "success": false, "message": "Descripción del error", "field": "email" }
```

`field` solo aparece cuando el error corresponde a un dato puntual del formulario.
#   P l a t a f o r m a s _ D e s a r r o l l o _ C a b r a l _ P e r e z _ b a c k e n d  
 