# Kettlebell 6 kg · Guía 3D De Pie (App Android / GitHub Pages)

Aplicación web instalable (PWA) con animación 3D interactiva 360°, 22 ejercicios 100% de pie pensados para cuidar las rodillas, respiración sincronizada y Modo Manos Libres. Optimizada para Android (incluyendo pantallas curvas pOLED 20:9 como el Motorola Edge 60 Fusion).

## Cómo publicarla en GitHub Pages
1. Crea un repositorio público nuevo en GitHub (por ejemplo `kettlebell-6kg`).
2. Sube **todos los archivos** de esta carpeta directamente a la raíz del repositorio (`index.html`, `manifest.json`, `sw.js`, `icon-192.png`, `icon-512.png`, `icon-maskable-512.png` y la carpeta `vendor/`).
3. Ve a **Settings → Pages**.
4. En **Build and deployment → Branch**, selecciona `main` y carpeta `/ (root)`, y pulsa **Save**.
5. Espera 1 a 2 minutos y abre tu enlace `https://TU-USUARIO.github.io/kettlebell-6kg/` en **Chrome** en tu Motorola.
6. Toca **Instalar App** (o menú `⋮` → *Agregar a la pantalla principal* → *Instalar*).

## Tres rutinas, todas de pie
- **Mañana** (6 ejercicios, sin pesa): movilidad y activación.
- **Tarde** (con la pesa de 6 kg): fuerza. Es la única que marca el día en el calendario. Tiene dos versiones que se alternan solas:
  - **Día A** (12 ejercicios): peso muerto, press de pecho, flexiones en la pared, sentadilla a la silla, cintura, remo y marcha del granjero.
  - **Día B** (11 ejercicios): peso muerto con un pie atrás, press de hombro, remo, pierna al lado, curl de bíceps y marcha con la pesa al pecho.
  - Toca el contrario al último que terminaste. El botón bajo el título lo cambia solo por hoy.
- **Noche** (4 ejercicios, sin pesa): estiramiento y respiración.

La app propone la que toca según la hora (antes de las 12, de 12 a 19, después).

## Seguridad y progreso
- **Me duele** y **Saltar ejercicio** detienen la serie sin contarla. Si saltas más de la mitad de la sesión de fuerza, el día no se marca.
- Si sales de la app, la serie se queda en pausa hasta que toques **Reanudar**.
- El plan tiene 5 etapas de dos semanas y 3 días de fuerza por semana.
- **Mi plan → Guardar copia** descarga tu progreso; **Recuperar copia** lo suma a lo que ya hay.

## Guía por voz
Usa la voz en español que ya tiene tu teléfono. Si no habla sin internet: Ajustes de Android → *Salida de texto a voz* → instala **Español (México)**. Se enciende o apaga con el botón **Voz**.

## Modo sin Wi-Fi
El motor 3D (`vendor/three.min.js`) viene incluido. Abre la app **una sola vez con internet** y queda guardada completa; después funciona en **Modo Avión**.

## Cómo publicar un cambio
1. Sube el número de versión de `CACHE_NAME` en `sw.js` (por ejemplo `v1.1.0` → `v1.2.0`). **Sin esto el celular sigue mostrando la versión anterior.**
2. Ejecuta `node tests/check.js`; debe terminar en "Todo en orden".
3. Sube los archivos al repositorio.
4. Al abrir la app con internet aparece **"Actualizar"** (o se aplica sola la próxima vez que la cierres del todo y la abras). Tu progreso se conserva.
