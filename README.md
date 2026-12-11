# AgroGranja Manager · versión con servidor central

Varios usuarios, en equipos y celulares distintos, trabajan sobre **la misma base de datos**: lo que registra el vendedor en su celular lo ve el cajero en su computadora en pocos segundos.

## Qué incluye
- Servidor Node.js sin dependencias externas (usa `node:sqlite`, incluido en Node 22.13 o superior).
- Base de datos SQLite (`data/agrogranja.sqlite`) con respaldos automáticos cada 6 horas en `data/respaldos/`.
- Las mismas reglas de negocio de la versión de navegador (inventario, ventas, caja, cobranzas, anulaciones, reportes, comprobantes internos).
- Seguridad en el servidor: contraseñas con scrypt, sesión por cookie HttpOnly, permisos por rol verificados en el servidor, el vendedor no recibe costos, bloqueo tras 5 intentos fallidos, cabeceras CSP.
- Operaciones en cola: dos usuarios no pueden vender el mismo animal ni descuadrar la caja al mismo tiempo.

## Catálogo para clientes (con fotos)
- Página pública en `http://IP-DEL-SERVIDOR:3000/catalogo`: no pide usuario. Muestra los animales **disponibles o reservados** con su foto, raza, peso, edad y precio de referencia, filtros por tipo y botón de WhatsApp (usa el teléfono de Configuración).
- Nunca muestra costos, proveedores ni datos internos. Un animal vendido desaparece solo.
- Las fotos se suben en Inventario → abrir el animal → Fotografía; el precio es el «precio de referencia de venta». Sin precio aparece «Precio a consultar».
- Para desactivar el catálogo: variable `CATALOGO_PUBLICO=0`.

## Protección contra eliminaciones por error
Eliminar clientes, proveedores, registros de crianza y tipos de animal solo lo puede hacer el administrador y exige **escribir la palabra ELIMINAR**. Anular ventas, compras, cobros y gastos pide motivo y conserva el historial.

## Instalar y ejecutar
1. Instala Node.js 22.13 o superior (https://nodejs.org).
2. En esta carpeta:
   ```
   ADMIN_PASSWORD=MiClaveSegura npm start        # datos reales
   npm run demo                                  # datos de demostración (admin/vendedor/almacen/cajero, clave demo123)
   ```
   Si no defines `ADMIN_PASSWORD`, se genera una clave y se muestra una sola vez en la consola. Usuario: `admin`.
3. Abre `http://IP-DEL-SERVIDOR:3000` desde cualquier dispositivo de la misma red (por ejemplo `http://192.168.1.20:3000`). Crea los usuarios en Configuración → Usuarios.

Con Docker: `docker compose up -d` (edita antes la clave en `docker-compose.yml`).

## Usarlo fuera de la oficina (internet)
Publica el servidor detrás de HTTPS (Caddy o nginx como proxy inverso) y define `COOKIE_SECURE=1` y `TRUST_PROXY=1`. Ejemplo con Caddy: `caddy reverse-proxy --from granja.tudominio.com --to localhost:3000`. **No lo expongas por HTTP a internet.**

## Respaldos
- Automáticos: carpeta `data/respaldos/` (se conservan los últimos 14).
- Manual: `npm run backup`. Para restaurar, detén el servidor y reemplaza `data/agrogranja.sqlite` por el respaldo.
- También hay respaldo JSON desde Configuración → Datos.

## Pruebas
`npm test` ejecuta 48 verificaciones: permisos por rol, ventas simultáneas del mismo animal, sincronización, persistencia tras reinicio, bloqueo de intentos, respaldos.

## Limitaciones (honestas)
- Es **un** servidor con **una** base SQLite: sirve bien para una granja o varias sedes (decenas de usuarios). No es para correr varias copias del servidor a la vez; para eso habría que cambiar la capa de guardado (`persistir()` en `server.js`) a PostgreSQL.
- Los cambios de otros usuarios llegan cada ~6 segundos (consulta periódica), no al instante. Si estás con un formulario abierto, la pantalla se actualiza al cerrarlo.
- Se necesita conexión: si el servidor no responde, la operación no se guarda y se avisa. No hay modo sin conexión.
- Los comprobantes son internos, **no válidos ante SUNAT**.
- Para cambiar la interfaz: edita `client/` o `src/` y ejecuta `python3 build.py` (regenera `public/`).
