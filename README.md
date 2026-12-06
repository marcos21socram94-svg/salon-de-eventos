# Salón de Eventos del Gremio — PWA de Reservas ($0 / Sin Servidor)

Aplicación web progresiva (**PWA responsive**) optimizada para abrirse directamente desde el **navegador interno de Facebook en celulares**, sin registro para los afiliados y con panel protegido para la Comisión del gremio.

## ¿Por qué Firebase (Plan Spark Gratis) y no un servidor propio?

- **Costo \$0 real y permanente:** El plan Spark de Firebase **no se pausa por inactividad** (a diferencia de otros planes gratuitos que duermen la base a los 7 días).
- **Sin servidor ni PC encendida:** El frontend es 100% estático (`HTML + CSS + JS Vanilla`) listo para alojarse gratis en **GitHub Pages, Netlify o Vercel**.
- **Privacidad blindada por arquitectura (2 colecciones):**
  - `disponibilidad/{id}`: pública (solo fecha, horario, estado y etiqueta `"Ocupado"` / nombre público del taller).
  - `reservas/{id}`: privada (nombre completo, relación con el gremio, descripción y **teléfono WhatsApp**). Las reglas `firestore.rules` impiden que el público lea o liste esta colección.
  - `comision_miembros/{id}`: privada (padrón de encargados habilitados para abrir y cerrar el salón).

---

## Estructura de Carpetas

```text
salon-de-eventos/
├── index.html                   # App principal (Vista Pública + Panel Comisión)
├── manifest.webmanifest         # Configuración PWA instalable en celular
├── sw.js                        # Service Worker (shell estático, sin cachear DB)
├── firestore.rules              # Reglas de seguridad listas para Firebase Console
├── firestore.indexes.json       # Índices recomendados de Firestore
├── netlify.toml                 # Configuración opcional lista para Netlify
├── README.md                    # Esta guía
├── assets/
│   └── icon.svg                 # Ícono vectorial PWA y favicon
├── css/
│   └── styles.css               # Diseño mobile-first optimizado para Facebook IAB
└── js/
    ├── config.js                # Credenciales Firebase + datos del gremio + WhatsApp
    ├── app.js                   # Controlador principal y autenticación
    ├── utils/
    │   ├── dates.js             # Calendario, franjas libres y detección de conflictos
    │   └── ui.js                # Toasts, modales accesibles y enlaces WhatsApp
    ├── services/
    │   ├── store.js             # Selector automático: Firebase real o Modo Demo local
    │   ├── firebase-store.js    # Conexión real a Firestore + Firebase Auth
    │   └── demo-store.js        # Modo Demo local para probar sin configurar Firebase
    └── views/
        ├── public-view.js       # Calendario público + formulario de solicitud
        └── admin-view.js        # Panel Comisión (Pendientes, Llave, Reasignación, Integrantes)
```

---

## Prueba Inmediata (Modo Demo Local)

Antes de configurar Firebase, ya podés probar la app localmente (abriendo con cualquier servidor estático como `npx serve .` o extensión Live Server):
- Mientras `js/config.js` mantenga `PEGAR_AQUI_TU_API_KEY`, inicia automáticamente en **Modo Demo Local**.
- Clave de prueba para **Acceso Comisión**: `comision2026`.

---

## Puesta en Marcha Real con Firebase (5 minutos, \$0)

### Paso 1: Crear el proyecto en Firebase
1. Entrá a [Firebase Console](https://console.firebase.google.com/) e iniciá sesión con una cuenta de Google del gremio.
2. Creá un proyecto nuevo (por ejemplo `salon-gremio`) en el plan gratuito **Spark**.
3. En la pantalla principal del proyecto, tocá el ícono **Web (`</>`)**, registralo y copiá el objeto `firebaseConfig`.

### Paso 2: Pegar credenciales y datos del gremio
Abrí `js/config.js` y completá:
- `APP_CONFIG.nombreGremio`, `nombreSalon`, `direccionSalon`
- `APP_CONFIG.whatsappComision` (con código de país, ej. `5491112345678`)
- `APP_CONFIG.emailComisionPorDefecto` (ej. `comision@tugremio.org`)
- `FIREBASE_CONFIG` con los valores que copiaste de Firebase Console.

### Paso 3: Activar Firestore y pegar las Reglas de Seguridad
1. En Firebase Console → **Compilación → Firestore Database** → **Crear base de datos** (modo producción, región más cercana como `southamerica-east1`).
2. Andá a la pestaña **Reglas (Rules)**, borrá el contenido por defecto y pegá todo el contenido del archivo `firestore.rules`.
3. Tocá **Publicar**.

### Paso 4: Crear el acceso de la Comisión
1. En Firebase Console → **Compilación → Authentication** → **Comenzar**.
2. En **Sign-in method**, activá **Correo electrónico / contraseña** (dejá desactivados el resto).
3. En la pestaña **Usuarios (Users)** → **Agregar usuario**:
   - Creá una cuenta compartida (ej. `comision@tugremio.org` + la clave que acuerde la comisión) **y/o** cuentas individuales para cada miembro.
   - *(Opcional)* Para reforzar todavía más las reglas, en `firestore.rules` podés descomentar la lista de correos permitidos dentro de `isComision()`.

### Paso 5: Subir gratis a GitHub Pages o Netlify
- **Opción A — Netlify Drop (más rápido):** Entrá a [app.netlify.com/drop](https://app.netlify.com/drop) y arrastrá la carpeta completa del proyecto. Te dará un link HTTPS en segundos.
- **Opción B — GitHub Pages:** Subí los archivos a un repositorio público de GitHub → **Settings → Pages → Branch: `main` / `/ (root)` → Save**.

### Paso 6: Vincular con la Página de Facebook del Gremio
1. Copiá el enlace HTTPS publicado (ej. `https://salon-gremio.netlify.app`).
2. En la Página oficial de Facebook del gremio:
   - Configurá el **botón principal de acción** (ej. *"Reservar"* o *"Más información"*) apuntando a ese enlace.
   - Creá una **publicación fijada** explicando que se puede consultar disponibilidad y pedir turno en 1 minuto desde el celular.
